// pinyin.mjs — hanzi → pinyin (with tone marks) via pinyin-pro loaded from CDN.
// Degrades gracefully: if the CDN is unreachable (offline), pinyin lines are
// simply not shown and the app keeps working.

let pinyinFn = null;
let tried = false;

// Version cascade: pinned current → latest → known-good older build.
const CDN_URLS = [
  "https://esm.sh/pinyin-pro@3.29.5",
  "https://esm.sh/pinyin-pro",
  "https://esm.sh/pinyin-pro@3.21.0",
];

export async function ensurePinyin() {
  if (pinyinFn) return pinyinFn;
  if (tried) return null;
  tried = true;
  for (const url of CDN_URLS) {
    try {
      const mod = await import(url);
      if (mod?.pinyin) {
        pinyinFn = mod.pinyin;
        return pinyinFn;
      }
    } catch {
      // try next URL
    }
  }
  console.warn("[taiwan-talk] pinyin-pro CDN unavailable; pinyin display disabled");
  return null;
}

export function toPinyin(text) {
  if (!pinyinFn) return "";
  try {
    return pinyinFn(text, {
      toneType: "symbol",
      type: "string",
      nonZh: "consecutive", // keep latin/numbers together (slang like 484, XD)
      toneSandhi: true, // display 不(bù)→(bú), 3-3 sandhi as actually spoken
    });
  } catch {
    return "";
  }
}
