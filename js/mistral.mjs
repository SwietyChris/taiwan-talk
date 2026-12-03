import { TUTOR_API_ORIGIN } from "./connection-config.mjs?v=20";

const API = TUTOR_API_ORIGIN && `${TUTOR_API_ORIGIN}/api/mistral/v1`;

export class MistralError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// Mistral error bodies come in several shapes: {"detail": "..."},
// {"detail": [{loc, msg}]}, {"message": "..."}, {"error": {"message": "..."}}.
function extractApiError(body) {
  if (!body) return "";
  if (typeof body.detail === "string") return body.detail;
  if (Array.isArray(body.detail)) {
    return body.detail.map((d) => (typeof d === "string" ? d : d?.msg || JSON.stringify(d))).join("; ");
  }
  if (typeof body.detail === "object" && body.detail?.msg) return String(body.detail.msg);
  if (body.error?.message) return String(body.error.message);
  if (body.message) return String(body.message);
  try {
    return JSON.stringify(body).substring(0, 200);
  } catch {
    return "";
  }
}

async function request(path, opts, connectionCode) {
  if (!API) throw new MistralError("AI 服務尚未設定（AI connection is not set up）", 0);
  if (!connectionCode) throw new MistralError("請先連線（Connect this device in Settings）", 401);
  const headers = new Headers(opts.headers);
  headers.set("Authorization", `Bearer ${connectionCode}`);
  let res;
  try {
    res = await fetch(`${API}${path}`, {
      ...opts,
      headers,
      cache: "no-store",
      credentials: "same-origin",
      redirect: "error",
    });
  } catch (e) {
    if (opts.signal?.aborted) throw e;
    throw new MistralError(
      "連不上 AI 服務。請確認網路連線（Could not reach the AI service）。",
      0
    );
  }
  if (!res.ok) {
    let msg = `Mistral API 錯誤 ${res.status}`;
    try {
      const body = await res.json();
      const detail = extractApiError(body);
      if (detail) msg = `${msg}: ${detail}`;
    } catch {
      /* ignore parse errors */
    }
    if (res.status === 401) msg = "連線碼無效。請到設定重新連線（Invalid connection code）。";
    if (res.status === 429) msg = "速率限制（rate limit）。等幾秒再試一次。";
    if (res.status === 402) msg = "Mistral 帳號額度不足（payment required）。";
    throw new MistralError(msg, res.status);
  }
  return res;
}

const JSON_HEADERS = { "Content-Type": "application/json" };

// ---- Chat completions ----

export async function chat({ connectionCode, model, messages, temperature = 0.8, maxTokens = 500, signal }) {
  const res = await request(
    "/chat/completions",
    {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({
        model: model || "mistral-small-latest",
        messages,
        temperature,
        max_tokens: maxTokens,
      }),
      signal,
    },
    connectionCode
  );
  const data = await res.json();
  return data.choices?.[0]?.message?.content || "";
}

// Structured output: ask for JSON. Tries response_format json_schema first,
// falls back to prompt-based JSON with brace extraction (bahasa-cards lesson).
export async function chatJson({ connectionCode, model, messages, schema, schemaName = "response", temperature = 0.4, maxTokens = 1600, signal }) {
  try {
    const res = await request(
      "/chat/completions",
      {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({
          model: model || "mistral-small-latest",
          messages,
          temperature,
          max_tokens: maxTokens,
          response_format: {
            type: "json_schema",
            json_schema: { name: schemaName, schema, strict: true },
          },
        }),
        signal,
      },
      connectionCode
    );
    const data = await res.json();
    const txt = data.choices?.[0]?.message?.content;
    if (txt) return JSON.parse(txt);
    throw new Error("empty response");
  } catch (e) {
    if (signal?.aborted || (e instanceof MistralError && ![400, 422].includes(e.status))) throw e;
    // Fallback: ask again with plain JSON instruction
    const retryMsgs = [
      ...messages,
      { role: "system", content: "只輸出 JSON。不要 markdown、不要解釋。" },
    ];
    const txt = await chat({ connectionCode, model, messages: retryMsgs, temperature, maxTokens, signal });
    const m = txt.match(/\{[\s\S]*\}/);
    if (!m) throw new MistralError("AI 回覆不是有效的 JSON，請再試一次。", 0);
    return JSON.parse(m[0]);
  }
}

// ---- Speech-to-text (Voxtral transcription) ----

// Confirmed transcription model ids (Mistral docs, Nov 2026). Used when
// /v1/models doesn't list audio models; tried in order.
const TRANSCRIBE_MODEL_FALLBACKS = [
  "voxtral-small-transcribe-3-0",
  "voxtral-mini-transcribe-3",
  "voxtral-mini-latest",
];

let transcribeModelCache = null;

// Discover a transcription model id from /v1/models (audio models are not
// always listed there — caller falls back to TRANSCRIBE_MODEL_FALLBACKS).
export async function pickTranscribeModel(connectionCode) {
  if (transcribeModelCache) return transcribeModelCache;
  try {
    const res = await request("/models", {}, connectionCode);
    const data = await res.json();
    const ids = (data.data || []).map((m) => m.id);
    const pref = [
      ...ids.filter((i) => /small.*transcribe/.test(i) && !/realtime/.test(i)),
      ...ids.filter((i) => /mini.*transcribe/.test(i) && !/realtime/.test(i)),
      ...ids.filter((i) => /transcribe/.test(i) && !/realtime/.test(i)),
    ];
    transcribeModelCache = pref[0] || null;
    return transcribeModelCache;
  } catch {
    return null;
  }
}

export async function transcribeAudio({ connectionCode, blob, signal }) {
  const discovered = transcribeModelCache || (await pickTranscribeModel(connectionCode));
  const candidates = [...new Set([discovered, ...TRANSCRIBE_MODEL_FALLBACKS].filter(Boolean))];

  let lastErr = null;
  for (const model of candidates) {
    const form = new FormData();
    const type = blob.type.split(";")[0];
    const ext = { "audio/mp4": "m4a", "audio/ogg": "ogg" }[type] || "webm";
    form.append("file", blob, `speech.${ext}`);
    form.append("model", model);
    // no `language` param: Voxtral auto-detects and the param conflicts with
    // other options on some model versions.
    try {
      const res = await request(
        "/audio/transcriptions",
        {
          method: "POST",
          body: form,
          signal,
        },
        connectionCode
      );
      const data = await res.json();
      transcribeModelCache = model; // remember what worked
      return (data.text || "").trim();
    } catch (e) {
      lastErr = e;
      if (signal?.aborted || (e instanceof MistralError && ![400, 404, 422].includes(e.status))) throw e;
      // 4xx (bad model id / format): try next candidate
    }
  }
  throw lastErr || new MistralError("語音辨識失敗（all transcription models failed）", 0);
}

// ---- Model list for settings UI ----

export async function listModels(connectionCode) {
  const res = await request("/models", {}, connectionCode);
  const data = await res.json();
  return (data.data || []).map((m) => m.id).filter((id) => !/embed|ocr|moderation|transcribe|tts/.test(id));
}
