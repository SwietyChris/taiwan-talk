// pitch.mjs — inline pitch (f0) tracking with the Web Audio API.
import { unlockAudio } from "./speech.mjs?v=15";
// Autocorrelation detector (Chris Wilson style) + parabolic interpolation.
// Zero dependencies: runs fully offline in the browser.

// Detect f0 of one frame, or null for silence/unpitched.
// Range ~65–500 Hz (human voice).
export function detectPitch(buf, sampleRate, minRms = 0.008) {
  const SIZE = buf.length;
  let rms = 0;
  for (let i = 0; i < SIZE; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / SIZE);
  if (rms < minRms) return null; // too quiet — treat as silence (adaptive: quiet phone mics)

  // autocorrelation up to the longest interesting lag
  const maxLag = Math.floor(sampleRate / 65);
  const minLag = Math.floor(sampleRate / 500);
  if (maxLag >= SIZE) return null;

  const corr = new Float32Array(maxLag + 1);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    const lim = SIZE - lag;
    for (let i = 0; i < lim; i++) sum += buf[i] * buf[i + lag];
    corr[lag] = sum / lim;
  }

  // energy for normalization (first maxLag samples)
  let energy = 0;
  for (let i = 0; i < SIZE - maxLag; i++) energy += buf[i] * buf[i];
  energy /= Math.max(1, SIZE - maxLag);
  if (energy <= 0) return null;

  // find the first substantial peak after the initial descent
  let maxVal = 0;
  let maxPos = -1;
  for (let i = minLag; i <= maxLag; i++) {
    if (corr[i] > maxVal) { maxVal = corr[i]; maxPos = i; }
  }
  if (maxPos < 0 || maxVal / energy < 0.25) return null; // not periodic enough

  let t = minLag;
  let threshold = maxVal * 0.85;
  while (t <= maxLag) {
    if (corr[t] > threshold) {
      // walk back to the true local peak start
      while (t > minLag && corr[t - 1] > corr[t]) t--;
      break;
    }
    t++;
  }
  if (t > maxLag) return null;

  // parabolic interpolation around the peak for sub-sample precision
  let better = t;
  if (t > minLag && t < maxLag) {
    const y0 = corr[t - 1], y1 = corr[t], y2 = corr[t + 1];
    const denom = y0 - 2 * y1 + y2;
    if (denom !== 0) {
      const shift = (y0 - y2) / (2 * denom);
      if (Math.abs(shift) <= 1) better = t + shift;
    }
  }
  const f0 = sampleRate / better;
  if (f0 < 60 || f0 > 520) return null;
  return f0;
}

// Clean a raw f0 series: median-smooth (3), fix octave jumps, drop outliers.
export function smoothContour(frames) {
  if (frames.length < 3) return frames;
  const sorted = [...frames].sort((a, b) => a.t - b.t);
  const f0s = sorted.map((f) => f.f0);
  // octave fix against local median
  const med = (arr) => {
    const a = [...arr].sort((x, y) => x - y);
    return a[Math.floor(a.length / 2)];
  };
  const fixed = f0s.map((f, i) => {
    const w = f0s.slice(Math.max(0, i - 3), i + 4);
    const m = med(w);
    if (f > m * 1.8) return f / 2;
    if (f < m * 0.55) return f * 2;
    return f;
  });
  // median filter of 3
  const out = fixed.map((f, i) => {
    if (i === 0 || i === fixed.length - 1) return f;
    const w = [fixed[i - 1], fixed[i], fixed[i + 1]].sort((a, b) => a - b);
    return w[1];
  });
  return sorted.map((f, i) => ({ t: f.t, f0: out[i] }));
}

// Split voiced contour into two syllable windows at the temporal midpoint.
export function splitSyllables(frames) {
  const pts = smoothContour(frames);
  if (pts.length < 4) return null;
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
  if (t1 - t0 < 0.2) return null; // too short to be a two-syllable utterance
  const mid = (t0 + t1) / 2;
  const s1 = pts.filter((p) => p.t <= mid);
  const s2 = pts.filter((p) => p.t > mid);
  if (s1.length < 2 || s2.length < 2) return null;
  return { pts, s1, s2, t0, t1, mid };
}

export const st = (hz, refHz) => 12 * Math.log2(Math.max(20, hz) / Math.max(20, refHz));

