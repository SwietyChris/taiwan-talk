// tools/patch-v11.mjs — cache-bust all relative module imports (?v=11),
// keep the stable sw.js registration alive at boot, defensive cards state,
// version bump v11.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
const ROOT = "C:/Projects/taiwan-talk";
let bad = 0;

// 1) add ?v=11 to every relative .mjs import in js/*.mjs
for (const f of readdirSync(`${ROOT}/js`).filter((f) => f.endsWith(".mjs"))) {
  const p = `${ROOT}/js/${f}`;
  let s = readFileSync(p, "utf8").replace(/\r\n/g, "\n");
  const before = s;
  s = s.replace(/(from\s+["']\.\/[\w.-]+)\.mjs(["'])/g, "$1.mjs?v=11$2");
  if (s !== before) {
    writeFileSync(p, s);
    console.log(`ok js/${f} imports versioned`);
  }
}

// dynamic imports? check for import( "./...") patterns too
for (const f of readdirSync(`${ROOT}/js`).filter((f) => f.endsWith(".mjs"))) {
  const p = `${ROOT}/js/${f}`;
  let s = readFileSync(p, "utf8").replace(/\r\n/g, "\n");
  const before = s;
  s = s.replace(/(import\(\s*["']\.\/[\w.-]+)\.mjs(["']\s*\))/g, "$1.mjs?v=11$2");
  if (s !== before) { writeFileSync(p, s); console.log(`ok js/${f} dynamic imports versioned`); }
}

function rep(f, anchor, repl, all = false) {
  let s = readFileSync(`${ROOT}/${f}`, "utf8").replace(/\r\n/g, "\n");
  const n = s.split(anchor).length - 1;
  if (n === 0 || (!all && n !== 1)) { console.error(`FAIL x${n} ${f} :: ${anchor.slice(0, 60)}`); bad++; return; }
  s = s.split(anchor).join(repl);
  writeFileSync(`${ROOT}/${f}`, s);
  console.log(`ok ${f} x${n}`);
}

// 2) app.mjs: SW hygiene — only unregister non-stable (query-versioned) registrations
rep("js/app.mjs",
  `    navigator.serviceWorker.getRegistrations().then((rs) => {
      for (const r of rs) r.unregister().catch(() => {});
    }).catch(() => {});`,
  `    navigator.serviceWorker.getRegistrations().then((rs) => {
      // keep the stable "sw.js" registration (its network-first fetch handler
      // is what prevents stale-module mixes); drop only old query-versioned ones
      for (const r of rs) {
        const url = r.active?.scriptURL || r.installing?.scriptURL || "";
        if (!url.endsWith("/sw.js")) r.unregister().catch(() => {});
      }
    }).catch(() => {});`);

// 3) flashcards.mjs: defensive access to cards/translations state
rep("js/flashcards.mjs", "  const st = load();\n  const c = st.cards[key] || { ef: 2.5, ivl: 0, n: 0, due: 0 };",
  "  const st = load();\n  st.cards = st.cards || {};\n  const c = st.cards[key] || { ef: 2.5, ivl: 0, n: 0, due: 0 };");
rep("js/flashcards.mjs", "  const st = load().cards;\n  let due = 0, learned = 0;",
  "  const st = load().cards || {};\n  let due = 0, learned = 0;");
rep("js/flashcards.mjs", "  const st = load().cards;\n  const now = Date.now();\n  lvWrap.innerHTML = \"\";",
  "  const st = load().cards || {};\n  const now = Date.now();\n  lvWrap.innerHTML = \"\";");
rep("js/flashcards.mjs", "  const st = load().cards;\n  const now = Date.now();\n  const words = allWords([...selectedLevels]);",
  "  const st = load().cards || {};\n  const now = Date.now();\n  const words = allWords([...selectedLevels]);");
rep("js/flashcards.mjs", "async function ensureTranslations(keys) {\n  const st = load();",
  "async function ensureTranslations(keys) {\n  const st = load();\n  st.translations = st.translations || {};");
rep("js/flashcards.mjs", "const tr = (key) => load().translations[key] || \"\";",
  "const tr = (key) => (load().translations || {})[key] || \"\";");
rep("js/flashcards.mjs", "  const now = Date.now();\n  const st = load().cards;\n  const all = allWords(ids);",
  "  const now = Date.now();\n  const st = load().cards || {};\n  const all = allWords(ids);");

// 4) version bump v11
rep("index.html", "css/style.css?v=10", "css/style.css?v=11");
rep("index.html", "js/app.mjs?v=10", "js/app.mjs?v=11");
rep("index.html", '<b id="ver">v10</b>', '<b id="ver">v11</b>');
rep("js/app.mjs", 'const APP_VERSION = "v10";', 'const APP_VERSION = "v11";');
rep("sw.js", 'const CACHE = "taiwan-talk-v10";', 'const CACHE = "taiwan-talk-v11";');
rep("js/i18n.mjs", '<b id=\\"ver\\">v10</b>', '<b id=\\"ver\\">v11</b>', true);

console.log(bad ? `${bad} FAILURES` : "ALL OK");
process.exit(bad ? 1 : 0);
