// speech.mjs — Text-to-speech via the OS Web Speech API (zh-TW native voices)
// and microphone recording for Voxtral STT.
//
// Why speechSynthesis instead of a cloud TTS: Mistral's Voxtral TTS has no
// Mandarin voice (Nov 2026), and the OS voices on the user's devices are
// genuinely Taiwan-accented (zh-TW): Mei-Jia on iPhone/macOS, HsiaoChen /
// Wan-Lung on Windows (Edge online voices), Google 國語（臺灣）in Chrome/Android.

// iOS Safari quirk: an AudioContext created after an await (e.g. after the
// getUserMedia permission prompt) starts SUSPENDED and no audio flows even
// with mic permission granted. So create+resume the shared context
// SYNCHRONOUSLY inside the tap handler, before any await.
let sharedAudioCtx = null;
export function unlockAudio() {
  if (!sharedAudioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    sharedAudioCtx = new AC();
  }
  if (sharedAudioCtx.state === "suspended") sharedAudioCtx.resume();
  return sharedAudioCtx;
}

let voicesCache = null;

export function getVoices() {
  if (voicesCache && voicesCache.length) return voicesCache;
  voicesCache = speechSynthesis.getVoices() || [];
  return voicesCache;
}

// Called once at boot; some browsers populate voices asynchronously.
export function onVoicesReady(cb) {
  const v = getVoices();
  if (v.length) {
    cb(v);
    return;
  }
  speechSynthesis.addEventListener("voiceschanged", () => cb(getVoices()), { once: true });
  // Safari sometimes needs a nudge
  setTimeout(() => cb(getVoices()), 250);
}

export function getMandarinVoices() {
  return getVoices().filter((v) => /^(?:zh|cmn)(?:[-_]|$)/i.test(v.lang));
}

// Prefer a Taiwan-region voice when the device offers one.
export function pickBestZhVoice(preferredName = "") {
  const voices = getMandarinVoices();
  if (!voices.length) return null;
  if (preferredName) {
    const exact = voices.find((v) => v.name === preferredName);
    if (exact) return exact;
  }
  const tw = voices.find((v) => /^(?:zh|cmn)(?:[-_]Hant)?[-_]TW(?:[-_]|$)/i.test(v.lang));
  return tw || voices[0];
}

export function speak(text, { voice = null, rate = 0.95 } = {}) {
  return new Promise((resolve) => {
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const v = voice || pickBestZhVoice();
      if (v) u.voice = v;
      u.lang = v?.lang || "zh-TW";
      u.rate = rate;
      u.onend = () => resolve(true);
      u.onerror = () => resolve(false);
      speechSynthesis.speak(u);
      // Safety timeout: if synthesis silently fails (no zh voice at all), resolve
      const t = setTimeout(() => resolve(false), 15000);
      u.onend = () => { clearTimeout(t); resolve(true); };
      u.onerror = () => { clearTimeout(t); resolve(false); };
    } catch {
      resolve(false);
    }
  });
}

export function stopSpeaking() {
  try { speechSynthesis.cancel(); } catch { /* noop */ }
}

export function hasZhVoice() {
  return getMandarinVoices().length > 0;
}

// ---- Microphone recording ----

export class Recorder {
  constructor() {
    this.media = null;
    this.chunks = [];
    this.stream = null;
  }

  static pickMime() {
    const candidates = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4", // Safari
      "audio/ogg;codecs=opus",
    ];
    for (const m of candidates) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return m;
    }
    return "";
  }

  static supported() {
    return !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  }

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = Recorder.pickMime();
    this.media = mime ? new MediaRecorder(this.stream, { mimeType: mime }) : new MediaRecorder(this.stream);
    this.chunks = [];
    this.media.ondataavailable = (e) => { if (e.data?.size) this.chunks.push(e.data); };
    this.media.start(250);
    return this;
  }

  stop() {
    return new Promise((resolve) => {
      if (!this.media || this.media.state === "inactive") return resolve(null);
      this.media.onstop = () => {
        const type = this.media?.mimeType || "audio/webm";
        const blob = new Blob(this.chunks, { type });
        this.stream?.getTracks().forEach((t) => t.stop());
        resolve(blob);
      };
      this.media.stop();
    });
  }

  abort() {
    try { this.media?.stop(); } catch { /* noop */ }
    this.stream?.getTracks().forEach((t) => t.stop());
  }
}

