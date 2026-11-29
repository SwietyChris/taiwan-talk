// flashcards.mjs — 詞卡 flashcards from the TOCFL 八千詞表 (js/wordlist.mjs).
// One list at a time (Novice 1-2 + Level 1-5, or the ⭐ review deck).
// - home/list view: all words of the selected list with pinyin + English
//   (Mistral-generated, cached), 🔊 pronunciation, ⭐ add-to-review, ✏️ edit
//   English, 🗑 delete
// - review session: ◀ ▶ arrows + tap-to-flip, grade Again/Hard/Good/Easy
//   (SM-2-lite, localStorage); practices every due/new word of the list
// - 🎤 practice with Mistral: see English, say/type the word, Voxtral
//   transcribes, Mistral judges, the word is spoken with the zh-TW OS voice

import { WORDLIST } from "./wordlist.mjs?v=16";
import { load, save, getSettings } from "./store.mjs?v=16";
import { chatJson, transcribeAudio } from "./mistral.mjs?v=16";
import { speak, Recorder, pickBestZhVoice, unlockAudio } from "./speech.mjs?v=16";
import { t } from "./i18n.mjs?v=16";

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const DAY = 86400000;
export const REVIEW_ID = "review";
let selectedLevel = "novice1";
let session = null; // {queue, idx}
let practice = null; // {words, idx}
let recorder = null;
let listLimit = 200;

// ---------- helpers ----------

const levelById = (id) => WORDLIST.levels.find((l) => l.id === id);
const firstAlt = (w) => w.split("/")[0].trim();
const keyOf = (levelId, w) => `${levelId}|${firstAlt(w)}`;
const ctxOf = (row) => (row[0] >= 0 ? WORDLIST.contexts[row[0]] : "");

const INDEX = {}; // key -> {levelId, row}
for (const lv of WORDLIST.levels) {
  for (const row of lv.words) INDEX[keyOf(lv.id, row[1])] = { levelId: lv.id, row };
}

const st = () => load();
const cardsState = () => st().cards || (st().cards = {});
const translations = () => st().translations || (st().translations = {});
const reviewList = () => st().review || (st().review = []);
const deletedMap = () => st().deleted || (st().deleted = {});
const isDeleted = (key) => !!deletedMap()[key];
const tr = (key) => translations()[key] || "";

function currentListWords() {
  if (selectedLevel === REVIEW_ID) {
    return reviewList()
      .map((k) => ({ key: k, ...(INDEX[k] || {}) }))
      .filter((w) => w.row && !isDeleted(w.key));
  }
  const lv = levelById(selectedLevel);
  if (!lv) return [];
  return lv.words.filter((row) => !isDeleted(keyOf(lv.id, row[1]))).map((row) => ({ key: keyOf(lv.id, row[1]), levelId: lv.id, row }));
}

// ---------- translations (Mistral, cached) ----------

async function ensureTranslations(keys) {
  const missing = keys.filter((k) => !translations()[k] && INDEX[k]);
  if (!missing.length) return;
  const s = getSettings();
  if (!s.apiKey) return;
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
      { role: "system", content: "You translate Mandarin vocabulary (Traditional Chinese, Taiwan usage) into concise English (1-6 words). Output JSON only: {\"items\":[{\"k\":<exact input word>,\"en\":<gloss>}]}, same order." },
      { role: "user", content: JSON.stringify(words) },
    ],
    maxTokens: 1200,
  });
  const tr2 = translations();
  (out?.items || []).forEach((it, i) => {
    if (it?.en) tr2[missing[i]] = it.en; // positional — most reliable
    if (it?.k && INDEX[`${INDEX[missing[i]].levelId}|${it.k}`]) tr2[`${INDEX[missing[i]].levelId}|${it.k}`] = it.en;
  });
  save();
}

// ---------- review deck ----------

function addToReview(key) {
  const r = reviewList();
  if (!r.includes(key)) { r.push(key); save(); }
}
function removeFromReview(key) {
  st().review = reviewList().filter((k) => k !== key);
  save();
}
function deleteCard(key) {
  deletedMap()[key] = true;
  removeFromReview(key);
  save();
}

// ---------- home / list view ----------

