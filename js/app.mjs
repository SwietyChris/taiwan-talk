const APP_VERSION = "v20";
// app.mjs — taiwan-talk application shell: home view, chat view, settings,
// review modal, history, saved words.

import { PERSONAS, SCENARIOS, getPersona, getScenario } from "./personas.mjs?v=20";
import { Conversation, ChatUI, stopSpeaking } from "./chat.mjs?v=20";
import { requestReview, saveReviewVocab } from "./review.mjs?v=20";
import { getSettings, updateSettings, saveConversation, getConversations, deleteConversation, getSavedWords, removeSavedWord } from "./store.mjs?v=20";
import { onVoicesReady, pickBestZhVoice, getMandarinVoices, speak } from "./speech.mjs?v=20";
import { ensurePinyin, toPinyin } from "./pinyin.mjs?v=20";
import { listModels, chat } from "./mistral.mjs?v=20";
import { toTraditional, ensureConverter } from "./hanzi.mjs?v=20";
import { initToneLab, tonelabOnShow, renderPairGrid, refreshToneLabStatic } from "./tonelab-ui.mjs?v=20";
import { t, applyI18n, lang } from "./i18n.mjs?v=20";
import { initCards, cardsOnShow } from "./flashcards.mjs?v=20";

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

let conv = null;
let chatUI = null;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

// ---------- Settings modal ----------

const personaTag = (p) => (lang() === "en" ? p.taglineEn : p.tagline);
const scenarioLabel = (sc) => (lang() === "en" ? sc.labelEn : sc.label);

function applyFontSize() {
  const s = getSettings();
  document.documentElement.classList.remove("fs-big", "fs-xl");
  if (s.fontSize === "big") document.documentElement.classList.add("fs-big");
  else if (s.fontSize === "xl") document.documentElement.classList.add("fs-xl");
}