// Optional zero-key fallback: browser live recognition (Chrome/Edge only).
export function browserRecognitionSupported() {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function listenBrowser({ lang = "zh-TW", onResult, onEnd, onError }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { onError?.(new Error("這個瀏覽器不支援即時辨識（try Chrome/Edge）")); return null; }
  const r = new SR();
  r.lang = lang;
  r.interimResults = false;
  r.maxAlternatives = 1;
  r.onresult = (e) => {
    const t = Array.from(e.results).map((x) => x[0].transcript).join("");
    if (t) onResult?.(t.trim());
  };
  r.onerror = (e) => onError?.(new Error(`辨識錯誤: ${e.error}`));
  r.onend = () => onEnd?.();
  r.start();
  return r;
}

// ---- TTS completion tracking (for the live loop) ----

export function waitForTtsDone(timeoutMs = 25000) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const poll = () => {
      if (!speechSynthesis.speaking && !speechSynthesis.pending) return resolve(true);
      if (Date.now() - t0 > timeoutMs) { try { speechSynthesis.cancel(); } catch {} return resolve(false); }
      setTimeout(poll, 150);
    };
    // slight delay first: speak() is called right before this
    setTimeout(poll, 250);
  });
}

// ---- LiveMic: open mic + level monitoring + on-demand utterance recording ----
// Used by 即時 (live) mode: keeps the stream open, measures loudness, and
// records utterances delimited by natural speech pauses.

export class LiveMic {
  constructor() {
    this.stream = null;
    this.ctx = null;
    this.analyser = null;
    this.buf = null;
    this.recorder = null;
    this.chunks = [];
    this.noiseFloor = 0.006;
    this.closed = false;
  }

  async open() {
    // create the context synchronously (user gesture) BEFORE awaiting getUserMedia
    this.ctx = unlockAudio();
    if (this.ctx.state === "suspended") await this.ctx.resume();
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const src = this.ctx.createMediaStreamSource(this.stream);
    const outGain = this.ctx.createGain();
    outGain.gain.value = 0;
    src.connect(outGain);
    outGain.connect(this.ctx.destination); // iOS audio-graph pull
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.buf = new Float32Array(this.analyser.fftSize);
    src.connect(this.analyser); // analysis only — never to destination (no echo)
    // calibrate noise floor over ~700ms
    const t0 = Date.now();
    let sum = 0, n = 0;
    await new Promise((res) => {
      const tick = () => {
        sum += this.level(); n++;
        if (Date.now() - t0 >= 700) res();
        else setTimeout(tick, 50);
      };
      tick();
    });
    const floor = sum / Math.max(n, 1);
    this.noiseFloor = Math.min(0.03, Math.max(0.004, floor));
    return this;
  }

  // RMS level 0..~1
  level() {
    if (!this.analyser) return 0;
    this.analyser.getFloatTimeDomainData(this.buf);
    let s = 0;
    for (let i = 0; i < this.buf.length; i++) s += this.buf[i] * this.buf[i];
    return Math.sqrt(s / this.buf.length);
  }

  speechThreshold() {
    return Math.max(0.015, this.noiseFloor * 3.5);
  }

  isSpeech() {
    return this.level() > this.speechThreshold();
  }

  startUtterance() {
    if (!this.stream || this.closed) return false;
    const mime = Recorder.pickMime();
    this.chunks = [];
    this.recorder = mime ? new MediaRecorder(this.stream, { mimeType: mime }) : new MediaRecorder(this.stream);
    this.recorder.ondataavailable = (e) => { if (e.data?.size) this.chunks.push(e.data); };
    this.recorder.start(200);
    return true;
  }

  endUtterance() {
    return new Promise((resolve) => {
      if (!this.recorder || this.recorder.state === "inactive") return resolve(null);
      this.recorder.onstop = () => {
        const type = this.recorder?.mimeType || "audio/webm";
        resolve(new Blob(this.chunks, { type }));
        this.recorder = null;
      };
      try { this.recorder.stop(); } catch { resolve(null); }
    });
  }

  mute() { this.stream?.getAudioTracks().forEach((t) => (t.enabled = false)); }
  unmute() { this.stream?.getAudioTracks().forEach((t) => (t.enabled = true)); }

  close() {
    this.closed = true;
    try { this.recorder?.stop(); } catch {}
    this.stream?.getTracks().forEach((t) => t.stop());
    // shared AudioContext: leave it running (see pitch.mjs)
    this.stream = null; this.analyser = null;
  }
}
