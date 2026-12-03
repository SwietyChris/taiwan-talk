// chat.mjs — conversation flow: state, Mistral calls, bubble rendering,
// demo mode (no key), save-word, per-message translation.

import { getPersona, getScenario, buildSystemPrompt } from "./personas.mjs?v=20";
import { getSettings } from "./store.mjs?v=20";
import { addSavedWord } from "./store.mjs?v=20";
import { chat, transcribeAudio } from "./mistral.mjs?v=20";
import { ensurePinyin, toPinyin } from "./pinyin.mjs?v=20";
import { toTraditional } from "./hanzi.mjs?v=20";
import { t } from "./i18n.mjs?v=20";
import { speak, stopSpeaking, Recorder, pickBestZhVoice, LiveMic, waitForTtsDone, browserRecognitionSupported, listenBrowser, unlockAudio } from "./speech.mjs?v=20";

export class Conversation {
  constructor(personaId, scenarioId) {
    this.persona = getPersona(personaId);
    this.scenario = getScenario(scenarioId);
    this.id = `c${Date.now()}`;
    this.messages = []; // {role, content, spoken?:bool, pinyin?:string, translation?}
    this.demo = !getSettings().connectionCode;
    this.demoIndex = 0;
    this.busy = false;
    this.recorder = null;
    this.translating = false;
    // Runtime-adjustable style (via /slang and /instruction commands)
    this.slangLevel = "normal"; // "max" | "normal" | "min"
    this.customInstructions = ""; // per-chat override; settings default applies when empty
  }

  history() {
    // Only user/assistant messages go to the AI (system notes are UI-only)
    return this.messages.filter((m) => m.role === "user" || m.role === "assistant").map((m) => ({ role: m.role, content: m.content }));
  }

  systemNote(text) {
    const m = { role: "system", content: text };
    this.messages.push(m);
    return m;
  }

  push(role, content, extra = {}) {
    const msg = { role, content, ...extra };
    this.messages.push(msg);
    return msg;
  }

  openingLine() {
    const s = getSettings();
    return this.demo ? this.persona.demoLines[0] : null;
  }

  async sendUserText(text) {
    const clean = (text || "").trim();
    if (!clean || this.busy) return;
    this.push("user", clean);
    const reply = await this.fetchReply(clean);
    return reply;
  }

  async sendSpoken(blob) {
    const s = getSettings();
    const text = await transcribeAudio({ connectionCode: s.connectionCode, blob });
    if (!text) throw new Error("沒有聽到內容（nothing transcribed）— 再試一次，靠近麥克風一點");
    this.push("user", text, { spoken: true });
    return this.fetchReply(text);
  }

  async fetchReply(userText) {
    this.busy = true;
    const s = getSettings();
    try {
      await ensurePinyin();
      let replyText;
      if (this.demo) {
        await new Promise((r) => setTimeout(r, 900 + Math.random() * 700));
        replyText = this.persona.demoLines[this.demoIndex % this.persona.demoLines.length];
        this.demoIndex++;
      } else {
        const messages = [
          {
            role: "system",
            content: buildSystemPrompt(this.persona, this.scenario, {
              slangLevel: this.slangLevel,
              customInstructions: this.customInstructions || s.customInstructions || "",
            }),
          },
          ...this.history().slice(-24),
        ];
        replyText = await chat({
          connectionCode: s.connectionCode,
          model: s.model,
          messages,
          temperature: 0.9,
          maxTokens: 300,
        });
      }
      replyText = await toTraditional(replyText.trim()); // hard Traditional guarantee
      const reply = this.push("assistant", replyText);
      reply.pinyin = toPinyin(replyText);
      if (s.autoSpeak) {
        speak(replyText, { rate: s.ttsRate, voice: pickBestZhVoice(s.ttsVoice) });
      }
      return reply;
    } finally {
      this.busy = false;
    }
  }

