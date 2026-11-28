// hanzi.mjs — Simplified→Traditional safety net.
// The system prompt already forbids Simplified, but LLMs occasionally slip
// (mainland-heavy training data). Every AI reply is passed through OpenCC
// (s2tw config) before display, so the app always shows Traditional.
// Graceful degradation: if the CDN is unreachable, text passes through.

let converter = null;
let tried = false;

export async function ensureConverter() {
  if (converter) return converter;
  if (tried) return null;
  tried = true;
  try {
    const OpenCC = await import("https://esm.sh/opencc-js@1.0.5");
    converter = OpenCC.Converter({ from: "cn", to: "tw" });
    return converter;
  } catch (e) {
    console.warn("[taiwan-talk] opencc-js CDN unavailable; simplified→traditional auto-fix disabled");
    return null;
  }
}

export async function toTraditional(text) {
  if (!text) return text;
  await ensureConverter();
  if (!converter) return text; // pass through if converter unavailable
  try {
    return converter(text);
  } catch {
    return text;
  }
}