function applyTheme() {
  const root = document.documentElement;
  root.dataset.theme = getSettings().theme === "light" ? "light" : "dark";
  $('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue("--bg").trim();
}

function refreshMicPills() {
  const m = getSettings().micMode || "tap";
  $$(".mic-mode-row .mm-pill").forEach((p) => p.classList.toggle("sel", p.dataset.mode === m));
}

function openSettings() {
  const s = getSettings();
  $("#set-lang").value = lang();
  $("#set-theme").value = document.documentElement.dataset.theme;
  $("#set-code").value = s.connectionCode;
  $("#set-code-status").textContent = "";
  $("#set-model").value = s.model;
  $("#set-model").dataset.custom = s.model;
  $("#set-rate").value = s.ttsRate;
  $("#set-rate-num").textContent = `${(+s.ttsRate).toFixed(2)}×`;
  $("#set-stt").value = s.sttMode || "auto";
  $("#set-pause").value = s.voicePauseSec || 1.5;
  $("#set-pause-num").textContent = `${+(s.voicePauseSec || 1.5)}s`;
  $("#set-fontsize").value = s.fontSize || "big";
  $("#set-pinyin").checked = !!s.showPinyin;
  $("#set-autospeak").checked = !!s.autoSpeak;
  $("#set-instructions").value = s.customInstructions || "";
  fillVoiceOptions();
  $("#settings").classList.add("open");
}

function fillVoiceOptions() {
  const s = getSettings();
  const sel = $("#set-voice");
  const selected = $("#settings").classList.contains("open") ? sel.value : s.ttsVoice;
  const zhVoices = getMandarinVoices();
  sel.innerHTML = "";
  if (!zhVoices.length) {
    sel.innerHTML = `<option value="">${esc(t("voiceNone"))}</option>`;
    return;
  }
  const opts = zhVoices.map(
    (v) => `<option value="${esc(v.name)}" ${v.name === selected ? "selected" : ""}>${esc(v.name)} — ${esc(v.lang)}</option>`
  );
  sel.innerHTML = `<option value="">${esc(t("voiceAuto"))}</option>` + opts.join("");
}

async function saveSettings() {
  const codeInput = $("#set-code");
  const code = codeInput.value.trim().toLowerCase();
  const status = $("#set-code-status");
  status.textContent = "";
  if (code && code !== getSettings().connectionCode) {
    if (!/^[a-f0-9]{64}$/.test(code)) {
      status.textContent = t("invalidCodeFormat");
      codeInput.focus();
      return;
    }
    const button = $("#set-save");
    button.disabled = true;
    codeInput.readOnly = true;
    status.textContent = t("checkingCode");
    try {
      await listModels(code);
    } catch (error) {
      status.textContent = error.message;
      return;
    } finally {
      button.disabled = false;
      codeInput.readOnly = false;
    }
  }
  updateSettings({
    connectionCode: code,
    model: $("#set-model").value || "mistral-small-latest",
    ttsVoice: $("#set-voice").value || "",
    ttsRate: parseFloat($("#set-rate").value) || 0.95,
    showPinyin: $("#set-pinyin").checked,
    autoSpeak: $("#set-autospeak").checked,
    sttMode: $("#set-stt").value || "auto",
    voicePauseSec: parseFloat($("#set-pause").value) || 1.5,
    fontSize: $("#set-fontsize").value || "big",
    theme: $("#set-theme").value,
    customInstructions: $("#set-instructions").value.trim(),
    lang: $("#set-lang").value === "en" ? "en" : "zh",
  });
  $("#settings").classList.remove("open");
  applyI18n();
  applyFontSize();
  applyTheme();
  refreshMicPills();
  renderHome();
  renderPairGrid?.();
  refreshToneLabStatic?.();
  chatUI?.render();
  cardsOnShow?.();
}

// ---------- Home view ----------

function renderHome() {
  const s = getSettings();
  $("#demo-banner").style.display = s.connectionCode ? "none" : "";

  // personas
  const grid = $("#persona-grid");
  const activePersona = selectedPersona();
  grid.innerHTML = PERSONAS.map(
    (p) => `
    <button class="persona-card${p.id === activePersona ? " sel" : ""}" data-persona="${p.id}" aria-pressed="${p.id === activePersona}">
      <span class="p-emoji">${p.emoji}</span>
      <span class="p-name">${p.name}</span>
      <span class="p-py">${p.pinyinName}</span>
      <span class="p-tag">${esc(personaTag(p))}</span>
    </button>`
  ).join("");

  // scenarios
  const activeScenario = selectedScenario();
  $("#scenario-row").innerHTML = SCENARIOS.map(
    (sc) => `
    <button class="chip${sc.id === activeScenario ? " sel" : ""}" data-scenario="${sc.id}" aria-pressed="${sc.id === activeScenario}">
      <span>${sc.icon}</span> ${esc(scenarioLabel(sc))}
    </button>`
  ).join("");

  // history
  const history = getConversations();
  $("#history-list").innerHTML = history.length
    ? history
        .slice(0, 8)
        .map(
          (c) => `
      <div class="history-item" data-conv="${c.id}">
        <div class="h-line">
          <span class="h-persona">${esc(c.personaName || "")}</span>
          <span class="h-scenario">${esc(lang() === "en" ? getScenario(c.scenarioId)?.labelEn || c.scenarioLabel || "" : c.scenarioLabel || "")}</span>
          <span class="h-date">${new Date(c.startedAt).toLocaleDateString()}</span>
        </div>
        <div class="h-msgs">${c.messages.length} ${t("msgsWord")}${c.review ? " " + t("hasReview") : ""}</div>
      </div>`
        )
        .join("")
    : `<div class="history-empty">${t("historyEmpty")}</div>`;

  // saved words
  const words = getSavedWords();
  $("#word-count").textContent = words.length;
  $("#words-list").innerHTML = words.length
    ? words
        .slice(0, 30)
        .map(
          (w) => `
      <div class="word-card">
        <div class="w-term">${esc(w.term)}</div>
        <div class="w-py">${esc(w.pinyin)}</div>
        <div class="w-en">${esc(w.meaning)}</div>
        <button class="w-del" data-del="${w.id}" title="刪除">✕</button>
      </div>`
        )
        .join("")
    : `<div class="history-empty">${t("wordsEmpty")}</div>`;
}

function selectedPersona() {
  return $(".persona-card.sel")?.dataset.persona || PERSONAS[0].id;
}
function selectedScenario() {
  return $("#scenario-row .chip.sel")?.dataset.scenario || SCENARIOS[0].id;
}

function markSelection(buttons, selected) {
  for (const button of buttons) {
    const active = button === selected;
    button.classList.toggle("sel", active);
    button.setAttribute("aria-pressed", active);
  }
}

// ---------- Chat flow ----------

// ---------- Chat commands (typed with / in the chat box) ----------

const HELP_TEXT = [
  "可用指令（Commands）:",
  "/help — 這份清單",
  "/slang max|normal|min — 用語強度（道地↔簡單）",
  "/instruction <文字> — 給 AI 的特別指示，例如 /instruction 只用 HSK3 單字",
  "/instruction clear — 清掉特別指示",
  "/persona 小安|阿哲|周老師 — 換聊天對象（對話保留）",
  "/scenario <名> — 換情境，例如 /scenario 夜市",
  "/speed 0.5~1.3 — 語音速度（/slow = 0.75、/fast = 1.05）",
  "/clear — 重新開始這個對話",
  "也可以直接用自然語言跟 AI 說，例如「講慢一點」「少用 slang」「我們來聊夜市」。",
].join("\n");

async function runChatCommand(cmdline) {
  const parts = cmdline.trim().split(/\s+/);
  const cmd = (parts.shift() || "").toLowerCase();
  const rest = cmdline.trim().slice(cmd.length).trim();
  const s = getSettings();

  switch (cmd) {
    case "/help":
      conv.systemNote(HELP_TEXT);
      return;
    case "/slang": {
      const v = (rest || "").toLowerCase();
      if (["max", "多", "滿", "满", "high"].includes(v)) conv.slangLevel = "max";
      else if (["min", "少", "low", "simple", "簡單", "简单"].includes(v)) conv.slangLevel = "min";
      else conv.slangLevel = "normal";
      conv.systemNote(`Slang 強度：${conv.slangLevel}（max=超道地 normal=自然 min=簡單清楚）`);
      return;
    }
    case "/instruction": {
      if (!rest || rest.toLowerCase() === "clear" || rest.toLowerCase() === "清除") {
        conv.customInstructions = "";
        conv.systemNote("已清掉特別指示（用設定裡的預設）");
      } else {
        conv.customInstructions = rest;
        conv.systemNote(`特別指示已設定：${rest}`);
      }
      return;
    }
    case "/persona": {
      const p = PERSONAS.find(
        (x) => x.name === rest || x.id === rest.toLowerCase() || rest.includes(x.name)
      );
      if (!p) return conv.systemNote(`找不到「${rest}」— 可以選：${PERSONAS.map((x) => x.name).join("、")}`);
      conv.persona = p;
      conv.personaName = p.name;
      conv.systemNote(`換成 ${p.name} 了，對話繼續～`);
      return;
    }
    case "/scenario": {
      const sc = SCENARIOS.find((x) => x.label.includes(rest) || x.id === rest || x.labelEn.toLowerCase().includes(rest.toLowerCase()));
      if (!sc) return conv.systemNote(`找不到「${rest}」— 可以選：${SCENARIOS.map((x) => x.label).join("、")}`);
      conv.scenario = sc;
      conv.scenarioLabel = sc.label;
      conv.systemNote(`情境換成「${sc.label}」了`);
      return;
    }
    case "/speed": {
      const v = parseFloat(rest);
      if (!v || v < 0.4 || v > 1.6) return conv.systemNote("用法：/speed 0.8（範圍 0.5~1.3）");
      updateSettings({ ttsRate: v });
      conv.systemNote(`語速 → ${v.toFixed(2)}×`);
      return;
    }
    case "/slow":
      updateSettings({ ttsRate: 0.75 });
      conv.systemNote("語速 → 0.75×");
      return;
    case "/fast":
      updateSettings({ ttsRate: 1.05 });
      conv.systemNote("語速 → 1.05×");
      return;
    case "/clear":
      conv.messages = [];
      conv.demoIndex = 0;
      conv.systemNote("對話重來！新的開始 🌱");
      if (conv.demo) {
        const m = conv.messages.length ? null : conv.push("assistant", conv.persona.demoLines[0]);
        if (m) m.pinyin = toPinyin(m.content);
      } else {
        await openFromAI(conv.persona, conv.scenario);
      }
      return;
    default:
      conv.systemNote(`不認識「${cmd}」— 打 /help 看所有指令`);
  }
}

function startChat(personaId, scenarioId, existing) {
  stopSpeaking();
  const persona = getPersona(personaId);
  const scenario = getScenario(scenarioId);
  conv = existing || new Conversation(personaId, scenarioId);
  if (!existing) {
    conv.personaName = persona.name;
    conv.scenarioLabel = scenario.label;
    conv.startedAt = new Date().toISOString();
  }
  chatUI = new ChatUI($("#chat-log"), conv);
  chatUI.onStateChange = renderHome;
  chatUI.onCommand = runChatCommand;
  $("#chat-title").innerHTML = `${persona.emoji} ${persona.name} <span class="ct-sub">${esc(scenarioLabel(scenario))}</span>`;
  showView("chat");
  if (!existing || conv.messages.length === 0) {
    if (conv.demo) {
      conv.demoIndex = 1;
      const m = conv.push("assistant", persona.demoLines[0]);
      m.pinyin = toPinyin(m.content);
    } else {
      // live mode: ask the AI for a natural opening line for this scenario
      openFromAI(persona, scenario);
    }
  }
  chatUI.render();
  if (window.matchMedia("(pointer: fine)").matches) $("#chat-input").focus({ preventScroll: true });
}

async function openFromAI(persona, scenario) {
  chatUI.typing(true);
  const s = getSettings();
  let opener = null;
  try {
    opener = (
      await chat({
        connectionCode: s.connectionCode,
        model: s.model,
        messages: [
          {
            role: "system",
            content: `你是${persona.name}，情境：${scenario.label}。${scenario.instruction}\n用 1-2 句自然的台灣中文跟對方打開話題（繁體、口語、結尾帶一個問題）。不要提「AI」「情境」這些字。`,
          },
          { role: "user", content: "（開始）" },
        ],
        temperature: 0.9,
        maxTokens: 150,
      })
    ).trim();
  } catch {
    opener = null; // fall back below
  }
  if (!opener) opener = persona.demoLines[0];
  opener = await toTraditional(opener);
  conv.messages = [];
  const m = conv.push("assistant", opener);
  m.pinyin = toPinyin(m.content);
  if (s.autoSpeak) {
    speak(m.content, { rate: s.ttsRate, voice: pickBestZhVoice(s.ttsVoice) });
  }
  chatUI.typing(false);
  chatUI.render();
}

function persistConv() {
  saveConversation({
    id: conv.id,
    personaName: conv.personaName,
    scenarioLabel: conv.scenarioLabel,
    startedAt: conv.startedAt,
    personaId: conv.persona.id,
    scenarioId: conv.scenario.id,
    messages: conv.messages,
    slangLevel: conv.slangLevel,
    customInstructions: conv.customInstructions,
    review: conv.review || null,
  });
}

async function endAndReview() {
  if (!conv || conv.messages.length === 0) return backHome();
  const btn = $("#end-chat");
  btn.disabled = true;
  btn.textContent = t("endChatBusy");
  try {
    const review = await requestReview(conv, conv.persona);
    conv.review = review;
    persistConv();
    showReview(review);
  } catch (e) {
    alert(`復盤失敗：${e.message}`);
  }
  btn.disabled = false;
  btn.textContent = t("endChat");
}

function showReview(review) {
  const r = $("#review");
  const sect = (title, items, cls = "") =>
    items?.length
      ? `<section class="rv ${cls}"><h3>${title}</h3><ul>${items
          .map((i) => `<li>${esc(i)}</li>`)
          .join("")}</ul></section>`
      : "";
  const corr = (review.corrections || [])
    .map(
      (c) =>
        `<li><span class="c-orig">${esc(c.original)}</span> → <span class="c-better">${esc(c.better)}</span><div class="c-why">${esc(c.why)}</div></li>`
    )
    .join("");
  const slang = (review.slang_and_register || [])
    .map(
      (s) =>
        `<li><b>${esc(s.term)}</b> — ${esc(s.meaning)} <span class="badge reg-${esc((s.register || "neutral").split(/[\s-]/)[0])}">${esc(s.register)}</span>${s.tip ? `<div class="c-why">${esc(s.tip)}</div>` : ""}</li>`
    )
    .join("");
  const vocab = (review.vocab_to_learn || [])
    .map((v) => `<li><b>${esc(v.term)}</b> <span class="py">${esc(v.pinyin)}</span> — ${esc(v.meaning)}</li>`)
    .join("");

  $("#review-body").innerHTML = `
    <p class="rv-overall">${esc(review.overall)}</p>
    ${sect(t("rvStrengths"), review.strengths)}
    ${corr ? `<section class="rv"><h3>${t("rvCorr")}</h3><ul class="corrections">${corr}</ul></section>` : ""}
    ${slang ? `<section class="rv"><h3>${t("rvSlang")}</h3><ul class="slang">${slang}</ul></section>` : ""}
    ${sect(t("rvTone"), review.tone_notes, "tone")}
    ${vocab ? `<section class="rv"><h3>${t("rvVocab")}</h3><ul class="vocab">${vocab}</ul></section>` : ""}
    ${sect(t("rvNext"), review.next_practice)}
    <button id="save-vocab" class="btn secondary">${t("saveVocab")}</button>
  `;
  $("#save-vocab").onclick = () => {
    const added = saveReviewVocab(review);
    $("#save-vocab").textContent = added.length
      ? t("savedN", { n: added.length })
      : t("savedAll");
    renderHome();
  };
  r.classList.add("open");
}

function resizeChat() {
  const viewport = window.visualViewport;
  if (viewport?.scale === 1) {
    $("#chat").style.setProperty("--chat-viewport-height", `${viewport.height}px`);
  } else {
    $("#chat").style.removeProperty("--chat-viewport-height");
  }
}

function showView(name) {
  const target = $("#" + name); // home | chat | tonelab | cards
  if (!target) {
    console.error("[taiwan-talk] view not found:", name);
    showErrorBanner("畫面載入有問題（view missing: " + name + "）— 請按 Ctrl+Shift+R 強制重新整理");
    return;
  }
  $$(".view").forEach((v) => v.classList.remove("active"));
  target.classList.add("active");
  document.body.classList.toggle("chat-open", name === "chat");
  if (name === "chat") {
    resizeChat();
    window.scrollTo(0, 0);
  }
  $$(".tab").forEach((t) => t.classList.toggle("sel", t.dataset.view === (name === "chat" ? "home" : name)));
  if (name === "tonelab") tonelabOnShow?.();
  if (name === "cards") cardsOnShow?.();
}

function backHome() {
  stopSpeaking();
  if (chatUI) {
    chatUI.liveStop($("#mic-btn"));
    chatUI.stopBrowserSTT($("#mic-btn"));
    try { chatUI.recorder?.abort(); } catch {}
    $("#mic-btn").textContent = "🎤";
    $("#mic-btn").classList.remove("recording", "live");
  }
  stopSpeaking();
  if (conv && conv.messages.length) persistConv();
  showView("home");
  renderHome();
}

// ---------- Boot ----------

function showErrorBanner(text) {
  let el = document.getElementById("boot-error");
  if (!el) {
    el = document.createElement("div");
    el.id = "boot-error";
    el.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:9999;background:#5d1f2e;color:#ffd9e0;padding:10px 14px;font:12.5px/1.4 system-ui;border-bottom:1px solid #8a3a4d";
    document.body.appendChild(el);
  }
  el.textContent = "⚠️ " + text;
  console.error("[taiwan-talk]", text);
}

window.addEventListener("error", (e) => showErrorBanner((e.message || "error") + " (" + (e.filename || "").split("/").pop() + ":" + e.lineno + ")"));
window.addEventListener("unhandledrejection", (e) => showErrorBanner("Promise: " + (e.reason?.message || e.reason)));

async function boot() {
  window.__TT_BOOTED__ = true;
  console.log("[taiwan-talk] boot " + APP_VERSION);
  applyTheme();
  await Promise.all([ensurePinyin(), ensureConverter()]);

  // voices
  onVoicesReady(() => fillVoiceOptions());

  // demo banner
  $("#demo-banner").style.display = getSettings().connectionCode ? "none" : "";

  applyI18n();
  renderHome();

  applyFontSize();
  refreshMicPills();
  initToneLab();
  initCards();

  // top tabs
  $$(".tab").forEach((t) => (t.onclick = () => showView(t.dataset.view)));

  // settings
  $("#btn-settings").onclick = openSettings;
  $("#voice-preview").onclick = () => {
    speak("你好，歡迎來台灣！今天想喝什麼？", {
      rate: parseFloat($("#set-rate").value) || 0.95,
      voice: pickBestZhVoice($("#set-voice").value),
    });
  };
  $("#set-close").onclick = () => $("#settings").classList.remove("open");
  $("#set-save").onclick = saveSettings;
  $("#set-pause").oninput = (e) => {
    $("#set-pause-num").textContent = `${+e.target.value}s`;
  };
  $("#set-rate").oninput = (e) => {
    $("#set-rate-num").textContent = `${(+e.target.value).toFixed(2)}×`;
  };
  $("#settings").addEventListener("click", (e) => {
    if (e.target.id === "settings") $("#settings").classList.remove("open");
  });

  // persona / scenario selection
  $("#persona-grid").addEventListener("click", (e) => {
    const card = e.target.closest(".persona-card");
    if (!card) return;
    markSelection($$(".persona-card"), card);
  });
  $("#scenario-row").addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    markSelection($$("#scenario-row .chip"), chip);
  });

  // start
  $("#btn-start").onclick = () => startChat(selectedPersona(), selectedScenario());

  // history re-open / delete
  $("#history-list").addEventListener("click", (e) => {
    const item = e.target.closest(".history-item");
    if (!item) return;
    const c = getConversations().find((x) => x.id === item.dataset.conv);
    if (!c) return;
    startChat(c.personaId, c.scenarioId, {
      ...new Conversation(c.personaId, c.scenarioId),
      ...c,
      id: c.id,
      personaName: c.personaName,
      scenarioLabel: c.scenarioLabel,
      startedAt: c.startedAt,
      demo: !getSettings().connectionCode,
      messages: c.messages || [],
      busy: false,
    });
  });

  // saved words delete
  $("#words-list").addEventListener("click", (e) => {
    const del = e.target.closest("[data-del]");
    if (!del) return;
    removeSavedWord(del.dataset.del);
    renderHome();
  });

  // chat controls
  $("#btn-back").onclick = backHome;
  $("#btn-send").onclick = async () => {
    await chatUI.handleSend($("#chat-input"), persistConv);
  };
  $("#chat-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      $("#btn-send").click();
    }
  });
  window.visualViewport?.addEventListener("resize", () => {
    if (document.body.classList.contains("chat-open")) resizeChat();
  });
  // mic: mode-aware (tap / hold / live) + mode pills
  const micBtn = $("#mic-btn");
  micBtn.style.touchAction = "none";
  micBtn.addEventListener("pointerdown", (e) => {
    if (getSettings().micMode === "hold") { e.preventDefault(); chatUI?.handleMicDown(micBtn); }
  });
  micBtn.addEventListener("pointerup", () => { if (getSettings().micMode === "hold") chatUI?.handleMicUp(micBtn); });
  micBtn.addEventListener("pointerleave", () => { if (getSettings().micMode === "hold") chatUI?.handleMicUp(micBtn); });
  micBtn.addEventListener("pointercancel", () => { if (getSettings().micMode === "hold") chatUI?.handleMicUp(micBtn); });
  micBtn.addEventListener("click", () => {
    const m = getSettings().micMode || "tap";
    if (m === "live") {
      if (chatUI?.live) { chatUI.liveStop(micBtn); micBtn.textContent = "🎤"; }
      else if (chatUI) { chatUI.liveStart(micBtn); micBtn.textContent = "⏹"; }
    } else if (m === "tap") {
      chatUI?.handleMic(micBtn);
    }
  });
  $(".mic-mode-row").addEventListener("click", (e) => {
    const pill = e.target.closest(".mm-pill");
    if (!pill) return;
    const mode = pill.dataset.mode;
    const prev = getSettings().micMode;
    if (prev !== mode && chatUI) {
      if (chatUI.live) { chatUI.liveStop(micBtn); micBtn.textContent = "🎤"; }
      if (chatUI.recognition) chatUI.stopBrowserSTT(micBtn);
    }
    updateSettings({ micMode: mode });
    refreshMicPills();
  });
  $("#end-chat").onclick = endAndReview;
  $("#review-close").onclick = () => {
    $("#review").classList.remove("open");
    backHome();
  };

  // deep links: #tonelab opens the Tone Lab directly
  const applyHash = () => {
    if (location.hash === "#tonelab") showView("tonelab");
    else if (location.hash === "" || location.hash === "#") showView("home");
  };
  applyHash();
  window.addEventListener("hashchange", applyHash);

  // ?debug=1: dump computed styles AFTER views settle (diagnostics)
  if (location.search.includes("debug")) {
    setTimeout(() => {
      const pick = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return sel + ": NOT FOUND";
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return sel + ": display=" + cs.display + " vis=" + cs.visibility + " op=" + cs.opacity + " rect=" + Math.round(r.x) + "," + Math.round(r.y) + "," + Math.round(r.width) + "x" + Math.round(r.height) + " kids=" + el.children.length;
      };
      const pre = document.createElement("pre");
      pre.id = "debug-info";
      pre.style.cssText = "color:#7ae582;font-size:11px;white-space:pre-wrap;padding:12px;z-index:999;background:#000;";
      pre.textContent = [
        "=== TAIWAN-TALK DEBUG " + APP_VERSION + " ===",
        "hash=" + location.hash,
        "htmlClass=" + document.documentElement.className,
        "views=" + Array.from(document.querySelectorAll(".view")).map((v) => v.id + ":" + v.className + ":" + getComputedStyle(v).display).join(" | "),
        pick("#tonelab"), pick("#tl-head"), pick(".tl-title"), pick("#tl-pair-grid"), pick("#tl-prod"), pick(".tl-drill"),
        "gridKids=" + (document.querySelector("#tl-pair-grid")?.children.length ?? "-"),
      ].join(String.fromCharCode(10));
      document.body.appendChild(pre);
    }, 600);
  }
}

boot();
