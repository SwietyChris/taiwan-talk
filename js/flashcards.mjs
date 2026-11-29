// flashcards.mjs — 詞卡 flashcards from the TOCFL 八千詞表 (js/wordlist.mjs).
// - level picker (Novice 1-2 + Level 1-5), due/new/learned stats
// - review session: tap card to flip (English generated via Mistral, cached),
//   grade Again/Hard/Good/Easy with SM-2-lite scheduling in localStorage
// - 🔊 pronunciation with the device zh-TW voice (Mistral TTS has no Mandarin)
// - 🎤 "practice with Mistral": see the English, say/type the word, Voxtral
//   transcribes, Mistral judges and comments, then the word is spoken aloud

import { WORDLIST } from "./wordlist.mjs?v=11";
import { load, save, getSettings } from "./store.mjs?v=11";
import { chatJson, transcribeAudio } from "./mistral.mjs?v=11";
import { speak, stopSpeaking, Recorder, pickBestZhVoice, unlockAudio } from "./speech.mjs?v=11";
import { t } from "./i18n.mjs?v=11";

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const DAY = 86400000;
const selectedLevels = new Set(WORDLIST.levels.map((l) => l.id));
let session = null; // {queue: [{key, levelId, row}], idx, flipped}
let practice = null; // {words: [...], idx}
let recorder = null;

// ---------- helpers ----------

const levelById = (id) => WORDLIST.levels.find((l) => l.id === id);
const firstAlt = (w) => w.split("/")[0].trim();
const keyOf = (levelId, w) => `${levelId}|${firstAlt(w)}`;
const ctxOf = (row) => (row[0] >= 0 ? WORDLIST.contexts[row[0]] : "");

function allWords(levelIds) {
  const out = [];
  for (const id of levelIds) {
    const lv = levelById(id);
    if (!lv) continue;
    for (const row of lv.words) out.push({ key: keyOf(id, row[1]), levelId: id, row });
  }
  return out;
}

// ---------- SRS (SM-2-lite) ----------

export function gradeCard(key, g) {
  const st = load();
  st.cards = st.cards || {};
  const c = st.cards[key] || { ef: 2.5, ivl: 0, n: 0, due: 0 };
  const now = Date.now();
  if (g === "again") { c.ivl = 0; c.ef = Math.max(1.3, c.ef - 0.2); c.due = now + 10 * 60000; }
  else if (g === "hard") { c.ivl = c.n === 0 ? 1 : Math.max(1, Math.round(c.ivl * 1.2)); c.ef = Math.max(1.3, c.ef - 0.15); c.due = now + c.ivl * DAY; }
  else if (g === "good") { c.ivl = c.n === 0 ? 1 : c.n === 1 ? 3 : Math.max(2, Math.round(c.ivl * c.ef)); c.due = now + c.ivl * DAY; }
  else { c.ivl = Math.round((c.ivl || 1) * c.ef * 1.3) + (c.n === 0 ? 3 : 0); c.ef = Math.min(3, c.ef + 0.15); c.due = now + c.ivl * DAY; }
  c.n += 1;
  st.cards[key] = c;
  save();
  return c;
}

function dueCount(levelIds) {
  const now = Date.now();
  const st = load().cards || {};
  let due = 0, learned = 0;
  for (const w of allWords(levelIds)) {
    const c = st[w.key];
    if (!c) continue;
    learned++;
    if (c.due <= now) due++;
  }
  return { due, learned, total: allWords(levelIds).length };
}

// ---------- translations (Mistral, cached in localStorage) ----------