export function renderCardsHome() {
  const lvWrap = $("#fc-levels");
  if (!lvWrap) return;
  const rv = reviewList().filter((k) => INDEX[k] && !isDeleted(k));
  lvWrap.innerHTML = "";
  const mkChip = (id, label, count) => {
    const b = document.createElement("button");
    b.className = "chip fc-level" + (selectedLevel === id ? " sel" : "");
    b.innerHTML = `<span>${label}</span> <span class="fc-n">${count}</span>`;
    b.onclick = () => { selectedLevel = id; listLimit = 200; renderCardsHome(); };
    lvWrap.appendChild(b);
  };
  mkChip(REVIEW_ID, t("reviewDeck"), rv.length);
  for (const lv of WORDLIST.levels) {
    const count = lv.words.filter((row) => !isDeleted(keyOf(lv.id, row[1]))).length;
    mkChip(lv.id, `${lv.zh} ${lv.en}`, count);
  }

  const words = currentListWords();
  $("#fc-summary").textContent = `${t("wordsN", { n: words.length })} · ${t("reviewN", { n: rv.length })}`;

  // hide session/practice panels
  $("#fc-session").style.display = "none";
  $("#fc-practice-panel").style.display = "none";
  $("#fc-list").style.display = "";

  renderList();
  // auto-translate the visible slice (cached afterwards)
  const visible = words.slice(0, listLimit).map((w) => w.key);
  if (getSettings().apiKey && visible.some((k) => !translations()[k])) {
    ensureTranslations(visible).then(() => { if (!session && !practice) renderList(); }).catch(() => {});
  }
}

function renderList() {
  const el = $("#fc-list");
  if (!el) return;
  const rv = new Set(reviewList());
  const words = currentListWords();
  el.innerHTML = "";
  const frag = document.createDocumentFragment();
  for (const w of words.slice(0, listLimit)) {
    const div = document.createElement("div");
    div.className = "fc-row";
    div.dataset.key = w.key;
    div.innerHTML = `<span class="fc-r-word">${w.row[1]}</span><span class="fc-r-py">${w.row[2] || ""}</span><span class="fc-r-en">${tr(w.key) || "…"}</span>`;
    const mkBtn = (label, title, fn) => {
      const b = document.createElement("button");
      b.className = "tool";
      b.textContent = label;
      b.title = title;
      b.onclick = (e) => { e.stopPropagation(); fn(b, div); };
      div.appendChild(b);
      return b;
    };
    mkBtn("🔊", t("fcSpeakTitle"), () => speak(firstAlt(w.row[1]), { rate: 0.85, voice: pickBestZhVoice(getSettings().ttsVoice) }));
    mkBtn(rv.has(w.key) ? "⭐" : "☆", t("addReview"), (b) => { rv.has(w.key) ? removeFromReview(w.key) : addToReview(w.key); renderCardsHome(); });
    mkBtn("✏️", t("editCard"), (b, rowEl) => editRow(rowEl, w.key));
    mkBtn("🗑", t("delCard"), () => { deleteCard(w.key); renderCardsHome(); });
    frag.appendChild(div);
  }
  el.appendChild(frag);
  let more = $("#fc-more");
  if (words.length > listLimit) {
    if (!more) {
      more = document.createElement("button");
      more.id = "fc-more";
      more.className = "btn small secondary";
      more.textContent = t("listMore");
      more.onclick = () => {
        listLimit += 300;
        renderList();
        const vis = currentListWords().slice(0, listLimit).map((w) => w.key);
        if (getSettings().apiKey) ensureTranslations(vis).then(() => { if (!session && !practice) renderList(); }).catch(() => {});
      };
      el.appendChild(more);
    }
  } else if (more) more.remove();
}

function editRow(rowEl, key) {
  const enSpan = rowEl.querySelector(".fc-r-en");
  if (!enSpan || rowEl.querySelector("input")) return;
  const cur = tr(key);
  enSpan.innerHTML = "";
  const inp = document.createElement("input");
  inp.type = "text";
  inp.className = "fc-edit";
  inp.value = cur;
  const ok = document.createElement("button");
  ok.className = "tool"; ok.textContent = "✓"; ok.title = t("saveEd");
  const cancel = document.createElement("button");
  cancel.className = "tool"; cancel.textContent = "✕"; cancel.title = t("cancelEd");
  enSpan.appendChild(inp); enSpan.appendChild(ok); enSpan.appendChild(cancel);
  inp.focus();
  const done = (saveIt) => {
    if (saveIt && inp.value.trim()) { translations()[key] = inp.value.trim(); save(); }
    renderList();
  };
  ok.onclick = () => done(true);
  cancel.onclick = () => done(false);
  inp.onkeydown = (e) => { if (e.key === "Enter") done(true); if (e.key === "Escape") done(false); };
}