  async translate(msg) {
    if (msg.translation || this.translating) return msg.translation;
    const s = getSettings();
    this.translating = true;
    try {
      if (this.demo) {
        msg.translation = "（Demo 模式：加入 API key 後可以翻譯每句話）";
      } else {
        const out = await chat({
          connectionCode: s.connectionCode,
          model: s.model,
          messages: [
            {
              role: "system",
              content:
                "Translate this Taiwan-casual Mandarin sentence into natural English. Keep slang flavor (add a short parenthetical for untranslatable slang). Output ONLY the translation.",
            },
            { role: "user", content: msg.content },
          ],
          temperature: 0.2,
          maxTokens: 200,
        });
        msg.translation = out.trim();
      }
      return msg.translation;
    } finally {
      this.translating = false;
    }
  }
}

// ---- Save-word helper: any selected text can become a vocab card ----

export async function saveSelectedWord(term, context) {
  const clean = (term || "").trim();
  if (!clean) return false;
  await ensurePinyin();
  const w = addSavedWord({
    term: clean,
    pinyin: toPinyin(clean),
    context: (context || "").slice(0, 200),
  });
  return !!w;
}

// ---- DOM rendering ----

function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

export class ChatUI {
  constructor(container, conversation) {
    this.container = container;
    this.conv = conversation;
    this.onStateChange = null;
  }

  notify() { this.onStateChange?.(); }

  render() {
    const c = this.conv;
    this.container.innerHTML = "";
    c.messages.forEach((m, i) => this.container.appendChild(this.bubble(m, i)));
    this.scrollDown();
  }

  bubble(m, idx) {
    const s = getSettings();
    const mine = m.role === "user";
    if (m.role === "system") {
      const note = el("div", "sys-note", `⚙️ ${escapeHtml(m.content)}`);
      return note;
    }
    const wrap = el("div", `msg ${mine ? "mine" : "theirs"}`);
    const bub = el("div", "bubble");
    bub.appendChild(el("div", "hanzi", escapeHtml(m.content)));
    // spoken (🎤 transcribed) user messages also get pinyin — helps character recognition
    const py = m.pinyin ?? (mine && !m.spoken ? "" : toPinyin(m.content));
    if (s.showPinyin && py) bub.appendChild(el("div", "py", escapeHtml(py)));
    if (m.spoken) bub.appendChild(el("div", "tag", t("spokenTag")));
    if (m.translation) bub.appendChild(el("div", "tr", escapeHtml(m.translation)));
    const tools = el("div", "tools");
    // speak
    const sp = el("button", "tool", "🔊");
    sp.title = t("speakThis");
    sp.onclick = () => speak(m.content, { rate: s.ttsRate, voice: pickBestZhVoice(s.ttsVoice) });
    tools.appendChild(sp);
    if (!mine) {
      // translate
      const tr = el("button", "tool", "🌐");
      tr.title = t("translate");
      tr.onclick = async () => {
        tr.textContent = "…";
        await this.conv.translate(m);
        tr.textContent = "🌐";
        this.render();
      };
      tools.appendChild(tr);
      // save word
      const sv = el("button", "tool", "＋存");
      sv.title = t("saveWord");
      sv.onclick = async () => {
        sv.textContent = "…";
        const sel = (window.getSelection?.() || "").toString().trim();
        const term = sel || m.content.slice(0, 12);
        const ok = await saveSelectedWord(term, m.content);
        sv.textContent = ok ? "✓存好" : "～已有";
        this.notify();
        setTimeout(() => { sv.textContent = "＋存"; }, 1200);
      };
      tools.appendChild(sv);
    }
    bub.appendChild(tools);
    wrap.appendChild(bub);
    return wrap;
  }

  typing(on) {
    let t = this.container.querySelector(".typing");
    if (on && !t) {
      t = el("div", "msg theirs typing");
      t.appendChild(el("div", "bubble", "<span>●</span><span>●</span><span>●</span>"));
      this.container.appendChild(t);
      this.scrollDown();
    } else if (!on && t) {
      t.remove();
    }
  }