async function ensureTranslations(keys) {
  const st = load();
  st.translations = st.translations || {};
  const missing = keys.filter((k) => !st.translations[k]);
  if (!missing.length) return;
  const s = getSettings();
  if (!s.apiKey) return; // demo mode: no translations
  const words = missing.map((k) => k.split("|")[1]);
  const out = await chatJson({
    apiKey: s.apiKey,
    model: s.model,
    schemaName: "translations",
    schema: {
      type: "object",
      properties: { items: { type: "array", items: { type: "object", properties: { k: { type: "string" }, en: { type: "string" } }, required: ["k", "en"] } } },
      required: ["items"],
    },
    messages: [
      { role: "system", content: "You translate Mandarin vocabulary (Traditional Chinese, Taiwan usage) into concise English (1-6 words, a short gloss). Output JSON only: {\"items\":[{\"k\":<the exact input word>,\"en\":<gloss>}]}. Preserve order; k must match the input exactly." },
      { role: "user", content: JSON.stringify(words) },
    ],
    maxTokens: 900,
  });
  const map = {};
  for (const it of out?.items || []) {
    if (it?.k && it?.en) map[it.k] = it.en;
  }
  // map back by position as fallback if k mismatches
  missing.forEach((k, i) => {
    if (!st.translations[k] && !map[k]) {
      const hit = (out?.items || []).find((x) => x?.en && words[i] && x.k === words[i]);
      if (hit) map[k] = hit.en;
    }
  });
  Object.assign(st.translations, map);
  // store keyed by full key
  const st2 = load();
  for (const k of missing) if (map[k]) st2.translations[k] = map[k];
  save();
}

const tr = (key) => (load().translations || {})[key] || "";

// ---------- rendering: level picker + summary + list ----------

export function renderCardsHome() {
  const lvWrap = $("#fc-levels");
  if (!lvWrap) return;
  const st = load().cards || {};
  const now = Date.now();
  lvWrap.innerHTML = "";
  for (const lv of WORDLIST.levels) {
    const sel = selectedLevels.has(lv.id);
    let due = 0;
    for (const row of lv.words) {
      const c = st[keyOf(lv.id, row[1])];
      if (c && c.due <= now) due++;
    }
    const b = document.createElement("button");
    b.className = "chip fc-level" + (sel ? " sel" : "");
    b.innerHTML = `<span>${lv.zh} ${lv.en}</span> <span class="fc-n">${lv.words.length}</span>` + (due ? ` <span class="fc-due">${due}</span>` : "");
    b.onclick = () => {
      if (selectedLevels.has(lv.id)) selectedLevels.delete(lv.id);
      else selectedLevels.add(lv.id);
      renderCardsHome();
    };
    lvWrap.appendChild(b);
  }
  const ids = [...selectedLevels];
  const { due, learned, total } = dueCount(ids);
  $("#fc-summary").textContent = `${t("dueN", { n: due })} · ${t("newN", { n: total - learned })} · ${t("learnedN", { n: learned })} / ${total}`;
  renderList();
}

let listLimit = 200;
function renderList() {
  const el = $("#fc-list");
  if (!el) return;
  const st = load().cards || {};
  const now = Date.now();
  const words = allWords([...selectedLevels]);
  const frag = document.createDocumentFragment();
  const slice = words.slice(0, listLimit);
  for (const w of slice) {
    const c = st[w.key];
    const div = document.createElement("div");
    div.className = "fc-row" + (c ? (c.due <= now ? " due" : " learned") : "");
    div.innerHTML = `<span class="fc-r-word">${w.row[1]}</span><span class="fc-r-py">${w.row[2] || ""}</span><span class="fc-r-en">${tr(w.key) || ""}</span>`;
    const sp = document.createElement("button");
    sp.className = "tool";
    sp.textContent = "🔊";
    sp.title = t("fcSpeakTitle");
    sp.onclick = (e) => { e.stopPropagation(); speak(firstAlt(w.row[1]), { rate: 0.85, voice: pickBestZhVoice(getSettings().ttsVoice) }); };
    div.appendChild(sp);
    frag.appendChild(div);
  }
  el.innerHTML = "";
  el.appendChild(frag);
  let more = $("#fc-more");
  if (words.length > listLimit) {
    if (!more) {
      more = document.createElement("button");
      more.id = "fc-more";
      more.className = "btn small secondary";
      more.textContent = t("listMore");
      more.onclick = () => { listLimit += 300; renderList(); };
      el.appendChild(more);
    }
  } else if (more) more.remove();
}

// ---------- review session ----------