// ---------- translate whole list ----------

async function translateWholeList(btn) {
  const s = getSettings();
  if (!s.apiKey) { $("#fc-summary").textContent = t("needKey"); return; }
  const words = currentListWords();
  const missing = words.map((w) => w.key).filter((k) => !translations()[k]);
  if (!missing.length) { $("#fc-summary").textContent = t("translatedDone"); return; }
  btn.disabled = true;
  const CH = 25;
  try {
    for (let i = 0; i < missing.length; i += CH) {
      const chunk = missing.slice(i, i + CH);
      $("#fc-summary").textContent = t("translatingList", { a: Math.min(i + CH, missing.length), b: missing.length });
      try { await ensureTranslations(chunk); } catch (e) { console.error("translate chunk failed", e); }
      renderList();
    }
    $("#fc-summary").textContent = t("translatedDone");
  } finally {
    btn.disabled = false;
    renderCardsHome();
  }
}

// ---------- review session ----------

function startSession() {
  const words = currentListWords();
  const queue = [...words].sort(() => Math.random() - 0.5); // every word of the list
  if (!queue.length) { $("#fc-summary").textContent = t("noCards"); return; }
  session = { queue, idx: 0 };
  $("#fc-list").style.display = "none";
  $("#fc-practice-panel").style.display = "none";
  $("#fc-session").style.display = "";
  ensureTranslations(session.queue.slice(0, 12).map((w) => w.key)).catch(() => {});
  renderSessionCard();
}

function renderSessionCard() {
  if (!session || session.idx >= session.queue.length) {
    session = null;
    renderCardsHome();
    return;
  }
  const w = session.queue[session.idx];
  $("#fc-count").textContent = `${session.idx + 1} / ${session.queue.length}`;
  $("#fc-progress-fill").style.width = `${(session.idx / session.queue.length) * 100}%`;
  $("#fc-word").textContent = w.row[1];
  $("#fc-py").textContent = w.row[2] || "";
  $("#fc-en").textContent = tr(w.key) || "…";
  $("#fc-meta").textContent = [ctxOf(w.row), w.row[3], levelById(w.levelId)?.en].filter(Boolean).join(" · ");
  $(".fc-front").style.display = "";
  $(".fc-back").style.display = "none";
  $(".fc-grades").style.display = "none";
  $("#fc-prev").disabled = session.idx === 0;
  $("#fc-next").disabled = session.idx === session.queue.length - 1;
  const inRv = reviewList().includes(w.key);
  $("#fc-addreview").textContent = inRv ? "⭐" : "☆";
  $("#fc-addreview").title = t("addReview");
}

async function flipCard() {
  if (!session) return;
  const w = session.queue[session.idx];
  if (!tr(w.key)) {
    $("#fc-en").textContent = t("translating");
    try { await ensureTranslations([w.key]); } catch {}
    $("#fc-en").textContent = tr(w.key) || "?";
  }
  $(".fc-front").style.display = "none";
  $(".fc-back").style.display = "";
  $(".fc-grades").style.display = "flex";
  speak(firstAlt(w.row[1]), { rate: 0.85, voice: pickBestZhVoice(getSettings().ttsVoice) });
}

function shuffleRest(get) {
  const s = get();
  if (!s) return;
  const rest = s.queue ? s.queue : s.words;
  const tail = rest.splice(s.idx + 1, rest.length - s.idx - 1); // keep current card
  for (let i = tail.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [tail[i], tail[j]] = [tail[j], tail[i]];
  }
  rest.splice(s.idx + 1, 0, ...tail);
}

function moveSession(d) {
  if (!session) return;
  const n = session.idx + d;
  if (n < 0 || n >= session.queue.length) return;
  session.idx = n;
  ensureTranslations(session.queue.slice(n, n + 12).map((w) => w.key)).catch(() => {});
  renderSessionCard();
}

// ---------- practice with Mistral ----------

async function startPractice() {
  const s = getSettings();
  if (!s.apiKey) { $("#fc-summary").textContent = t("needKey"); return; }
  const words = currentListWords();
  practice = { words: [...words].sort(() => Math.random() - 0.5), idx: 0 }; // whole list
  $("#fc-list").style.display = "none";
  $("#fc-session").style.display = "none";
  $("#fc-practice-panel").style.display = "";
  ensureTranslations(practice.words.slice(0, 12).map((w) => w.key)).catch(() => {});
  renderPracticeWord();
}