  error(text) {
    const e = el("div", "chat-error", `⚠️ ${escapeHtml(text)}`);
    this.container.appendChild(e);
    this.scrollDown();
    setTimeout(() => e.remove(), 6000);
  }

  scrollDown() {
    requestAnimationFrame(() => {
      this.container.scrollTop = this.container.scrollHeight;
    });
  }

  async handleSend(textarea, afterReply) {
    const text = textarea.value;
    if (this.conv.busy) return;
    if (text.trim()) {
      textarea.value = "";
      // Slash commands are handled locally — they never reach the AI.
      if (text.trim().startsWith("/")) {
        await this.onCommand?.(text.trim());
        this.render();
        this.notify();
        return;
      }
      this.conv.push("user", text.trim());
      this.render();
      this.typing(true);
      try {
        await this.conv.fetchReply(text);
      } catch (e) {
        this.error(e.message || "發送失敗");
      }
      this.typing(false);
      this.render();
      this.notify();
      afterReply?.();
    }
  }

  // ================= mic modes: tap | hold | live =================

  async afterUserUtterance(blob, micBtn) {
    const s = getSettings();
    this.typing(true);
    try {
      await this.conv.sendSpoken(blob);
    } catch (e) {
      this.error(e.message || "語音辨識失敗");
      // auto-fallback to browser recognition (Chrome/Edge), once
      if (s.sttMode === "auto" && browserRecognitionSupported()) {
        this.conv.systemNote("Voxtral 失敗，改用瀏覽器語音辨識 — 請再說一次 🎤");
        this.render();
        this.startBrowserSTT(micBtn);
      }
    }
    this.typing(false);
    this.render();
    this.notify();
  }

  // tap mode: click to start, click to stop & send
  async handleMic(micBtn) {
    unlockAudio(); // iOS: resume AudioContext inside the tap gesture
    const s = getSettings();
    if (this.conv.busy) return;
    if (this.recognition) { this.stopBrowserSTT(micBtn); return; }
    if (this.recorder) {
      micBtn.classList.remove("recording");
      const blob = await this.recorder.stop();
      this.recorder = null;
      if (!blob) return;
      await this.afterUserUtterance(blob, micBtn);
    } else {
      stopSpeaking();
      if (s.sttMode === "browser" || (!s.connectionCode && s.sttMode === "auto")) {
        this.startBrowserSTT(micBtn);
        return;
      }
      try {
        this.recorder = await new Recorder().start();
        micBtn.classList.add("recording");
      } catch {
        this.error("麥克風權限失敗。檢查瀏覽器的麥克風權限設定。");
      }
    }
  }

  // hold mode: press-and-hold to talk
  async handleMicDown(micBtn) {
    unlockAudio();
    const s = getSettings();
    if (this.conv.busy || this.recorder || this.recognition || this.live) return;
    stopSpeaking();
    try {
      this.recorder = await new Recorder().start();
      micBtn.classList.add("recording");
    } catch {
      this.error("麥克風權限失敗。檢查瀏覽器的麥克風權限設定。");
    }
  }

  async handleMicUp(micBtn) {
    if (!this.recorder) return;
    micBtn.classList.remove("recording");
    const blob = await this.recorder.stop();
    this.recorder = null;
    if (!blob) return;
    await this.afterUserUtterance(blob, micBtn);
  }

