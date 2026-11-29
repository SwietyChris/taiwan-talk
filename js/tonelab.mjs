import { seriesStats } from "./pitch.mjs?v=12";

// tonelab.mjs — tone-pair drill data + idealized contours + scoring.
// Method based on AllSet Learning / Sinosplice tone-pair research:
// single tones are easy; TONE PAIRS in real words are what breaks. Each of
// the 16 ordered pairs gets a Taiwan-flavored word bank. 3-3 covers sandhi.

export const TONES = [1, 2, 3, 4];

// All 16 ordered pairs with practice difficulty (1 easy – 7 hard,
// from AllSet Learning's difficulty ratings).
export const PAIRS = [
  { id: "1-1", a: 1, b: 1, diff: 2 },
  { id: "4-4", a: 4, b: 4, diff: 2 },
  { id: "4-1", a: 4, b: 1, diff: 2 },
  { id: "1-4", a: 1, b: 4, diff: 3 },
  { id: "2-1", a: 2, b: 1, diff: 3 },
  { id: "1-2", a: 1, b: 2, diff: 3 },
  { id: "3-4", a: 3, b: 4, diff: 3 },
  { id: "3-3", a: 3, b: 3, diff: 3, sandhi: true },
  { id: "1-3", a: 1, b: 3, diff: 4 },
  { id: "2-2", a: 2, b: 2, diff: 4 },
  { id: "2-4", a: 2, b: 4, diff: 4 },
  { id: "4-2", a: 4, b: 2, diff: 4 },
  { id: "3-1", a: 3, b: 1, diff: 4 },
  { id: "3-2", a: 3, b: 2, diff: 5 },
  { id: "2-3", a: 2, b: 3, diff: 5 },
  { id: "4-3", a: 4, b: 3, diff: 6 },
];

