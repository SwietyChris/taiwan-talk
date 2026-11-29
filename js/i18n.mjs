// i18n.mjs — UI language (zh / en). Strings live here; index.html marks static
// elements with data-i18n / data-i18n-html / data-i18n-ph / data-i18n-title,
// and dynamic JS strings go through t(key, vars).
// A ?lang=zh|en URL param overrides the stored setting (testing/sharing links).

import { getSettings, updateSettings } from "./store.mjs";

const STRINGS = {
  zh: {
    tagline: "跟台灣大學生聊天・學道地口語",
    tabChat: "💬 聊天",
    tabTone: "🎵 聲調實驗室",
    settingsTitle: "設定 Settings",
    backTitle: "回首頁 Home",
    demoBanner: "🎮 <b>Demo 模式</b> — 先到 ⚙️ 設定貼上你的 Mistral API key（console.mistral.ai），就會變成真正的 AI 語伴！",
    pickPersona: "1 · 選你的聊天對象",
    pickScenario: "2 · 選情境",
    startChat: "開始聊天 →",
    savedWords: "單字卡 (未來 FSRS 複習)",
    history: "聊天紀錄",
    footer: "你的 API key 只存在這台裝置的瀏覽器（localStorage），直接跟 Mistral 通話。聲音用裝置內建的台灣腔語音。Made for Chris 🇹🇼 · <b id=\"ver\">v9</b>",
    endChat: "結束 & 復盤",
    endChatBusy: "復盤中…",
    micTap: "點按",
    micHold: "長按",
    micLive: "即時",
    micTapTitle: "點一下開始，再點結束送出",
    micHoldTitle: "按住說話，放開送出",
    micLiveTitle: "免持續講：停頓一下就自動送出，AI 說完你再接著講",
    chatInputPh: "用中文聊聊…（打 /help 看指令）",
    micHint: "中英夾雜也 OK！語音辨識：Voxtral（失敗自動改瀏覽器）",
    liveListening: "🟢 聽你說話…（停頓就送出）",
    liveSpeaking: "🟡 你在說話…",
    liveProcessing: "🔵 想一下…",
    liveAi: "🔊 換我說～（說完你繼續）",
    spokenTag: "🎤 語音",
    speakThis: "唸這句",
    translate: "翻譯成英文",
    saveWord: "把選取的字存進單字卡",
    settingsH: "⚙️ 設定",
    fLang: "介面語言 <em>(UI language)</em>",
    fKey: "Mistral API key <em>(console.mistral.ai → API keys)</em>",
    fKeyPh: "貼上你的 key…（只存在本機瀏覽器）",
    fModel: "AI 模型 <em>(small = 便宜又快)</em>",
    fVoice: "台灣腔語音 <em>(裝置內建 zh-TW 語音)</em>",
    voiceNone: "（這個裝置沒有中文語音 — 用 Chrome/Edge 或手機試試）",
    voiceAuto: "自動挑最台灣的聲音（auto）",
    fRate: "語速",
    fInstr: "預設特別指示 <em>(每個新對話都適用；/instruction 可暫時覆蓋)</em>",
    fInstrPh: "例如：只用 HSK3 單字 ／ 每句附英文 ／ 多聊美食 ／ 語氣詞多一點…",
    fStt: "語音辨識 <em>(speech-to-text 引擎)</em>",
    sttAuto: "自動：Voxtral → 失敗改瀏覽器",
    sttVoxtral: "只用 Voxtral（品質較好）",
    sttBrowser: "只用瀏覽器（Chrome/Edge、免 key）",
    fPause: "即時模式：停頓幾秒自動送出",
    fFont: "字的大小 <em>(字與拼音)</em>",
    fontNormal: "正常",
    fontBig: "大",
    fontXl: "超大",
    fPinyin: "顯示拼音 <em>(每句話下面，含你語音轉文字的句子)</em>",
    fAutoSpeak: "自動唸出 AI 回覆 <em>(auto-speak)</em>",
    fSave: "存設定 ✓",
    reviewH: "✦ 復盤 Review",
    rvStrengths: "👍 做得好的地方",
    rvCorr: "✏️ 更自然的說法",
    rvSlang: "🇹🇼 用語 & 場合",
    rvTone: "🎵 聲調筆記",
    rvVocab: "📚 值得學的字",
    rvNext: "🎯 下次練習",
    saveVocab: "把這些字加進單字卡 →",
    savedN: "✓ 加了 {n} 個字",
    savedAll: "都已經在單字卡裡了 😄",
    wordsEmpty: "在聊天中選字 →「＋存」就會出現在這裡（future FSRS deck!）",
    historyEmpty: "還沒有聊天紀錄",
    msgsWord: "則",
    hasReview: "・ 有復盤 ✦",
    tlTitle: "聲調實驗室 <span class=\"en\">tone pair drills</span>",
    tlProd: "發音",
    tlQuiz: "聽力",
    tlProdTitle: "錄音分析你的聲調曲線",
    tlQuizTitle: "聽音測驗：是哪個聲調組合？",
    tlSub: "單個聲調簡單，兩個連在一起才是重點 — 用真的台灣詞練 16 種組合。",
    tlPick: "按一個聲調組合開始 →",
    tlHear: "🔊 聽標準音",
    tlRecord: "🎤 錄音",
    tlRecording: "🎤 錄音中…說那個詞",
    tlNext: "換一個 →",
    tlQuizQ: "聽！這是哪個聲調組合？",
    tlPlay: "🔊 播放",
    tlQuizHint: "聽清楚再選！可以重複播放 🔊",
    diff: "難 {n}",
    sandhiTitle: "3-3 變調（前字唸二聲）",
    diffTitle: "難度 {n}/7",
    prodLabel: "說 {n}",
    quizLabel: "聽 {n}",
    tlScoreNote: "（第一聲字 {a}・第二聲字 {b}）",
    tlNoPair: "先選一個聲調組合（例如 4-3）",
    tlMicFail: "麥克風權限失敗 — 檢查瀏覽器權限（iPhone：設定 → Safari → 麥克風）",
    tlNoSound: "沒有偵測到聲音 — 靠近麥克風，大聲一點，把兩個字連著說",
    tlNoSoundDetail: "沒有偵測到聲音（訊框 {frames} ・ 最大音量 {rms} ・ AudioContext {ctx}）— 靠近麥克風大聲說，把兩個字連著說",
    tlRecorded: "✓ 已記錄 — 綠線＝標準聲調曲線，藍線＝你的聲音。越接近越好！",
    tlChartHint: "選一個聲調組合，曲線會畫在這裡",
    tlS1: "第一個字",
    tlS2: "第二個字",
    tlIdeal: "— 標準",
    tlYou: "— 你",
    quizRight: "答對了！{hz}（{py}）= {en}",
    quizWrong: "是 {id} 喔 — {hz}（{py}）= {en}。再聽一次 🔊",
  },
  en: {
    tagline: "Chat with Taiwanese students — learn casual, real-life Mandarin",
    tabChat: "💬 Chat",
    tabTone: "🎵 Tone Lab",
    settingsTitle: "Settings",
    backTitle: "Back home",
    demoBanner: "🎮 <b>Demo mode</b> — open ⚙️ Settings and paste your Mistral API key (console.mistral.ai) to get a real AI partner!",
    pickPersona: "1 · Pick your chat partner",
    pickScenario: "2 · Pick a scenario",
    startChat: "Start chatting →",
    savedWords: "Word cards (future FSRS deck)",
    history: "Chat history",
    footer: "Your API key stays in this browser's localStorage on this device — calls go straight to Mistral. Audio uses the device's built-in Taiwanese voice. Made for Chris 🇹🇼 · <b id=\"ver\">v9</b>",
    endChat: "End & Review",
    endChatBusy: "Reviewing…",
    micTap: "Tap",
    micHold: "Hold",
    micLive: "Live",
    micTapTitle: "Tap to start, tap again to send",
    micHoldTitle: "Press & hold to talk, release to send",
    micLiveTitle: "Hands-free: pause and it auto-sends; you talk again after the AI finishes",
    chatInputPh: "Chat in Chinese… (type /help for commands)",
    micHint: "Mixing English is fine! STT: Voxtral (falls back to the browser)",
    liveListening: "🟢 Listening… (pause to send)",
    liveSpeaking: "🟡 You're talking…",
    liveProcessing: "🔵 Thinking…",
    liveAi: "🔊 My turn — (continue after I finish)",
    spokenTag: "🎤 voice",
    speakThis: "Read this aloud",
    translate: "Translate to English",
    saveWord: "Save the selected text to word cards",
    settingsH: "⚙️ Settings",
    fLang: "UI language <em>(介面語言)</em>",
    fKey: "Mistral API key <em>(console.mistral.ai → API keys)</em>",
    fKeyPh: "Paste your key… (stored only in this browser)",
    fModel: "AI model <em>(small = cheap & fast)</em>",
    fVoice: "Taiwanese voice <em>(built-in zh-TW voices)</em>",
    voiceNone: "(no Chinese voice on this device — try Chrome/Edge or a phone)",
    voiceAuto: "Auto-pick the most Taiwanese voice",
    fRate: "Speaking rate",
    fInstr: "Default instructions <em>(apply to every new chat; /instruction overrides per chat)</em>",
    fInstrPh: "e.g. HSK3 words only / add English per line / talk about food / more particles…",
    fStt: "Speech-to-text <em>(STT engine)</em>",
    sttAuto: "Auto: Voxtral → browser on failure",
    sttVoxtral: "Voxtral only (better quality)",
    sttBrowser: "Browser only (Chrome/Edge, no key needed)",
    fPause: "Live mode: auto-send after this much silence",
    fFont: "Text size <em>(hanzi & pinyin)</em>",
    fontNormal: "normal",
    fontBig: "big",
    fontXl: "XL",
    fPinyin: "Show pinyin <em>(under every sentence, incl. your transcribed speech)</em>",
    fAutoSpeak: "Auto-speak AI replies <em>(auto-speak)</em>",
    fSave: "Save ✓",
    reviewH: "✦ Post-chat Review",
    rvStrengths: "👍 What went well",
    rvCorr: "✏️ More natural ways to say it",
    rvSlang: "🇹🇼 Slang & register",
    rvTone: "🎵 Tone notes",
    rvVocab: "📚 Words worth learning",
    rvNext: "🎯 Practice next time",
    saveVocab: "Add these to word cards →",
    savedN: "✓ Added {n} words",
    savedAll: "Already in your word cards 😄",
    wordsEmpty: "Select text in chat → ＋存 saves it here (future FSRS deck!)",
    historyEmpty: "No conversations yet",
    msgsWord: "msgs",
    hasReview: "・ reviewed ✦",
    tlTitle: "Tone Lab <span class=\"en\">聲調實驗室</span>",
    tlProd: "Speak",
    tlQuiz: "Listen",
    tlProdTitle: "Records & analyzes your tone curve",
    tlQuizTitle: "Listening quiz: which tone pair?",
    tlSub: "Single tones are easy — pairs are the real test. Drill all 16 combos with real Taiwanese words.",
    tlPick: "Tap a tone pair to start →",
    tlHear: "🔊 Hear it",
    tlRecord: "🎤 Record",
    tlRecording: "🎤 Recording… say the word",
    tlNext: "Next →",
    tlQuizQ: "Listen — which tone pair is this?",
    tlPlay: "🔊 Play",
    tlQuizHint: "Listen carefully — you can replay 🔊",
    diff: "diff {n}",
    sandhiTitle: "3rd-tone sandhi (first syllable → 2nd tone)",
    diffTitle: "difficulty {n}/7",
    prodLabel: "spoken {n}",
    quizLabel: "heard {n}",
    tlScoreNote: "(1st syllable {a} · 2nd syllable {b})",
    tlNoPair: "Pick a tone pair first (e.g. 4-3)",
    tlMicFail: "Mic permission failed — check browser permissions (iPhone: Settings → Safari → Microphone)",
    tlNoSound: "No sound detected — get closer to the mic, speak louder, say both syllables together",
    tlNoSoundDetail: "No sound detected (frames {frames} · max level {rms} · AudioContext {ctx}) — get closer to the mic, speak louder, say both syllables together",
    tlRecorded: "✓ Recorded — green = ideal tone curve, blue = your voice. Closer = better!",
    tlChartHint: "Pick a tone pair — the curve will be drawn here",
    tlS1: "1st syllable",
    tlS2: "2nd syllable",
    tlIdeal: "— ideal",
    tlYou: "— you",
    quizRight: "Correct! {hz} ({py}) = {en}",
    quizWrong: "It was {id} — {hz} ({py}) = {en}. Listen again 🔊",
  },
};

export function currentLang() {
  return getSettings().lang === "en" ? "en" : "zh";
}

// ?lang=zh|en in the URL wins over the stored setting (test/share links).
export function lang() {
  const q = new URLSearchParams(location.search).get("lang");
  return q === "en" || q === "zh" ? q : currentLang();
}

export function t(key, vars) {
  const L = lang();
  let s = STRINGS[L]?.[key] ?? STRINGS.zh[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      s = s.split("{" + k + "}").join(String(v));
    }
  }
  return s;
}

export function setLang(l) {
  updateSettings({ lang: l === "en" ? "en" : "zh" });
  applyI18n();
}

export function applyI18n() {
  document.documentElement.lang = lang() === "en" ? "en" : "zh-Hant";
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-html]").forEach((el) => {
    el.innerHTML = t(el.dataset.i18nHtml);
  });
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => {
    el.placeholder = t(el.dataset.i18nPh);
  });
  document.querySelectorAll("[data-i18n-title]").forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
  });
}