function startSession() {
  const ids = [...selectedLevels];
  const now = Date.now();
  const st = load().cards || {};
  const all = allWords(ids);
  let queue = all.filter((w) => st[w.key]?.due && st[w.key].due <= now);
  if (!queue.length) queue = all.filter((w) => !st[w.key]).slice(0, 20);
  queue = [...queue].sort(() => Math.random() - 0.5).slice(0, 30);
  if (!queue.length) {
    $("#fc-summary").textContent = t("noCards");
    return;
  }
  session = { queue, idx: 0, flipped: false };
  $("#fc-session").style.display = "";
  $("#fc-list").style.display = "none";
  // pre-translate current + next 9
  ensureTranslations(session.queue.slice(0, 10).map((w) => w.key)).catch(() => {});
  renderSessionCard();
}

function renderSessionCard() {
  if (!session || session.idx >= session.queue.length) {
    session = null;
    $("#fc-session").style.display = "none";
    $("#fc-list").style.display = "";
    renderCardsHome();
    return;
  }
  const w = session.queue[session.idx];
  session.flipped = false;
  $("#fc-count").textContent = `${session.idx + 1} / ${session.queue.length}`;
  $("#fc-progress-fill").style.width = `${(session.idx / session.queue.length) * 100}%`;
  $("#fc-word").textContent = w.row[1];
  $("#fc-py").textContent = w.row[2] || "";
  $(".fc-back").style.display = "none";
  $(".fc-front").style.display = "";
  $(".fc-grades").style.display = "none";
  $("#fc-en").textContent = tr(w.key) || "…";
  $("#fc-meta").textContent = [ctxOf(w.row), w.row[3]].filter(Boolean).join(" · ");
}

async function flipCard() {
  if (!session) return;
  const w = session.queue[session.idx];
  if (!session.flipped) {
    session.flipped = true;
    if (!tr(w.key)) {
      $("#fc-en").textContent = t("translating");
      try {
        await ensureTranslations([w.key, ...session.queue.slice(session.idx + 1, session.idx + 10).map((x) => x.key)]);
      } catch {}
      $("#fc-en").textContent = tr(w.key) || "?";
    }
    $(".fc-front").style.display = "none";
    $(".fc-back").style.display = "";
    $(".fc-grades").style.display = "";
    speak(firstAlt(w.row[1]), { rate: 0.85, voice: pickBestZhVoice(getSettings().ttsVoice) });
  }
}

// ---------- practice with Mistral (voice) ----------

async function startPractice() {
  const s = getSettings();
  if (!s.apiKey) { $("#fc-summary").textContent = t("needKey"); return; }
  const ids = [...selectedLevels];
  const now = Date.now();
  const st = load().cards || {};
  const all = allWords(ids);
  let pool = all.filter((w) => st[w.key]?.due && st[w.key].due <= now);
  if (!pool.length) pool = all.filter((w) => !st[w.key]);
  if (!pool.length) pool = all;
  const words = [...pool].sort(() => Math.random() - 0.5).slice(0, 10);
  if (!words.length) return;
  try {
    await ensureTranslations(words.map((w) => w.key));
  } catch (e) { /* translations optional */ }
  practice = { words, idx: 0 };
  $("#fc-practice-panel").style.display = "";
  $("#fc-list").style.display = "none";
  $("#fc-session").style.display = "none";
  renderPracticeWord();
}

function renderPracticeWord() {
  if (!practice || practice.idx >= practice.words.length) {
    practice = null;
    $("#fc-practice-panel").style.display = "none";
    $("#fc-list").style.display = "";
    renderCardsHome();
    return;
  }
  const w = practice.words[practice.idx];
  $("#fcp-count").textContent = `${practice.idx + 1} / ${practice.words.length}`;
  $("#fcp-progress-fill").style.width = `${(practice.idx / practice.words.length) * 100}%`;
  $("#fcp-en").textContent = tr(w.key) || w.row[1];
  $("#fcp-target").textContent = "";
  $("#fcp-feedback").innerHTML = "";
  $("#fcp-input").value = "";
}

