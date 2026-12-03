// flashcards.mjs — 詞卡 flashcards from the TOCFL 八千詞表 (js/wordlist.mjs).
// One list at a time (Novice 1-2 + Level 1-5, or the ⭐ review deck).
// - home/list view: all words of the selected list with pinyin + English
//   (Mistral-generated, cached), 🔊 pronunciation, ⭐ add-to-review, ✏️ edit
//   English, 🗑 delete
// - review session: ◀ ▶ 🔀 + tap-to-flip, ⭐ add-to-review; covers the whole list
// - 🎤 practice with Mistral (bahasa-cards style): per-card coach chat —
//   Listen/0.8×/0.7×, quick prompts (locals usage / examples / quiz), and a
//   thread where you write or speak a sentence and Mistral corrects + adds
//   Taiwan-life context and speakable example sentences (zh-TW OS voice)

import { WORDLIST } from "./wordlist.mjs?v=20";
import { load, save, getSettings } from "./store.mjs?v=20";
import { chatJson, transcribeAudio } from "./mistral.mjs?v=20";
import { speak, Recorder, pickBestZhVoice, unlockAudio } from "./speech.mjs?v=20";
import { t } from "./i18n.mjs?v=20";

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

export const REVIEW_ID = "review";
export const SENT_ID = "sentences";
let selectedLevel = "novice1";
let session = null; // {queue, idx}
let practice = null; // {words, idx, convos: {key: {history, nodes, input}}, busy}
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
  if (selectedLevel === SENT_ID) {
    return sentences().map((s) => ({ key: "s:" + s.id, levelId: SENT_ID, row: [-1, s.zh, s.py, ""], en: s.en && s.note ? `${s.en} · ${s.note}` : s.en }));
  }
  if (selectedLevel === REVIEW_ID) {
    return reviewList()
      .map((k) => ({ key: k, ...(INDEX[k] || {}) }))
      .filter((w) => w.row && !isDeleted(w.key));
  }
  const lv = levelById(selectedLevel);
  if (!lv) return [];
  return lv.words.filter((row) => !isDeleted(keyOf(lv.id, row[1]))).map((row) => ({ key: keyOf(lv.id, row[1]), levelId: lv.id, row }));
}

function speakZh(text, mul = 1) {
  const s = getSettings();
  speak(text, { rate: (s.ttsRate || 0.95) * mul, voice: pickBestZhVoice(s.ttsVoice) });
}

// ---------- translations (Mistral, cached) ----------

async function ensureTranslations(keys) {
  const missing = keys.flatMap((key) => {
    const sentence = key.startsWith("s:") ? sentences().find((s) => "s:" + s.id === key) : null;
    if (tr(key) || sentence?.en) return [];
    const source = sentence?.zh || (INDEX[key] && key.slice(key.indexOf("|") + 1));
    return source ? [{ key, source }] : [];
  });
  if (!missing.length) return;
  const s = getSettings();
  if (!s.connectionCode) return;
  const words = missing.map(({ source }) => source);
  const out = await chatJson({
    connectionCode: s.connectionCode,
    model: s.model,
    schemaName: "translations",
    schema: {
      type: "object",
      properties: { items: { type: "array", items: { type: "object", properties: { k: { type: "string" }, en: { type: "string" } }, required: ["k", "en"], additionalProperties: false } } },
      required: ["items"],
      additionalProperties: false,
    },
    messages: [
      { role: "system", content: "Translate each Traditional Chinese input into natural English for a Taiwan Mandarin learner. Give concise word glosses and full sentence translations. Output JSON only: {\"items\":[{\"k\":<exact input text>,\"en\":<translation>}]}. Copy each input exactly into k." },
      { role: "user", content: JSON.stringify(words) },
    ],
    maxTokens: 1200,
  });
  const tr2 = translations();
  const glosses = new Map();
  for (const item of Array.isArray(out?.items) ? out.items : []) {
    if (typeof item?.k === "string" && typeof item.en === "string" && item.en.trim()) {
      glosses.set(item.k.trim(), item.en.trim());
    }
  }
  for (const { key, source } of missing) {
    const gloss = glosses.get(source.trim());
    if (gloss && !tr2[key]) tr2[key] = gloss;
  }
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
  if (key.startsWith("s:")) { // sentence entry
    st().sentences = (st().sentences || []).filter((s) => "s:" + s.id !== key);
    save();
    return;
  }
  deletedMap()[key] = true;
  removeFromReview(key);
  save();
}