// Word bank: hanzi, toned pinyin, tone digits, meaning. Taiwan-flavored.
export const WORDS = {
  "1-1": [
    { hz: "咖啡", py: "kāfēi", en: "coffee" },
    { hz: "開車", py: "kāichē", en: "to drive" },
    { hz: "星期", py: "xīngqī", en: "week" },
    { hz: "醫生", py: "yīshēng", en: "doctor" },
    { hz: "交通", py: "jiāotōng", en: "traffic" },
    { hz: "沙拉", py: "shālā", en: "salad" },
  ],
  "1-2": [
    { hz: "高雄", py: "Gāoxióng", en: "Kaohsiung 🇹🇼" },
    { hz: "開門", py: "kāimén", en: "open the door" },
    { hz: "森林", py: "sēnlín", en: "forest" },
    { hz: "天堂", py: "tiāntáng", en: "heaven" },
    { hz: "中國", py: "Zhōngguó", en: "China" },
  ],
  "1-3": [
    { hz: "開始", py: "kāishǐ", en: "to start" },
    { hz: "工廠", py: "gōngchǎng", en: "factory" },
    { hz: "開水", py: "kāishuǐ", en: "boiled water" },
    { hz: "操場", py: "cāochǎng", en: "sports field" },
    { hz: "休息", py: "xiūxi", en: "to rest (2nd syll. neutral in TW)" },
  ],
  "1-4": [
    { hz: "車站", py: "chēzhàn", en: "train station" },
    { hz: "說話", py: "shuōhuà", en: "to speak" },
    { hz: "生氣", py: "shēngqì", en: "angry（森77！）" },
    { hz: "開會", py: "kāihuì", en: "to attend a meeting" },
    { hz: "公寓", py: "gōngyù", en: "apartment" },
  ],
  "2-1": [
    { hz: "回家", py: "huíjiā", en: "go home" },
    { hz: "明天", py: "míngtiān", en: "tomorrow" },
    { hz: "昨天", py: "zuótiān", en: "yesterday" },
    { hz: "房間", py: "fángjiān", en: "room" },
    { hz: "停車", py: "tíngchē", en: "to park" },
  ],
  "2-2": [
    { hz: "藍牙", py: "lányá", en: "Bluetooth 📱" },
    { hz: "油條", py: "yóutiáo", en: "fried dough stick 🥢" },
    { hz: "涼茶", py: "liángchá", en: "herbal tea" },
    { hz: "人潮", py: "réncháo", en: "crowds" },
    { hz: "茶壺", py: "cháhú", en: "teapot" },
  ],
  "2-3": [
    { hz: "沒有", py: "méiyǒu", en: "to not have" },
    { hz: "牛奶", py: "niúnǎi", en: "milk 🥛" },
    { hz: "提早", py: "tízǎo", en: "earlier" },
    { hz: "停水", py: "tíngshuǐ", en: "water outage" },
  ],
  "2-4": [
    { hz: "迷路", py: "mílù", en: "lost one's way" },
    { hz: "牛肉", py: "niúròu", en: "beef 🍜" },
    { hz: "樓下", py: "lóuxià", en: "downstairs" },
    { hz: "名片", py: "míngpiàn", en: "business card" },
  ],
  "3-1": [
    { hz: "手機", py: "shǒujī", en: "cellphone 📱" },
    { hz: "火車", py: "huǒchē", en: "train" },
    { hz: "女生", py: "nǚshēng", en: "girl" },
    { hz: "海邊", py: "hǎibiān", en: "seaside 🏄" },
    { hz: "起飛", py: "qǐfēi", en: "take off" },
  ],
  "3-2": [
    { hz: "奶茶", py: "nǎichá", en: "milk tea 🧋" },
    { hz: "小孩", py: "xiǎohái", en: "child" },
    { hz: "海洋", py: "hǎiyáng", en: "ocean" },
    { hz: "旅遊", py: "lǚyóu", en: "to travel" },
    { hz: "水壺", py: "shuǐhú", en: "water bottle" },
  ],
  "3-3": [
    { hz: "你好", py: "nǐhǎo", en: "hello（sandhi: ní hǎo!）" },
    { hz: "水果", py: "shuǐguǒ", en: "fruit" },
    { hz: "小姐", py: "xiǎojiě", en: "Miss" },
    { hz: "洗澡", py: "xǐzǎo", en: "to shower" },
    { hz: "老闆", py: "lǎobǎn", en: "boss" },
    { hz: "好久", py: "hǎojiǔ", en: "a long time" },
  ],
  "3-4": [
    { hz: "討厭", py: "tǎoyàn", en: "annoying / to hate" },
    { hz: "選課", py: "xuǎnkè", en: "course registration 🎓" },
    { hz: "網購", py: "wǎnggòu", en: "online shopping 🛒" },
    { hz: "點菜", py: "diǎncài", en: "to order food" },
    { hz: "買菜", py: "mǎicài", en: "grocery shopping" },
  ],
  "4-1": [
    { hz: "蛋糕", py: "dàngāo", en: "cake 🍰" },
    { hz: "上班", py: "shàngbān", en: "go to work" },
    { hz: "唱歌", py: "chànggē", en: "sing 🎤" },
    { hz: "汽車", py: "qìchē", en: "car" },
    { hz: "錄音", py: "lùyīn", en: "record audio" },
  ],
  "4-2": [
    { hz: "醬油", py: "jiàngyóu", en: "soy sauce" },
    { hz: "再來", py: "zàilái", en: "come again / more" },
    { hz: "下樓", py: "xiàlóu", en: "go downstairs" },
    { hz: "蛋黃", py: "dànhuáng", en: "egg yolk" },
    { hz: "唱完", py: "chàngwán", en: "finished singing" },
  ],
  "4-3": [
    { hz: "下雨", py: "xiàyǔ", en: "raining 🌧" },
    { hz: "太晚", py: "tàiwǎn", en: "too late" },
    { hz: "蛋餅", py: "dànbǐng", en: "egg crepe 🌅 Taiwan breakfast!" },
    { hz: "夜晚", py: "yèwǎn", en: "night" },
  ],
  "4-4": [
    { hz: "便當", py: "biàndāng", en: "bento 🍱" },
    { hz: "再見", py: "zàijiàn", en: "goodbye" },
    { hz: "電話", py: "diànhuà", en: "phone" },
    { hz: "睡覺", py: "shuìjiào", en: "sleep 😴" },
    { hz: "上課", py: "shàngkè", en: "go to class" },
    { hz: "下課", py: "xiàkè", en: "class dismissed 🔔" },
  ],
};

export const pairById = (id) => PAIRS.find((p) => p.id === id) || PAIRS[0];

// Idealized pitch contour templates per tone, as [start, mid, end] in
// normalized pitch units (0 = low, 1 = high). Drawn as reference curves.
export const IDEAL = {
  1: [[0.02, 0.84], [0.5, 0.86], [0.98, 0.83]], // high flat
  2: [[0.02, 0.42], [0.5, 0.6], [0.98, 0.88]],   // mid rising to high
  3: [[0.02, 0.42], [0.5, 0.16], [0.98, 0.4]],  // low dip (may end with slight rise)
  4: [[0.02, 0.86], [0.5, 0.55], [0.98, 0.18]], // high fall
};
// In flowing speech a 3rd tone is often just LOW — allowed alternative shape:
export const IDEAL3_LOW = [[0.02, 0.34], [0.5, 0.22], [0.98, 0.26]];

