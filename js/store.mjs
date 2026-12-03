// store.mjs — localStorage persistence for taiwan-talk.
// Keep learning progress and the device connection local.

const KEY = "taiwan-talk:v1";

const DEFAULTS = {
  settings: {
    connectionCode: "",
    model: "mistral-small-latest",
    sttModel: "", // discovered automatically when empty
    ttsVoice: "", // empty = auto-pick best zh-TW voice
    ttsRate: 0.95,
    showPinyin: true,
    autoSpeak: true,
    sttMode: "auto", // "auto" (voxtral → browser fallback) | "voxtral" | "browser"
    micMode: "tap", // "tap" | "hold" | "live"
    voicePauseSec: 1.5, // live mode: silence before sending
    fontSize: "big", // "normal" | "big" | "xl" — hanzi/pinyin size
    theme: "dark",
    customInstructions: "", // default instructions for every new chat
    lang: "zh", // "zh" | "en" — UI language
  },
  savedWords: [],
  conversations: [],
  toneStats: {}, // pairId -> {pTries, pSum, qTries, qCorrect}
  cards: {}, // wordKey -> {ef, ivl, n, due} SM-2-lite SRS state
  translations: {}, // wordKey -> English gloss (Mistral-generated or user-edited, cached)
  review: [], // wordKeys in the ⭐ review deck
  deleted: {}, // wordKey -> true (hidden everywhere)
  sentences: [], // [{id, zh, py, en, note, src, addedAt}] 💬 useful-sentences deck
};

let cache = null;

export function load() {
  if (cache) return cache;
  let data = null;
  try {
    data = JSON.parse(localStorage.getItem(KEY) || "null");
  } catch {
    data = null;
  }
  const settings = { ...(data?.settings || {}) };
  const hasLegacyKey = Object.hasOwn(settings, "apiKey");
  delete settings.apiKey;
  cache = {
    settings: { ...DEFAULTS.settings, ...settings },
    savedWords: Array.isArray(data?.savedWords) ? data.savedWords : [],
    conversations: Array.isArray(data?.conversations) ? data.conversations : [],
    toneStats: data?.toneStats && typeof data.toneStats === "object" ? data.toneStats : {},
    cards: data?.cards && typeof data.cards === "object" ? data.cards : {},
    translations: data?.translations && typeof data.translations === "object" ? data.translations : {},
    review: Array.isArray(data?.review) ? data.review : [],
    deleted: data?.deleted && typeof data.deleted === "object" ? data.deleted : {},
    sentences: Array.isArray(data?.sentences) ? data.sentences : [],
  };
  if (hasLegacyKey) {
    try { save(); } catch { /* Storage is unavailable. Keep the in-memory state usable. */ }
  }
  return cache;
}

export function save() {
  localStorage.setItem(KEY, JSON.stringify(load()));
}

export function getSettings() {
  return load().settings;
}

export function updateSettings(patch) {
  Object.assign(load().settings, patch);
  save();
  return load().settings;
}

// ---- Saved words (future home of the FSRS vocab module) ----

export function addSavedWord(entry) {
  const words = load().savedWords;
  const clean = {
    id: `w${Date.now()}${Math.floor(Math.random() * 1000)}`,
    term: String(entry.term || "").trim(),
    pinyin: String(entry.pinyin || "").trim(),
    meaning: String(entry.meaning || "").trim(),
    context: String(entry.context || "").trim(),
    source: entry.source || "",
    addedAt: new Date().toISOString(),
  };
  if (!clean.term) return null;
  if (words.some((w) => w.term === clean.term)) return null; // no dupes
  words.unshift(clean);
  save();
  return clean;
}

export function removeSavedWord(id) {
  const s = load();
  s.savedWords = s.savedWords.filter((w) => w.id !== id);
  save();
}

export function getSavedWords() {
  return load().savedWords;
}

// ---- Conversations ----

export function saveConversation(conv) {
  const s = load();
  const i = s.conversations.findIndex((c) => c.id === conv.id);
  if (i >= 0) s.conversations[i] = conv;
  else s.conversations.unshift(conv);
  s.conversations = s.conversations.slice(0, 50); // keep last 50
  save();
}

export function getConversations() {
  return load().conversations;
}

export function getConversation(id) {
  return load().conversations.find((c) => c.id === id);
}

export function deleteConversation(id) {
  const s = load();
  s.conversations = s.conversations.filter((c) => c.id !== id);
  save();
}

// ---- Tone Lab stats ----

export function recordProdScore(pairId, score) {
  const t = load().toneStats;
  if (!t[pairId]) t[pairId] = { pTries: 0, pSum: 0, qTries: 0, qCorrect: 0 };
  t[pairId].pTries += 1;
  t[pairId].pSum += Math.max(0, Math.min(100, score));
  save();
}

export function recordQuizResult(pairId, correct) {
  const t = load().toneStats;
  if (!t[pairId]) t[pairId] = { pTries: 0, pSum: 0, qTries: 0, qCorrect: 0 };
  t[pairId].qTries += 1;
  if (correct) t[pairId].qCorrect += 1;
  save();
}

export function getToneStats() {
  return load().toneStats;
}

export function tonePairAccuracy(pairId) {
  const t = load().toneStats[pairId];
  if (!t) return { prod: null, quiz: null, tries: 0 };
  return {
    prod: t.pTries ? Math.round(t.pSum / t.pTries) : null,
    quiz: t.qTries ? Math.round((100 * t.qCorrect) / t.qTries) : null,
    tries: t.pTries + t.qTries,
  };
}
