// tonelab-ui.mjs — Tone Lab view logic: pair grid, production drills with
// live pitch-curve overlay, and the minimal-pair listening quiz.

import { PAIRS, pairById, IDEAL, WORDS, quizOptions, randomWord, scoreAttempt } from "./tonelab.mjs?v=19";
import { PitchTracker, splitSyllables } from "./pitch.mjs?v=19";
import { speak, stopSpeaking, pickBestZhVoice, unlockAudio } from "./speech.mjs?v=19";
import { getSettings, recordProdScore, recordQuizResult, tonePairAccuracy } from "./store.mjs?v=19";
import { t } from "./i18n.mjs?v=19";

const $ = (s) => document.querySelector(s);

let currentPairId = null;
let currentWord = null;
let tracker = null;
let quizPair = null;
let quizWord = null;
let quizLock = false;
let lastUserCurve = null;

// ---------- pair grid ----------

function pairAccuracyLabel(id) {
  const a = tonePairAccuracy(id);
  if (!a.tries) return null;
  const prod = a.prod != null ? t("prodLabel", { n: a.prod }) : null;
  const quiz = a.quiz != null ? t("quizLabel", { n: a.quiz }) : null;
  return [prod, quiz].filter(Boolean).join(" · ") + "%";
}

export function renderPairGrid() {
  const grid = $("#tl-pair-grid");
  if (!grid) return;
  grid.innerHTML = "";
  for (const p of PAIRS) {
    const acc = tonePairAccuracy(p.id);
    const btn = document.createElement("button");
    btn.className = "tl-pair" + (p.id === currentPairId ? " sel" : "");
    if (acc.tries >= 3) {
      const val = Math.max(acc.prod ?? 0, acc.quiz ?? 0);
      if (val < 60) btn.classList.add("weak");
      else if (val >= 80) btn.classList.add("strong");
    }
    const label = pairAccuracyLabel(p.id);
    btn.innerHTML = `<div class="p-id">${p.id}</div><div class="p-meta">${label ?? t("diff", { n: p.diff })}</div>`;
    btn.title = p.sandhi ? t("sandhiTitle") : t("diffTitle", { n: p.diff });
    btn.onclick = () => selectPair(p.id);
    grid.appendChild(btn);
  }
}

// ---------- production ----------

function selectPair(id) {
  currentPairId = id;
  renderPairGrid();
  newWord();
}

function newWord() {
  const p = currentPairId ? pairById(currentPairId) : null;
  if (!p) return;
  currentWord = randomWord(currentPairId);
  $("#tl-word").textContent = currentWord.hz;
  $("#tl-py").textContent = currentWord.py + `  (${p.id}${p.sandhi ? " → 2-3" : ""})`;
  $("#tl-en").textContent = currentWord.en;
  $("#tl-score").innerHTML = "";
  $("#tl-feedback").innerHTML = "";
  lastUserCurve = null;
  drawChart();
}

function hearWord() {
  if (!currentWord) return;
  const s = getSettings();
  stopSpeaking();
  speak(currentWord.hz, { rate: 0.8, voice: pickBestZhVoice(s.ttsVoice) });
}

