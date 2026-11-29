# 台灣Talk — Taiwan Gen Z Chinese Tutor

Personal AI tutor for **Taiwan-casual Mandarin** (繁體中文). Chat with Gen Z
university-student personas, speak with your voice, get a post-chat review,
and save words to your deck. Built as a **static web app** (same pattern as
bahasa-cards): your Mistral API key lives in your browser's localStorage and
calls go directly from your device to Mistral — no server, nothing to run.

## Features (v1)

- 🗣️ **Roleplay chat** — 3 personas (小安 super-casual undergrad, 阿哲 grad
  student, 小薇 patient language-exchange partner) × 7 Taiwan scenarios
  (手搖店排隊, 夜市, 健身房, LINE-style weekend planning…)
- 🇹🇼 **Taiwan register** — particles (啦欸齁蛤捏), slang palette (笑死, 真的假
  的, 母湯, 歹勢, 484…), receptive-first with natural in-chat glossing
- 🈶 **Traditional characters guaranteed** — prompt-level rule + OpenCC
  s2t auto-fix on every AI reply
- 🔤 **Pinyin under every sentence** (pinyin-pro, tone marks + sandhi)
- 🎤 **Voice in, three mic modes** — 點按 tap / 長按 push-to-talk / 即時 Live
  (hands-free: pause ~1.5 s → transcribe → AI speaks → mic reopens; pause
  length adjustable in Settings). STT via Mistral Voxtral (~$0.0035/min)
  with automatic fallback to the browser engine (Chrome/Edge) if Voxtral fails.
- 🔊 **Voice out** — your device's native zh-TW voices (Mei-Jia on iPhone/Mac,
  HsiaoChen on Windows) — real Taiwan accent, zero cost
- 🌐 **Per-message translate button** + **＋存 save-word** to your vocab deck
- ✦ **Post-chat review (復盤)** — strengths, natural rewrites, slang register
  guide, tone notes for spoken turns, next-practice list, one-tap vocab save
- 🎵 **聲調實驗室 Tone Lab** — the 16 ordered tone pairs (AllSet Learning
  method) drilled on real Taiwan words (手機, 奶茶, 便當, 下雨…):
  - **發音 production**: record ~2.4 s; your live pitch curve (blue) drawn
    over the ideal tone contour (green), per-syllable scoring with
  specific fix-it tips ("第二聲升不夠高"), 3-3 sandhi handled; browser
  autocorrelation pitch detector — zero API cost, works offline
  - **聽力 perception**: hear a word, pick which tone pattern it is
  (confusable distractors); per-pair accuracy tracked on the pair grid
  (weak pairs turn red, strong pairs green)
- ⚙️ **Live commands** — `/help`, `/slang max|min`, `/instruction …`,
  `/persona 小薇`, `/speed 0.8`, `/clear`. English code-switching is welcome —
  the persona recasts it into Chinese naturally, understands toneless pinyin
  ("xiaojie buhaoyisi"), and answers "how do you say X" with 繁體字 + toned
  pinyin + a quick example.
- 📱 **PWA** — installable on iPhone/Android; offline shell via service worker
  (network-first for code, so no stale-module bugs)

## Setup (2 minutes)

1. Get a Mistral API key: **console.mistral.ai → API keys** (the free
   Experiment tier is enough to start).
2. Serve the folder (any static server works):

   ```bash
   cd C:\Projects\taiwan-talk
   npx serve .          # or: python -m http.server 8000
   ```

3. Open **http://localhost:3000** (or the port shown), tap ⚙️, paste your key.
   Done — you can chat immediately in demo mode even without a key.

### Use from your phone (same Wi-Fi)

```bash
npx serve . --listen 0.0.0.0  # note your laptop's LAN IP (ipconfig)
```

Then open `http://<laptop-ip>:3000` on the phone. Tip: install it as a PWA
(Share → Add to Home Screen) — it then behaves like a normal app.

### Free hosting (later, optional)

Same deploy as bahasa-cards: push this folder to a GitHub repo → Settings →
Pages → deploy from branch. Keys stay in each device's own localStorage.

## Files

```
index.html          app shell (views, settings, review modals)
css/style.css       styles
js/personas.mjs     personas, scenarios, slang palette, system prompts
js/app.mjs          wiring: home/chat views, commands, settings, review
js/chat.mjs         conversation flow + bubble rendering + save-word
js/review.mjs       post-chat review (Mistral structured output)
js/mistral.mjs      BYOK API client (chat, JSON chat, Voxtral STT)
js/speech.mjs       zh-TW speech synthesis + mic recorder
js/pinyin.mjs       hanzi→pinyin via CDN (graceful degradation)
js/hanzi.mjs        simplified→traditional safety net (OpenCC via CDN)
js/store.mjs        localStorage state
manifest.webmanifest / sw.js / icons/    PWA
tools/gen-icons.mjs regenerate PWA icons (node tools/gen-icons.mjs)
```

## Cost (personal use)

- Chat: `mistral-small-latest` ≈ $0.15/$0.60 per 1M tokens → a month of
  daily 15-minute chats ≈ **$1–2**.
- Voice: Voxtral transcription ≈ $0.21/hour of speech.
- TTS: free (device voices).

## Roadmap

1. ~~**Tone Lab**~~ ✅ shipped (pitch-curve tone-pair drills + listening quiz)
2. **FSRS vocab deck** — the saved-words list becomes a real spaced-repetition
   deck (ts-fsrs) with Traditional-character recognition mode (pinyin-weaning).
3. **More personas/scenarios** — 夜市攤販, NTU lab tour, 台語 sprinkle mode.

## Privacy

Your API key is stored only in this browser's localStorage (per device) and
sent only to api.mistral.ai. Conversation logs live in localStorage. Nothing
else is transmitted anywhere.

## iOS / iPhone notes

- Add to Home Screen for the PWA experience; HTTPS is required for mic (GitHub Pages provides it)
- **Mic on iOS**: the AudioContext is created+resumed synchronously inside the tap handler (iOS suspends contexts created after an await) — tap the mic button once, allow the permission prompt, then speak
- Voice-in on iPhone uses Voxtral (records m4a); the browser-WebSpeech fallback is Chrome/Edge-only, so keep your API key set on the phone
- TTS uses the native zh-TW voice (Mei-Jia); tap a 🔊 once per session to unlock audio
- Tone Lab shows a live level meter while recording — if it stays empty, audio is not flowing
- Layout is phone-first: stacked persona cards, 44px+ tap targets, 16px inputs (no auto-zoom), safe-area insets