// ---------- scoring ----------
// pts: [{t, st}] for one syllable window (semitones, any reference)
function scoreTone(pts, tone) {
  const s = seriesStats(pts);
  if (!s) return { score: 0, note: "聽不到這個字的聲音" };
  const rise = s.end - s.start;
  const span = s.max - s.min;
  switch (tone) {
    case 1: {
      const flatPenalty = Math.min(60, Math.max(0, Math.abs(rise)) * 18 + Math.max(0, s.std - 1.6) * 22);
      const score = Math.max(0, Math.round(100 - flatPenalty));
      return {
        score,
        note:
          score >= 80 ? "平平的，很穩 👍"
          : rise > 2 ? "第一聲要「高又平」— 你往上飄了，保持住高度"
          : rise < -2 ? "第一聲掉下來了 — 撐住那個高音"
          : "有點抖，試著像唱歌一樣拉住同一個音",
      };
    }
    case 2: {
      const ratio = Math.max(0, rise) / 5; // ideal ≥ ~5 semitones rise
      let score = Math.round(Math.min(100, ratio * 100));
      if (rise < 0) score = Math.max(0, 25 + Math.round(rise * 5));
      return {
        score,
        note:
          score >= 80 ? "上揚的第二聲，漂亮 👍"
          : rise <= 0 ? "第二聲要「往上爬」— 你反而往下掉，很像第三聲或四聲"
          : "第二聲升得不夠高 — 從中間往上衝到底",
      };
    }
    case 3: {
      const dip = Math.min(s.start, s.end) - s.min; // how far below endpoints the floor is
      const lowOverall = s.mean < 0; // relative to utterance ref; caller centers
      const dipScore = Math.min(100, (dip / 2.5) * 100);
      const lowScore = s.std < 2.2 ? 78 : 55;
      const score = Math.max(0, Math.round(Math.max(dipScore, dip >= 1 ? dipScore : lowScore)));
      return {
        score,
        note:
          score >= 80 ? "低低的第三聲，標準 👍"
          : dip < 1 && s.std > 2.5 ? "第三聲要「降到最低」— 你講成第一聲或二聲了"
          : "第三聲的重點是「低」— 放鬆壓低，不用刻意翹起來",
      };
    }
    case 4: {
      const ratio = Math.max(0, -rise) / 5;
      let score = Math.round(Math.min(100, ratio * 100));
      if (rise > 0) score = Math.max(0, 25 - Math.round(rise * 5));
      return {
        score,
        note:
          score >= 80 ? "乾脆的第四聲 👍"
          : rise >= 0 ? "第四聲要「往下砸」— 你升上去了，變成第二聲"
          : "第四聲不夠猛 — 像跳水一樣直接往下",
      };
    }
  }
  return { score: 0, note: "" };
}

// Score a full two-syllable capture against a pair.
// frames: [{t, f0}] cleaned; pair: {a, b, sandhi?}
export function scoreAttempt(split, pair) {
  const refHz = median(split.pts.map((p) => p.f0));
  const s1 = splitSemitones(split.s1, refHz);
  const s2 = splitSemitones(split.s2, refHz);
  // 3-3 sandhi: the FIRST syllable is actually pronounced rising (2nd tone)
  const toneA = pair.sandhi ? 2 : pair.a;
  const toneB = pair.b;
  const r1 = scoreTone(s1, toneA);
  const r2 = scoreTone(s2, toneB);
  const overall = Math.round((r1.score + r2.score) / 2);
  const notes = [r1.note, r2.note].filter(Boolean);
  const tip = pair.sandhi ? "3-3 變調：前字要唸成第二聲（低→高），後字才是真的第三聲。" : "";
  return { overall, s1: r1, s2: r2, notes, tip, refHz, curve: { s1, s2 } };
}

function median(arr) {
  const a = [...arr].sort((x, y) => x - y);
  return a[Math.floor(a.length / 2)] || 200;
}

function splitSemitones(pts, refHz) {
  return pts.map((p) => ({ t: p.t, st: 12 * Math.log2(p.f0 / refHz) }));
}

// Perception quiz: build 4 tone-pattern options for a word.
// Distractors are confusable patterns (reversed pair ± neighbours).
export function quizOptions(pair) {
  const opts = new Set([pair.id]);
  const rev = `${pair.b}-${pair.a}`;
  opts.add(rev);
  const jitter = (t) => ((t + 3) % 4) + 1;
  opts.add(`${jitter(pair.a)}-${pair.b}`);
  opts.add(`${pair.a}-${jitter(pair.b)}`);
  while (opts.size < 4) opts.add(`${1 + Math.floor(Math.random() * 4)}-${1 + Math.floor(Math.random() * 4)}`);
  return [...opts].sort(() => Math.random() - 0.5);
}

export function randomWord(pairId) {
  const list = WORDS[pairId] || WORDS["1-1"];
  return list[Math.floor(Math.random() * list.length)];
}