async function recordAttempt() {
  unlockAudio(); // iOS gesture unlock
  if (tracker) return;
  if (!currentPairId) {
    $("#tl-feedback").innerHTML = `<div class="tl-note">${t("tlNoPair")}</div>`;
    return;
  }
  const btn = $("#tl-record");
  const fill = document.getElementById("tl-level-fill");
  if (fill) fill.style.width = "0%";
  btn.classList.add("recording");
  btn.textContent = t("tlRecording");
  $("#tl-score").innerHTML = "";
  drawChart();
  tracker = new PitchTracker();
  // live level meter while recording (f0 may be null, rms is always there)
  tracker.onFrame = (f0, rms) => {
    if (fill) fill.style.width = Math.min(100, Math.round((rms || 0) * 400)) + "%";
  };
  let frames = null;
  let stats = null;
  try {
    await tracker.start();
    await new Promise((r) => setTimeout(r, 3200));
    frames = await tracker.stop();
    stats = tracker.stats;
  } catch {
    tracker = null;
    btn.classList.remove("recording");
    btn.textContent = t("tlRecord");
    if (fill) fill.style.width = "0%";
    $("#tl-feedback").innerHTML = `<div class="tl-note bad">${t("tlMicFail")}</div>`;
    return;
  }
  tracker = null;
  btn.classList.remove("recording");
  btn.textContent = t("tlRecord");
  if (fill) fill.style.width = "0%";

  const split = splitSyllables(frames);
  if (!split) {
    $("#tl-feedback").innerHTML = `<div class="tl-note bad">${t("tlNoSoundDetail", {
      frames: stats?.rawCount ?? 0,
      rms: stats?.maxRms ?? 0,
      ctx: stats?.ctxState || "?",
    })}</div>`;
    return;
  }
  const pair = pairById(currentPairId);
  let result;
  try {
    result = scoreAttempt(split, pair);
  } catch (e) {
    $("#tl-feedback").innerHTML = `<div class="tl-note bad">scoring error: ${e.message}</div>`;
    return;
  }
  recordProdScore(currentPairId, result.overall);

  lastUserCurve = result.curve;
  drawChart(result.curve);
  const tone = result.overall >= 80 ? "var(--good)" : result.overall >= 55 ? "var(--accent-2)" : "var(--accent)";
  $("#tl-score").innerHTML = `<span class="big" style="color:${tone}">${result.overall}</span> <span style="color:var(--muted)">/ 100</span> <span style="font-size:12px;color:var(--muted)">${t("tlScoreNote", { a: result.s1.score, b: result.s2.score })}</span>`;

  const notes = result.notes.map((n) => `<div class="tl-note${result.overall < 55 ? " bad" : ""}">${n}</div>`);
  if (result.tip) notes.push(`<div class="tl-note">${result.tip}</div>`);
  notes.push(
    `<div class="tl-note" style="border-left-color:var(--good)">${t("tlRecorded")}</div>`
  );
  $("#tl-feedback").innerHTML = notes.join("");
  renderPairGrid();
}

// ---------- canvas ----------

function idealPoints(pair) {
  // two ideal syllable curves stretched across the full width
  const toneA = pair.sandhi ? 2 : pair.a;
  return [
    { seg: IDEAL[toneA], tone: toneA, label: `1st ${toneA}` },
    { seg: IDEAL[pair.b], tone: pair.b, label: `2nd ${pair.b}` },
  ];
}