export function semitoneSeries(pts, refHz) {
  return pts.map((p) => ({ t: p.t, st: st(p.f0, refHz) }));
}

// Linear regression slope + endpoints of a series (per second)
export function seriesStats(pts) {
  if (!pts.length) return null;
  const n = pts.length;
  const ts = pts.map((p) => p.t);
  const vs = pts.map((p) => p.st);
  const mt = ts.reduce((a, b) => a + b, 0) / n;
  const mv = vs.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) {
    num += (ts[i] - mt) * (vs[i] - mv);
    den += (ts[i] - mt) ** 2;
  }
  const slope = den > 0 ? num / den : 0; // semitones per second
  // average of first 25% and last 25% for stable endpoints
  const k = Math.max(1, Math.floor(n / 4));
  const start = vs.slice(0, k).reduce((a, b) => a + b, 0) / k;
  const end = vs.slice(-k).reduce((a, b) => a + b, 0) / k;
  const min = Math.min(...vs);
  const max = Math.max(...vs);
  const std = Math.sqrt(vs.reduce((a, b) => a + (b - mv) ** 2, 0) / n);
  return { start, end, min, max, slope, std, mean: mv };
}

// ---------- live tracker ----------
export class PitchTracker {
  constructor() {
    this.ctx = null;
    this.analyser = null;
    this.buf = null;
    this.stream = null;
    this.frames = [];
    this.running = false;
    this.raf = 0;
    this.onFrame = null; // optional cb(f0, rms)
    this.maxRms = 0;
    this.stats = null;
    this.floorSamples = [];
    this.noiseFloor = 0.004;
  }

  async start() {
    // create/resume the AudioContext SYNCHRONOUSLY (user gesture) before any await
    this.ctx = unlockAudio();
    if (this.ctx.state === "suspended") await this.ctx.resume();
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true },
    });
    // iOS: after the getUserMedia await the shared context can be suspended
    // again — resume it here, before wiring the graph.
    if (this.ctx.state === "suspended") await this.ctx.resume().catch(() => {});
    const src = this.ctx.createMediaStreamSource(this.stream);
    // iOS: route through a ~zero-gain node to destination so the input graph
    // actually gets pulled/processed (without it, analyser can see silence).
    // gain is 0.0001 (not exactly 0) because some iOS builds skip zero-gain nodes.
    const outGain = this.ctx.createGain();
    outGain.gain.value = 0.0001;
    src.connect(outGain);
    outGain.connect(this.ctx.destination);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.buf = new Float32Array(this.analyser.fftSize);
    // software gain on the analysis path only (f0 is scale-invariant, but the
    // RMS gate is not — quiet phone mics need a boost to pass it)
    const amp = this.ctx.createGain();
    amp.gain.value = 3;
    src.connect(amp);
    amp.connect(this.analyser);
    this.frames = [];
    this.running = true;
    const loop = () => {
      if (!this.running) return;
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      this.analyser.getFloatTimeDomainData(this.buf);
      let rms = 0;
      for (let i = 0; i < this.buf.length; i++) rms += this.buf[i] * this.buf[i];
      rms = Math.sqrt(rms / this.buf.length);
      if (rms > this.maxRms) this.maxRms = rms;
      // adaptive noise floor from the first ~30 frames (user hasn't spoken yet)
      if (this.floorSamples.length < 30) {
        this.floorSamples.push(rms);
        const a = [...this.floorSamples].sort((x, y) => x - y);
        this.noiseFloor = a[Math.floor(a.length / 2)];
      }
      const minRms = Math.max(0.005, this.noiseFloor * 3);
      const f0 = detectPitch(this.buf, this.ctx.sampleRate, minRms);
      if (f0) this.frames.push({ t: this.ctx.currentTime, f0 });
      this.onFrame?.(f0, rms);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
    return this;
  }

  async stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach((t) => t.stop());
    // NOTE: do NOT close this.ctx — it is the shared unlockAudio() context.
    // Closing it would kill all later mic usage (the 'works once then dies' bug).
    this.stream = null;
    this.analyser = null;
    this.stats = { rawCount: this.frames.length, maxRms: +this.maxRms.toFixed(5), ctxState: this.ctx?.state || "?" };
    return smoothContour(this.frames);
  }
}