  // browser STT (Chrome/Edge live recognition) — used in demo mode & as fallback
  startBrowserSTT(micBtn) {
    if (this.recognition) return;
    micBtn.classList.add("recording");
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      this.recognition = null;
      micBtn.classList.remove("recording");
    };
    this.recognition = listenBrowser({
      onResult: async (text) => {
        finish();
        this.conv.push("user", text, { spoken: true });
        this.render();
        this.typing(true);
        try {
          await this.conv.fetchReply(text);
        } catch (e) {
          this.error(e.message || "回覆失敗");
        }
        this.typing(false);
        this.render();
        this.notify();
      },
      onError: (e) => {
        finish();
        this.error(e.message || "瀏覽器辨識失敗");
      },
      onEnd: finish,
    });
  }

  stopBrowserSTT(micBtn) {
    try { this.recognition?.stop(); } catch {}
    this.recognition = null;
    micBtn.classList.remove("recording");
  }

  // live mode: hands-free continuous loop.
  // listen → detect ~pauseSec silence → transcribe (Voxtral) → reply → TTS → repeat.
  async liveStart(micBtn) {
    unlockAudio();
    if (this.live) return;
    const s = getSettings();
    if (!s.connectionCode) {
      this.error(t("needKey"));
      return;
    }
    try {
      this.liveMic = new LiveMic();
      await this.liveMic.open();
    } catch {
      this.error("麥克風權限失敗。檢查瀏覽器的麥克風權限設定。");
      this.liveMic = null;
      return;
    }
    this.live = { stop: false };
    micBtn.classList.add("live");
    this.liveState("listening");
    this.liveLoop(micBtn);
  }

  liveStop(micBtn) {
    if (this.live) this.live.stop = true;
    if (this.liveMic) { this.liveMic.close(); this.liveMic = null; }
    this.live = null;
    micBtn.classList.remove("live");
    this.liveState(null);
  }

  liveState(state) {
    const chip = document.getElementById("live-chip");
    if (!chip) return;
    const map = {
      listening: [t("liveListening"), "listen"],
      speaking: [t("liveSpeaking"), "speak"],
      processing: [t("liveProcessing"), "proc"],
      ai: [t("liveAi"), "ai"],
    };
    if (!state) { chip.style.display = "none"; return; }
    const [txt, cls] = map[state] || map.listening;
    chip.style.display = "";
    chip.textContent = txt;
    chip.className = `live-chip ${cls}`;
  }

  async liveLoop(micBtn) {
    const s0 = getSettings();
    const pauseMs = Math.max(600, (s0.voicePauseSec || 1.5) * 1000);
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const mic = this.liveMic;

    while (this.live && !this.live.stop && mic) {
      // 1) wait for speech to begin (poll every 100ms)
      this.liveState("listening");
      let spoke = false;
      while (!this.live?.stop && !spoke) {
        if (mic.isSpeech()) {
          // require ~180ms of sustained sound to trigger
          let hits = 0;
          for (let i = 0; i < 6; i++) {
            await sleep(30);
            if (mic.isSpeech()) hits++;
          }
          if (hits >= 3) spoke = true;
        } else {
          await sleep(100);
        }
      }
      if (this.live?.stop) break;

      // 2) record the utterance until `pauseMs` of silence (cap 25s)
      this.liveState("speaking");
      mic.startUtterance();
      let lastVoice = Date.now();
      const started = Date.now();
      while (!this.live?.stop) {
        if (mic.isSpeech()) lastVoice = Date.now();
        else if (Date.now() - lastVoice > pauseMs) break;
        if (Date.now() - started > 25000) break; // max utterance
        await sleep(80);
      }
      const blob = await mic.endUtterance();
      if (this.live?.stop) break;
      if (!blob || blob.size < 1500) continue; // no real speech captured

      // 3) process: transcribe → reply (renders) — mute mic to avoid echo
      this.liveState("processing");
      mic.mute();
      try {
        await this.conv.sendSpoken(blob);
        this.render();
        this.notify();
      } catch (e) {
        this.error(e.message || "語音辨識失敗");
        // browser-STT fallback doesn't fit the live loop cleanly; keep Voxtral-only
      }

      // 4) wait for the AI's voice to finish, then reopen the mic
      this.liveState("ai");
      await waitForTtsDone();
      await sleep(250); // small beat
      mic.unmute();
    }
    this.liveStop(micBtn);
  }
}

export { stopSpeaking };