function drawChart(userCurve) {
  if (userCurve === undefined) userCurve = lastUserCurve;
  const canvas = $("#tl-canvas");
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 600;
  const h = 260;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  canvas.style.height = h + "px";
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);
  const palette = getComputedStyle(canvas);
  const labelColor = palette.getPropertyValue("--muted").trim();

  const pair = currentPairId ? pairById(currentPairId) : null;
  if (!pair) {
    ctx.fillStyle = labelColor;
    ctx.font = "14px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(t("tlChartHint"), w / 2, h / 2);
    return;
  }

  const padX = 34, padTop = 22, padBot = 30;
  const plotW = w - padX * 2, plotH = h - padTop - padBot;

  // y mapping: 0 (low) → bottom, 1 (high) → top
  const yOf = (v) => padTop + (1 - v) * plotH;
  const xOf = (u) => padX + u * plotW;

  // grid + syllable boundary
  ctx.strokeStyle = palette.getPropertyValue("--chart-grid").trim();
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = padTop + (i * plotH) / 4;
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(w - padX, y);
    ctx.stroke();
  }
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(padX + plotW / 2, padTop);
  ctx.lineTo(padX + plotW / 2, h - padBot);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = labelColor;
  ctx.font = "11px system-ui";
  ctx.textAlign = "center";
  ctx.fillText(t("tlS1"), padX + plotW * 0.25, h - 10);
  ctx.fillText(t("tlS2"), padX + plotW * 0.75, h - 10);

  // ideal contours (green), first/second half
  const pts = idealPoints(pair);
  const idealColor = palette.getPropertyValue("--good").trim();
  ctx.strokeStyle = idealColor;
  ctx.lineWidth = 3;
  pts.forEach(({ seg }, i) => {
    ctx.beginPath();
    seg.forEach((p, j) => {
      const x = xOf(i * 0.5 + p[0] * 0.5);
      const y = yOf(p[1]);
      if (j === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  });

  // user curve (cyan): normalized semitone series mapped over full width
  if (userCurve && userCurve.s1.length + userCurve.s2.length > 3) {
    const all = [...userCurve.s1, ...userCurve.s2];
    const stMin = Math.min(...all.map((p) => p.st));
    const stMax = Math.max(...all.map((p) => p.st));
    const range = Math.max(4, stMax - stMin);
    const lo = stMin - range * 0.15;
    const hi = stMax + range * 0.15;
    const t0 = all[0].t, t1 = all[all.length - 1].t;
    const userColor = palette.getPropertyValue("--accent-2").trim();
    ctx.strokeStyle = userColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    let started = false;
    for (const p of all) {
      const u = (p.t - t0) / Math.max(0.001, t1 - t0);
      const v = (p.st - lo) / (hi - lo);
      const x = xOf(u), y = yOf(v);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // legend
    ctx.font = "11px system-ui";
    ctx.textAlign = "left";
    ctx.fillStyle = idealColor;
    ctx.fillText(t("tlIdeal"), padX, 14);
    ctx.fillStyle = userColor;
    ctx.fillText(t("tlYou"), padX + 60, 14);
  }
}

// ---------- quiz ----------

function newQuestion(fromPair = null) {
  quizLock = false;
  const pid = fromPair || currentPairId || PAIRS[Math.floor(Math.random() * PAIRS.length)].id;
  quizPair = pairById(pid);
  quizWord = randomWord(pid);
  const opts = quizOptions(quizPair);
  $("#tl-quiz-opts").innerHTML = opts
    .map((o) => `<button class="tl-opt" data-opt="${o}">${o}</button>`)
    .join("");
  $("#tl-quiz-result").innerHTML = `<span style="color:var(--muted)">${t("tlQuizHint")}</span>`;
  $$("#tl-quiz-opts .tl-opt").forEach((b) => (b.onclick = () => answerQuiz(b.dataset.opt)));
  setTimeout(() => playQuestion(), 350);
}

function playQuestion() {
  if (!quizWord) return;
  const s = getSettings();
  stopSpeaking();
  speak(quizWord.hz, { rate: 0.85, voice: pickBestZhVoice(s.ttsVoice) });
}

function answerQuiz(chosen) {
  if (quizLock || !quizPair) return;
  quizLock = true;
  const correct = chosen === quizPair.id;
  recordQuizResult(quizPair.id, correct);
  $$("#tl-quiz-opts .tl-opt").forEach((b) => {
    if (b.dataset.opt === quizPair.id) b.classList.add("right");
    else if (b.dataset.opt === chosen) b.classList.add("wrong");
  });
  $("#tl-quiz-result").innerHTML = correct
    ? `<span style="color:var(--good)">${t("quizRight", { hz: quizWord.hz, py: quizWord.py, en: quizWord.en })}</span>`
    : `<span style="color:var(--accent)">${t("quizWrong", { id: quizPair.id, hz: quizWord.hz, py: quizWord.py, en: quizWord.en })}</span>`;
  renderPairGrid();
  setTimeout(() => newQuestion(), correct ? 1300 : 2600);
}

// ---------- init ----------

const $$ = (s) => Array.from(document.querySelectorAll(s));

export function showToneLabPanel(mode) {
  $("#tl-prod").style.display = mode === "prod" ? "" : "none";
  $("#tl-quiz").style.display = mode === "quiz" ? "" : "none";
  $$(".tl-mode .mm-pill").forEach((p) => p.classList.toggle("sel", p.dataset.tlmode === mode));
}

export function initToneLab() {
  if (!$("#tl-pair-grid")) return;
  renderPairGrid();

  $$(".tl-mode .mm-pill").forEach((p) =>
    (p.onclick = () => {
      showToneLabPanel(p.dataset.tlmode);
      if (p.dataset.tlmode === "quiz") newQuestion();
      else drawChart();
    })
  );

  $("#tl-hear").onclick = hearWord;
  $("#tl-record").onclick = recordAttempt;
  $("#tl-next").onclick = () => {
    if (currentPairId) newWord();
    else selectPair("4-3"); // hardest pair first if nothing selected
  };
  $("#tl-play").onclick = playQuestion;

  window.addEventListener("resize", () => drawChart());
}

export function tonelabOnShow() {
  renderPairGrid();
  drawChart();
}

// Refresh visible labels and chart colors after settings change.
export function refreshToneLabStatic() {
  if (!currentPairId && $("#tl-word")) $("#tl-word").textContent = t("tlPick");
  const rb = $("#tl-record");
  if (rb && !tracker) rb.textContent = t("tlRecord");
  if ($("#tonelab").classList.contains("active")) drawChart();
}