async function judgePractice() {
  const s = getSettings();
  const w = practice?.words[practice.idx];
  if (!w || !practice) return;
  const said = $("#fcp-input").value.trim();
  if (!said) return;
  const target = firstAlt(w.row[1]);
  $("#fcp-feedback").innerHTML = `<div class="tl-note">…</div>`;
  try {
    const out = await chatJson({
      apiKey: s.apiKey,
      model: s.model,
      schemaName: "judgement",
      schema: {
        type: "object",
        properties: { ok: { type: "boolean" }, note: { type: "string" } },
        required: ["ok", "note"],
      },
      messages: [
        {
          role: "system",
          content: `You are a friendly Mandarin tutor. Target word: ${target} (pinyin: ${w.row[2] || "?"}, meaning: ${tr(w.key) || "?"}). The learner said/typed: "${said}". Decide if they produced the target word (tolerate homophones, extra words, or English mixed in — the target characters must appear or be clearly intended). Output JSON only: {"ok": true/false, "note": "1-2 short sentences in Traditional Chinese with the target's pinyin in parentheses, friendly; if wrong, show what they said and the correct word"} .`,
        },
        { role: "user", content: "Judge." },
      ],
      maxTokens: 300,
    });
    $("#fcp-target").textContent = `${w.row[1]}  ${w.row[2] || ""}`;
    $("#fcp-feedback").innerHTML = `<div class="tl-note${out?.ok ? "" : " bad"}">${out?.ok ? "✅" : "✏️"} ${out?.note || ""}</div>`;
    speak(target, { rate: 0.8, voice: pickBestZhVoice(s.ttsVoice) });
    if (out?.ok) gradeCard(w.key, "good");
    else gradeCard(w.key, "again");
  } catch (e) {
    $("#fcp-feedback").innerHTML = `<div class="tl-note bad">⚠️ ${e.message}</div>`;
  }
}

async function practiceMic() {
  unlockAudio();
  const s = getSettings();
  const btn = $("#fcp-mic");
  if (recorder) {
    btn.classList.remove("recording");
    const blob = await recorder.stop();
    recorder = null;
    if (!blob) return;
    btn.textContent = "…";
    try {
      const text = await transcribeAudio({ apiKey: s.apiKey, blob });
      if (text) $("#fcp-input").value = ($("#fcp-input").value + " " + text).trim();
    } catch (e) {
      $("#fcp-feedback").innerHTML = `<div class="tl-note bad">⚠️ ${e.message}</div>`;
    }
    btn.textContent = "🎤";
    return;
  }
  try {
    recorder = await new Recorder().start();
    btn.classList.add("recording");
  } catch {
    $("#fcp-feedback").innerHTML = `<div class="tl-note bad">⚠️ ${t("tlMicFail")}</div>`;
  }
}

// ---------- init ----------

export function initCards() {
  if (!$("#fc-levels")) return;
  renderCardsHome();
  $("#fc-start").onclick = startSession;
  $("#fc-practice").onclick = startPractice;
  $("#fc-card").onclick = flipCard;
  $("#fc-speak").onclick = (e) => {
    e.stopPropagation();
    if (session) speak(firstAlt(session.queue[session.idx].row[1]), { rate: 0.85, voice: pickBestZhVoice(getSettings().ttsVoice) });
  };
  $$(".fc-grades [data-grade]").forEach((b) =>
    (b.onclick = () => {
      if (!session) return;
      gradeCard(session.queue[session.idx].key, b.dataset.grade);
      session.idx++;
      // keep translations warm
      ensureTranslations(session.queue.slice(session.idx, session.idx + 10).map((w) => w.key)).catch(() => {});
      renderSessionCard();
    })
  );
  $("#fcp-send").onclick = judgePractice;
  $("#fcp-input").addEventListener("keydown", (e) => { if (e.key === "Enter") judgePractice(); });
  $("#fcp-mic").onclick = practiceMic;
  $("#fcp-next").onclick = () => { if (practice) { practice.idx++; renderPracticeWord(); } };
  $("#fcp-replay").onclick = () => {
    if (practice) speak(firstAlt(practice.words[practice.idx].row[1]), { rate: 0.8, voice: pickBestZhVoice(getSettings().ttsVoice) });
  };
}

export function cardsOnShow() {
  renderCardsHome();
}