const sentences = () => st().sentences || (st().sentences = []);
const normZh = (z) => String(z || "").replace(/\s+/g, "").replace(/[，。！？、,.!?]/g, "");
function findSentence(zh) { const n = normZh(zh); return sentences().find((s) => normZh(s.zh) === n); }
function toggleSentence(ex, srcKey) {
  const hit = findSentence(ex.zh);
  if (hit) { st().sentences = sentences().filter((s) => s.id !== hit.id); save(); return false; }
  sentences().unshift({ id: "s" + Date.now() + Math.floor(Math.random() * 1000), zh: ex.zh, py: ex.py || "", en: ex.en || "", note: ex.note || "", src: srcKey || "", addedAt: new Date().toISOString() });
  save();
  return true;
}
const enOf = (w) => w.en || tr(w.key) || "";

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
  mkChip(SENT_ID, t("sentDeck"), sentences().length);
  for (const lv of WORDLIST.levels) {
    const count = lv.words.filter((row) => !isDeleted(keyOf(lv.id, row[1]))).length;
    mkChip(lv.id, `${lv.zh} ${lv.en}`, count);
  }

  const words = currentListWords();
  $("#fc-summary").textContent = `${t("wordsN", { n: words.length })} · ${t("reviewN", { n: rv.length })}`;

  $("#fc-session").style.display = "none";
  $("#fc-practice-panel").style.display = "none";
  $("#fc-list").style.display = "";

  renderList();
  const visible = words.filter((w) => !enOf(w)).slice(0, 25).map((w) => w.key);
  if (getSettings().connectionCode && visible.some((k) => !translations()[k])) {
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
    for (const [className, text] of [
      ["fc-r-word", w.row[1]],
      ["fc-r-py", w.row[2] || ""],
      ["fc-r-en", enOf(w) || "…"],
    ]) {
      const span = document.createElement("span");
      span.className = className;
      span.textContent = text;
      div.appendChild(span);
    }
    const mkBtn = (label, title, fn) => {
      const b = document.createElement("button");
      b.className = "tool";
      b.textContent = label;
      b.title = title;
      b.onclick = (e) => { e.stopPropagation(); fn(b, div); };
      div.appendChild(b);
      return b;
    };
    mkBtn("🔊", t("fcSpeakTitle"), () => speakZh(firstAlt(w.row[1]), 0.9));
    if (w.levelId === SENT_ID) {
      mkBtn("⭐", t("delSent"), () => { deleteCard(w.key); renderCardsHome(); });
      mkBtn("✏️", t("editCard"), (b, rowEl) => editRow(rowEl, w));
    } else {
      mkBtn(rv.has(w.key) ? "⭐" : "☆", t("addReview"), () => { rv.has(w.key) ? removeFromReview(w.key) : addToReview(w.key); renderCardsHome(); });
      mkBtn("✏️", t("editCard"), (b, rowEl) => editRow(rowEl, w));
    }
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
        const previousLimit = listLimit;
        listLimit += 300;
        renderList();
        const vis = currentListWords().slice(previousLimit, listLimit).filter((w) => !enOf(w)).slice(0, 25).map((w) => w.key);
        if (getSettings().connectionCode) ensureTranslations(vis).then(() => { if (!session && !practice) renderList(); }).catch(() => {});
      };
      el.appendChild(more);
    }
  } else if (more) more.remove();
}

