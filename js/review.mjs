// review.mjs — post-conversation review: strengths, corrections, slang glossary,
// tone notes, and vocabulary picks, via Mistral structured output.

import { chatJson } from "./mistral.mjs?v=19";
import { getSettings, addSavedWord } from "./store.mjs?v=19";
import { buildSystemPrompt } from "./personas.mjs?v=19";

const REVIEW_SCHEMA = {
  type: "object",
  required: [
    "overall",
    "strengths",
    "corrections",
    "slang_and_register",
    "tone_notes",
    "vocab_to_learn",
    "next_practice",
  ],
  properties: {
    overall: { type: "string", description: "2-3 sentence warm coach summary in English" },
    strengths: { type: "array", items: { type: "string" }, description: "2-4 things the learner did well, in English" },
    corrections: {
      type: "array",
      description: "Natural-phrasing fixes for the learner's Chinese. Max 5, most impactful first.",
      items: {
        type: "object",
        required: ["original", "better", "why"],
        properties: {
          original: { type: "string", description: "what the learner wrote/said (Chinese)" },
          better: { type: "string", description: "how a Taiwan Gen Z native would say it (Chinese)" },
          why: { type: "string", description: "short English explanation; mention tone errors when relevant" },
        },
      },
    },
    slang_and_register: {
      type: "array",
      description: "Slang/casual expressions that appeared, explained. Max 6.",
      items: {
        type: "object",
        required: ["term", "meaning", "register"],
        properties: {
          term: { type: "string" },
          meaning: { type: "string" },
          register: { type: "string", description: "playful | neutral | teasing | rude-only-with-close-friends | texting" },
          tip: { type: "string", description: "optional: who/when it's safe to use" },
        },
      },
    },
    tone_notes: {
      type: "array",
      description: "If the learner spoke (🎤 messages), note likely tone issues in what they said, in English. Empty if all typed.",
      items: { type: "string" },
    },
    vocab_to_learn: {
      type: "array",
      description: "4-6 useful words/phrases from this conversation worth studying.",
      items: {
        type: "object",
        required: ["term", "pinyin", "meaning"],
        properties: {
          term: { type: "string", description: "Traditional Chinese word or phrase" },
          pinyin: { type: "string", description: "pinyin with tone marks" },
          meaning: { type: "string", description: "short English meaning" },
        },
      },
    },
    next_practice: {
      type: "array",
      description: "2-3 concrete practice suggestions for the next session, in English.",
      items: { type: "string" },
    },
  },
};

const DEMO_REVIEW = {
  overall:
    "This is a demo review. Connect in Settings to get feedback on your conversation.",
  strengths: ["You kept the conversation going with questions", "You used a casual particle naturally"],
  corrections: [
    {
      original: "我想要一杯珍奶（example）",
      better: "我要一杯珍奶",
      why: "In casual speech locals drop 想要 → 我要. Demo mode, not your real sentence.",
    },
  ],
  slang_and_register: [
    { term: "笑死", meaning: "dying of laughter", register: "playful", tip: "Safe with friends any time." },
  ],
  tone_notes: ["Demo mode — speak with 🎤 after adding your key to get tone feedback."],
  vocab_to_learn: [{ term: "手搖", pinyin: "shǒuyáo", meaning: "bubble tea / hand-shaken drinks" }],
  next_practice: ["Add your API key", "Try a voice conversation", "End chat → get your real review"],
};

export async function requestReview(conversation, persona) {
  const s = getSettings();
  if (!s.connectionCode) return DEMO_REVIEW;

  const transcript = conversation.messages
    .map((m) => {
      const tag = m.role === "user" ? "LEARNER" : persona.name;
      const spoken = m.spoken ? " (spoken, transcribed)" : "";
      return `${tag}${spoken}: ${m.content}`;
    })
    .join("\n");

  const messages = [
    {
      role: "system",
      content: `You are a warm, sharp Taiwan-Mandarin language coach reviewing a conversation between an intermediate learner (HSK 3-4, tone confidence is his biggest weakness, reads pinyin, learning Traditional characters + Taiwan Gen Z register) and his AI language partner ${persona.name}. The partner's Chinese models natural Taiwan casual speech. Review the LEARNER's Chinese honestly but kindly, in English. Mark tone problems clearly when the message was spoken. Keep every array item short and concrete.`,
    },
    { role: "user", content: `Conversation transcript:\n\n${transcript}\n\nProduce the review JSON.` },
  ];

  const review = await chatJson({
    connectionCode: s.connectionCode,
    model: s.model,
    messages,
    schema: REVIEW_SCHEMA,
    schemaName: "conversation_review",
    temperature: 0.4,
    maxTokens: 2000,
  });
  return { ...DEMO_REVIEW, ...review };
}

// One-tap: push the suggested vocab into the saved-words deck.
export function saveReviewVocab(review) {
  const added = [];
  for (const v of review.vocab_to_learn || []) {
    const w = addSavedWord({
      term: v.term,
      pinyin: v.pinyin,
      meaning: v.meaning,
      context: "From chat review",
      source: "review",
    });
    if (w) added.push(w.term);
  }
  return added;
}