function renderPracticeWord() {
  if (!practice || practice.idx >= practice.words.length) {
    practice = null;
    renderCardsHome();
    return;
  }
  const w = practice.words[practice.idx];
  $("#fcp-count").textContent = `${practice.idx + 1} / ${practice.words.length}`;
  $("#fcp-progress-fill").style.width = `${(practice.idx / practice.words.length) * 100}%`;
  $("#fcp-en").textContent = tr(w.key) || t("translating");
  if (!tr(w.key)) ensureTranslations([w.key]).then(() => { if (practice) $("#fcp-en").textContent = tr(w.key) || w.row[1]; }).catch(() => {});
  $("#fcp-target").textContent = "";
  $("#fcp-feedback").innerHTML = "";
  $("#fcp-input").value = "";
  $("#fcp-prev").disabled = practice.idx === 0;
  $("#fcp-next").disabled = practice.idx === practice.words.length - 1;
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
      schema: { type: "object", properties: { ok: { type: "boolean" }, note: { type: "string" } }, required: ["ok", "note"] },
      messages: [
        { role: "system", content: `You are a friendly Mandarin tutor. Target word: ${target} (pinyin: ${w.row[2] || "?"}, meaning: ${tr(w.key) || "?"}). The learner said/typed: "${said}". Decide if they produced the target word (tolerate homophones/extra words/English mixed in — the target must be clearly there). Output JSON only: {"ok": true/false, "note": "1-2 short friendly sentences in Traditional Chinese, target word with pinyin in parentheses; if wrong, show the correct word"}.` },
        { role: "user", content: "Judge." },
      ],
      maxTokens: 300,
    });
    $("#fcp-target").textContent = `${w.row[1]}  ${w.row[2] || ""}`;
    $("#fcp-feedback").innerHTML = `<div class="tl-note${out?.ok ? "" : " bad"}">${out?.ok ? "✅" : "✏️"} ${out?.note || ""}</div>`;
    speak(target, { rate: 0.8, voice: pickBestZhVoice(s.ttsVoice) });
    if (!out?.ok) addToReview(w.key); // mistakes go to the ⭐ review deck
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
  $("#fc-home").onclick = () => { session = null; practice = null; recorder?.abort?.(); recorder = null; renderCardsHome(); };
  $("#fc-start").onclick = startSession;
  $("#fc-practice").onclick = startPractice;
  $("#fc-translate").onclick = (e) => translateWholeList(e.currentTarget);
  $("#fc-card").onclick = flipCard;
  $("#fc-speak").onclick = (e) => {
    e.stopPropagation();
    if (session) speak(firstAlt(session.queue[session.idx].row[1]), { rate: 0.85, voice: pickBestZhVoice(getSettings().ttsVoice) });
  };
  $("#fc-shuffle").onclick = () => { if (session) { shuffleRest(() => session); renderSessionCard(); } };
  $("#fc-prev").onclick = () => moveSession(-1);
  $("#fc-next").onclick = () => moveSession(1);
  $("#fc-addreview").onclick = () => {
    if (!session) return;
    const k = session.queue[session.idx].key;
    reviewList().includes(k) ? removeFromReview(k) : addToReview(k);
    renderSessionCard();
  };
  $("#fc-reset").onclick = () => {
    if (!confirm(t("resetConfirm"))) return;
    st().cards = {}; // clear learned/SRS state; translations, review deck, deletions kept
    save();
    renderCardsHome();
  };
  $("#fcp-send").onclick = judgePractice;
  $("#fcp-input").addEventListener("keydown", (e) => { if (e.key === "Enter") judgePractice(); });
  $("#fcp-mic").onclick = practiceMic;
  $("#fcp-next").onclick = () => { if (practice) { practice.idx++; ensureTranslations(practice.words.slice(practice.idx, practice.idx + 12).map((w) => w.key)).catch(() => {}); renderPracticeWord(); } };
  $("#fcp-shuffle").onclick = () => { if (practice) { shuffleRest(() => practice); renderPracticeWord(); } };
  $("#fcp-prev").onclick = () => { if (practice && practice.idx > 0) { practice.idx--; renderPracticeWord(); } };
  $("#fcp-replay").onclick = () => {
    if (practice) speak(firstAlt(practice.words[practice.idx].row[1]), { rate: 0.8, voice: pickBestZhVoice(getSettings().ttsVoice) });
  };
}

export function cardsOnShow() {
  renderCardsHome();
}
