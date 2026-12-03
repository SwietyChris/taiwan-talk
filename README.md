# 台灣Talk — Taiwan Gen Z Chinese Tutor

Personal AI tutor for **Taiwan-casual Mandarin** (繁體中文). Chat with Gen Z
university-student personas, speak with your voice, get a post-chat review,
and save words to your deck. The **static web app** runs on GitHub Pages, and
its optional AI features use a separate, administrator-managed Mistral service.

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

## Run locally

```bash
python3 -m http.server 3000
```

Open **http://localhost:3000**. Demo chat, Tone Lab, and flashcards are available
before connecting the AI service.

### Use from your phone (same Wi-Fi)

```bash
npx serve . --listen 0.0.0.0  # note your laptop's LAN IP (ipconfig)
```

Then open `http://<laptop-ip>:3000` on the phone. Tip: install it as a PWA
(Share → Add to Home Screen) — it then behaves like a normal app.

## Administrator setup for AI

The browser follows the same connection-code workflow as Bahasa Cards, with a
Taiwan Talk code that authorizes only its own AI requests.

1. Sign in at the owner-only [Taiwan Talk AI admin page](https://taiwan-talk-ai.sprightlyzinnia8.chatgpt.site/admin)
   with the ChatGPT account that owns the Site. Enter a dedicated Mistral API
   key and select **Save key**.
2. The admin page encrypts the key in server storage and shows the Taiwan Talk
   connection code after Mistral verifies it. If Mistral is unavailable, use
   **Check saved key** to verify it again without re-entering it.
3. Open [Taiwan Talk on GitHub Pages](https://swietychris.github.io/taiwan-talk/).
   Enter the connection code in Settings and save it on each device you use.
   To disconnect a device, clear its code and save.

The admin deployment uses the `CREDENTIALS` storage binding and the
`TAIWAN_TALK_ENCRYPTION_KEY` and `TAIWAN_TALK_CODE` runtime secrets.
`TAIWAN_TALK_ALLOW_SETUP` permits initial setup on the owner-only deployment.
Disable initial setup before making any change to the Site's audience.
The public study app uses the Taiwan Talk code for AI requests. The AI
service allows requests from the GitHub Pages origin. The admin page still
requires the ChatGPT account that saved the key. The service also hosts a
same-site study app under `/study/`.

## Files

```
index.html          app shell (views, settings, review modals)
css/style.css       styles
js/personas.mjs     personas, scenarios, slang palette, system prompts
js/app.mjs          wiring: home/chat views, commands, settings, review
js/chat.mjs         conversation flow + bubble rendering + save-word
js/review.mjs       post-chat review (Mistral structured output)
js/mistral.mjs      authenticated AI client (chat, JSON chat, Voxtral STT)
backend/worker.mjs  server-side Mistral credentials and restricted AI routes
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
4. **Natural Taiwanese Mandarin playback on iPhone (later).** The current
   system voice sounds robotic in practice. Compare the built-in zh-TW voice
   and cloud speech options on the same Taiwan conversation clips. Listen for
   clear tones and natural rhythm at both normal and slower speeds. Revisit
   the OpenAI conversation option when we return to speaking practice.

## Privacy

The device stores its Taiwan Talk code and study progress locally. The
backend stores the Mistral API key encrypted on the server. AI calls send
relevant chat history and voice recordings to Mistral for processing.

## iOS / iPhone notes

- Add to Home Screen for the PWA experience; HTTPS is required for mic (GitHub Pages provides it)
- **Mic on iOS**: the AudioContext is created+resumed synchronously inside the tap handler (iOS suspends contexts created after an await) — tap the mic button once, allow the permission prompt, then speak
- Voice-in on iPhone uses Voxtral when connected. Do a microphone and playback check in Safari and in the Home Screen app.
- TTS uses the native zh-TW voice (Mei-Jia); tap a 🔊 once per session to unlock audio
- Tone Lab shows a live level meter while recording — if it stays empty, audio is not flowing
- Layout is phone-first: stacked persona cards, 44px+ tap targets, 16px inputs (no auto-zoom), safe-area insets