function editRow(rowEl, w) {
  const key = w.key;
  const enSpan = rowEl.querySelector(".fc-r-en");
  if (!enSpan || rowEl.querySelector("input")) return;
  const cur = w.levelId === SENT_ID ? (sentences().find((s) => "s:" + s.id === key)?.en || tr(key)) : tr(key);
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
    if (saveIt && inp.value.trim()) {
      if (w.levelId === SENT_ID) {
        const s = sentences().find((x) => "s:" + x.id === key);
        if (s) { s.en = inp.value.trim(); save(); }
      } else { translations()[key] = inp.value.trim(); save(); }
    }
    renderList();
  };
  ok.onclick = () => done(true);
  cancel.onclick = () => done(false);
  inp.onkeydown = (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter") done(true);
    if (e.key === "Escape") done(false);
  };
}

// ---------- translate whole list ----------

async function translateWholeList(btn) {
  const s = getSettings();
  if (!s.connectionCode) { $("#fc-summary").textContent = t("needKey"); return; }
  const words = currentListWords();
  const level = selectedLevel;
  const missing = words.filter((w) => !enOf(w)).map((w) => w.key);
  if (!missing.length) { $("#fc-summary").textContent = t("translatedDone"); return; }
  btn.disabled = true;
  const CH = 25;
  let failure = "";
  try {
    for (let i = 0; i < missing.length; i += CH) {
      const chunk = missing.slice(i, i + CH);
      if (level !== selectedLevel || session || practice) return;
      $("#fc-summary").textContent = t("translatingList", { a: i, b: missing.length });
      try {
        await ensureTranslations(chunk);
      } catch (error) {
        failure = error?.message || "";
        break;
      }
      if (level === selectedLevel && !session && !practice) renderList();
    }
    if (level !== selectedLevel || session || practice) return;
    const remaining = currentListWords().filter((w) => !enOf(w)).length;
    $("#fc-summary").textContent = failure || (remaining
      ? t("translationIncomplete", { n: remaining })
      : t("translatedDone"));
  } finally {
    btn.disabled = false;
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
  $("#fc-en").textContent = enOf(w) || "…";
  $("#fc-meta").textContent = [ctxOf(w.row), w.row[3], levelById(w.levelId)?.en].filter(Boolean).join(" · ");
  $(".fc-front").style.display = "";
  $(".fc-back").style.display = "none";
  $(".fc-grades").style.display = "flex";
  $("#fc-prev").disabled = session.idx === 0;
  $("#fc-next").disabled = session.idx === session.queue.length - 1;
  const inRv = reviewList().includes(w.key);
  $("#fc-addreview").textContent = inRv ? "⭐" : "☆";
  $("#fc-addreview").title = t("addReview");
}

async function flipCard() {
  if (!session) return;
  const w = session.queue[session.idx];
  if (!enOf(w)) {
    $("#fc-en").textContent = t("translating");
    try { await ensureTranslations([w.key]); } catch {}
    $("#fc-en").textContent = tr(w.key) || "?";
  }
  $(".fc-front").style.display = "none";
  $(".fc-back").style.display = "";
  speakZh(firstAlt(w.row[1]), 0.9);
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

// ---------- practice with Mistral: per-card coach chat (bahasa-cards style) ----------

const COACH_SCHEMA = {
  type: "object",
  properties: {
    badge: { type: "string" },
    reply: { type: "string" },
    corrected_zh: { type: "string" },
    corrected_py: { type: "string" },
    corrected_en: { type: "string" },
    tw_context: { type: "string" },
    examples: {
      type: "array",
      items: { type: "object", properties: { zh: { type: "string" }, py: { type: "string" }, en: { type: "string" }, note: { type: "string" } }, required: ["zh", "py", "en", "note"] },
    },
    history: { type: "array", items: { type: "object", properties: { role: { type: "string" }, content: { type: "string" } }, required: ["role", "content"] } },
  },
  required: ["badge", "reply", "corrected_zh", "corrected_py", "corrected_en", "tw_context", "examples", "history"],
};

function coachSystem(w) {
  return [
    "You are a warm, snappy Mandarin coach helping Chris practice vocabulary for everyday life in Taiwan (university students, Gen Z).",
    `Flashcard -> word: "${w.row[1]}" (pinyin: ${w.row[2] || "?"}) | English: "${enOf(w) || "?"}" | POS: ${w.row[3] || "?"}.`,
    'Reply in English (Chris reads English), but ALL Chinese in examples/corrections must be Traditional with pinyin in the py field. Phone-friendly: reply 1-3 short sentences, tw_context 1-2 short sentences, examples at most 3 short sentences (or [] on quick follow-ups unless examples requested).',
    "Tailor tips to real Taiwan student life: casual vs polite register, slang (超讚, 母湯, 歹勢, 笑死), night market / bubble tea / LINE culture. Never mainland slang. Output JSON only.",
  ].join("\n");
}

function coachUserPrompt(w, mode, userText) {
  const target = firstAlt(w.row[1]);
  const en = enOf(w) || "?";
  if (mode === "tw") return `Briefly explain how Taiwanese locals/students use "${target}" ("${en}") in daily life (casual vs polite), and give 2 short examples.`;
  if (mode === "examples") return `Give 3 short, natural everyday Mandarin sentences using "${target}" ("${en}") for life in Taiwan.`;
  if (mode === "quiz") return `Quiz Chris on "${target}" ("${en}"): ask him to say the word aloud or use it in a sentence. Put the quiz question in reply only; do NOT reveal the answer in examples.`;
  if (mode === "followup") return userText.trim();
  return `Check Chris's Mandarin about "${target}" ("${en}") and add a short Taiwan note:\n"${userText.trim()}"`;
}

async function startPractice() {
  const s = getSettings();
  if (!s.connectionCode) { $("#fc-summary").textContent = t("needKey"); return; }
  const words = currentListWords();
  practice = { words: [...words].sort(() => Math.random() - 0.5), idx: 0, convos: {}, busy: false }; // whole list
  $("#fc-list").style.display = "none";
  $("#fc-session").style.display = "none";
  $("#fc-practice-panel").style.display = "";
  ensureTranslations(practice.words.slice(0, 12).map((w) => w.key)).catch(() => {});
  renderPracticeCard();
}

function convOf(key) {
  practice.convos[key] = practice.convos[key] || { history: [], nodes: [], input: "" };
  return practice.convos[key];
}

function renderPracticeCard() {
  if (!practice || practice.idx >= practice.words.length) {
    practice = null;
    renderCardsHome();
    return;
  }
  const w = practice.words[practice.idx];
  const key = w.key;
  // stash current thread, restore this card's
  const thread = $("#fcp-thread");
  const prevKey = practice.lastKey;
  if (prevKey && prevKey !== key && practice.convos[prevKey]) {
    practice.convos[prevKey].nodes = [...thread.children];
    practice.convos[prevKey].input = $("#fcp-input").value;
  }
  practice.lastKey = key;
  const conv = convOf(key);
  $("#fcp-count").textContent = `${practice.idx + 1} / ${practice.words.length}`;
  $("#fcp-progress-fill").style.width = `${(practice.idx / practice.words.length) * 100}%`;
  $("#fcp-word").textContent = w.row[1];
  $("#fcp-py").textContent = w.row[2] || "";
  $("#fcp-en").textContent = enOf(w) || t("translating");
  if (w.levelId !== SENT_ID && !tr(key)) ensureTranslations([key]).then(() => { if (practice?.lastKey === key) $("#fcp-en").textContent = tr(key) || w.row[1]; }).catch(() => {});
  thread.replaceChildren(...(conv.nodes || []));
  $("#fcp-input").value = conv.input || "";
  $("#fcp-prev").disabled = practice.idx === 0;
  $("#fcp-next").disabled = practice.idx === practice.words.length - 1;
}

function listenRow(text) {
  const row = document.createElement("span");
  row.className = "pt-listen";
  for (const [label, mul] of [["🔊", 1], ["0.8×", 0.8], ["0.7×", 0.7]]) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn small secondary pt-speed";
    b.textContent = label;
    b.title = label === "🔊" ? t("listenBtn") : label;
    b.onclick = () => speakZh(text, mul);
    row.appendChild(b);
  }
  return row;
}

function threadEl() { return $("#fcp-thread"); }
function scrollThread() { const th = threadEl(); th.scrollTop = th.scrollHeight; }

function appendUserTurn(text) {
  const d = document.createElement("div");
  d.className = "pt-user";
  d.textContent = text;
  threadEl().appendChild(d);
  scrollThread();
}

function appendCoachTurn(r) {
  const card = document.createElement("div");
  card.className = "pt-coach";
  const badge = document.createElement("span");
  badge.className = "pt-badge";
  badge.textContent = r.badge || t("coachBadge");
  card.appendChild(badge);
  if (r.corrected_zh) {
    const box = document.createElement("div");
    box.className = "pt-correction";
    const row = document.createElement("div");
    row.className = "pt-phrase-row";
    const strong = document.createElement("strong");
    strong.textContent = r.corrected_zh;
    row.append(strong, listenRow(r.corrected_zh));
    box.appendChild(row);
    if (r.corrected_py) { const py = document.createElement("div"); py.className = "py"; py.textContent = r.corrected_py; box.appendChild(py); }
    if (r.corrected_en) { const g = document.createElement("p"); g.className = "pt-gloss"; g.textContent = r.corrected_en; box.appendChild(g); }
    card.appendChild(box);
  }
  if (r.reply) { const p = document.createElement("p"); p.className = "pt-reply"; p.textContent = r.reply; card.appendChild(p); }
  if (r.tw_context) {
    const box = document.createElement("div");
    box.className = "pt-ctx";
    const h = document.createElement("strong");
    h.textContent = t("twContext");
    const p = document.createElement("p");
    p.textContent = r.tw_context;
    box.append(h, p);
    card.appendChild(box);
  }
  if (Array.isArray(r.examples) && r.examples.length) {
    const h = document.createElement("strong");
    h.textContent = t("examplesH");
    card.appendChild(h);
    const ul = document.createElement("ul");
    ul.className = "pt-examples";
    for (const ex of r.examples) {
      if (!ex?.zh) continue;
      const li = document.createElement("li");
      const row = document.createElement("div");
      row.className = "pt-phrase-row";
      const strong = document.createElement("strong");
      strong.textContent = ex.zh;
      row.append(strong, listenRow(ex.zh));
      const star = document.createElement("button");
      star.type = "button";
      star.className = "tool pt-star";
      const refreshStar = () => { star.textContent = findSentence(ex.zh) ? "⭐" : "☆"; star.title = t("saveSent"); };
      refreshStar();
      star.onclick = () => { toggleSentence(ex, practice?.words[practice.idx]?.key); refreshStar(); };
      row.appendChild(star);
      li.appendChild(row);
      if (ex.py) { const py = document.createElement("div"); py.className = "py"; py.textContent = ex.py; li.appendChild(py); }
      const en = document.createElement("p");
      en.textContent = ex.note ? `${ex.en} · ${ex.note}` : ex.en;
      li.appendChild(en);
      ul.appendChild(li);
    }
    card.appendChild(ul);
  }
  threadEl().appendChild(card);
  scrollThread();
}

function appendErrorTurn(e) {
  const d = document.createElement("div");
  d.className = "pt-coach pt-error";
  d.textContent = `⚠️ ${e?.message || "Mistral error"}`;
  threadEl().appendChild(d);
  scrollThread();
}

async function coach(mode, userText = "", label = "") {
  if (!practice || practice.busy) return;
  const w = practice.words[practice.idx];
  if (!w) return;
  const key = w.key;
  const conv = convOf(key);
  if (label) appendUserTurn(label);
  else if (userText) appendUserTurn(userText);
  conv.input = $("#fcp-input").value = "";
  const pending = document.createElement("div");
  pending.className = "pt-coach pt-loading";
  pending.textContent = t("asking");
  threadEl().appendChild(pending);
  scrollThread();
  practice.busy = true;
  try {
    const s = getSettings();
    const out = await chatJson({
      connectionCode: s.connectionCode,
      model: s.model,
      schemaName: "coach",
      schema: COACH_SCHEMA,
      messages: [
        { role: "system", content: coachSystem(w) },
        ...conv.history.slice(-6),
        { role: "user", content: coachUserPrompt(w, mode, userText) },
      ],
      maxTokens: 900,
    });
    if (Array.isArray(out?.history)) conv.history = out.history.slice(-8);
    pending.remove();
    appendCoachTurn(out);
  } catch (e) {
    pending.remove();
    appendErrorTurn(e);
  } finally {
    practice.busy = false;
  }
}

function sendPractice() {
  if (!practice || practice.busy) return;
  const text = $("#fcp-input").value.trim();
  if (!text) return;
  const conv = convOf(practice.words[practice.idx].key);
  const mode = conv.history.length ? "followup" : "sentence";
  coach(mode, text, text);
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
      const text = await transcribeAudio({ connectionCode: s.connectionCode, blob });
      if (text) $("#fcp-input").value = ($("#fcp-input").value + " " + text).trim();
    } catch (e) {
      appendErrorTurn(e);
    }
    btn.textContent = "🎤";
    return;
  }
  try {
    recorder = await new Recorder().start();
    btn.classList.add("recording");
  } catch {
    appendErrorTurn(new Error(t("tlMicFail")));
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
    if (session) speakZh(firstAlt(session.queue[session.idx].row[1]), 0.9);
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
    st().cards = {};
    save();
    renderCardsHome();
  };
  // practice (coach) wiring
  $("#fcp-send").onclick = sendPractice;
  $("#fcp-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229) sendPractice();
  });
  $("#fcp-mic").onclick = practiceMic;
  $("#fcp-listen").onclick = () => practice && speakZh(firstAlt(practice.words[practice.idx].row[1]), 1);
  $("#fcp-listen-08").onclick = () => practice && speakZh(firstAlt(practice.words[practice.idx].row[1]), 0.8);
  $("#fcp-listen-07").onclick = () => practice && speakZh(firstAlt(practice.words[practice.idx].row[1]), 0.7);
  $("#fcp-ask-tw").onclick = () => coach("tw", "", t("askTw"));
  $("#fcp-ask-ex").onclick = () => coach("examples", "", t("askExamples"));
  $("#fcp-ask-quiz").onclick = () => coach("quiz", "", t("askQuiz"));
  $("#fcp-reset").onclick = () => {
    if (!practice) return;
    const conv = convOf(practice.words[practice.idx].key);
    conv.history = [];
    conv.nodes = [];
    $("#fcp-thread").replaceChildren();
  };
  const step = (d) => {
    if (!practice) return;
    practice.idx = Math.min(Math.max(practice.idx + d, 0), practice.words.length - 1);
    ensureTranslations(practice.words.slice(practice.idx, practice.idx + 12).map((w) => w.key)).catch(() => {});
    renderPracticeCard();
  };
  $("#fcp-next").onclick = () => step(1);
  $("#fcp-prev").onclick = () => step(-1);
  $("#fcp-shuffle").onclick = () => { if (practice) { shuffleRest(() => practice); renderPracticeCard(); } };
}

export function cardsOnShow() {
  renderCardsHome();
}
