// The agents' copilot (PRD C1–C4, C6) on the Claude API. Needs
// ANTHROPIC_API_KEY (or another credential the Anthropic SDK picks up); without
// one, configured() is false and the routes answer 503 with a plain message.
//
// When the org is connected to scraperAI, a suggested reply (C2) comes from
// scraperAI's assistant first, because it has the client's knowledge and
// sources; Claude here is the fallback with the conversation and SR alone.
const Anthropic = require("@anthropic-ai/sdk");

const MODEL = process.env.AI_MODEL || "claude-opus-5";
// Server-side fallback: a request Claude declines is re-run on Anthropic's recommended fallback model.
const FALLBACK = { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" };

let client = null;
function getClient() {
  if (!client) client = new Anthropic();
  return client;
}

function configured() {
  return !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

class AiUnavailable extends Error {
  constructor(message = "The AI copilot isn't set up on this server (ANTHROPIC_API_KEY).") {
    super(message);
    this.code = "ai_unavailable";
  }
}

async function ask({ system, user, maxTokens = 2000, effort = "low", schema = null }) {
  if (!configured()) throw new AiUnavailable();
  const output_config = { effort };
  if (schema) output_config.format = { type: "json_schema", schema };
  const response = await getClient().beta.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user", content: user }],
    output_config,
    ...FALLBACK,
  });
  if (response.stop_reason === "refusal") throw new AiUnavailable("The AI declined this request.");
  const text = response.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
  return schema ? JSON.parse(text) : text;
}

// The SR and its conversation as plain text for a prompt.
function transcript(ticket, messages, notes = []) {
  const lines = [
    `SR ${ticket.code}: ${ticket.title}`,
    `Customer: ${ticket.contactName || "unknown"}; channel: ${ticket.channel}; priority: ${ticket.priority}; status: ${ticket.status}`,
    ticket.tags && ticket.tags.length ? `Tags: ${ticket.tags.join(", ")}` : null,
    "",
    "Conversation (oldest first):",
    ...messages.slice(-60).map((m) => `[${m.sender}] ${m.text || `(${m.type})`}`),
  ];
  if (notes.length) lines.push("", "Internal notes:", ...notes.slice(-20).map((n) => `- ${n}`));
  return lines.filter((l) => l !== null).join("\n");
}

const DESK_SYSTEM =
  "You help customer-support agents at an Indian business work service requests (SRs). " +
  "Be accurate, plain and brief. Never invent account facts, amounts, dates or promises that aren't in the material given.";

// C1: what happened and what the customer wants, for the top of the SR.
async function summarize(ticket, messages, notes) {
  return ask({
    system: DESK_SYSTEM,
    user: `${transcript(ticket, messages, notes)}\n\nWrite a summary for the agent taking over: 2-4 short sentences on what happened, then one line starting "Wants:" with what the customer wants now.`,
    maxTokens: 800,
  });
}

// C2: a reply the agent edits and sends.
async function draftReply(ticket, messages, notes, { customer = null, agentName = null, orgName = null } = {}) {
  const context = customer ? `\n\nAccount data from the client's system (JSON):\n${JSON.stringify(customer).slice(0, 6000)}` : "";
  return ask({
    system: `${DESK_SYSTEM} You draft the agent's next reply to the customer${orgName ? ` on behalf of ${orgName}` : ""}. Reply in the customer's language and tone (Hindi, Hinglish, English…).`,
    user: `${transcript(ticket, messages, notes)}${context}\n\nDraft the next reply to the customer${agentName ? ` from ${agentName}` : ""}. Only the message text, no subject line or notes. If something must be checked first, say what in one line starting "Check:" after the reply.`,
    maxTokens: 1500,
    effort: "medium",
  });
}

const REWRITE = {
  tone: "Rewrite it to sound warm, polite and professional, keeping every fact.",
  shorten: "Make it shorter and clearer, keeping every fact and request.",
  fix: "Fix grammar and spelling only.",
};

// C3: tone, shorten, fix, or translate.
async function rewrite(text, { mode = "tone", language = null } = {}) {
  const instruction = mode === "translate" ? `Translate it into ${language || "Hindi"}, natural and conversational, keeping every fact.` : REWRITE[mode] || REWRITE.tone;
  return ask({ system: DESK_SYSTEM, user: `A support reply:\n"""\n${text}\n"""\n\n${instruction} Answer with the new text only.`, maxTokens: 1500 });
}

const CLASSIFY_SCHEMA = {
  type: "object",
  properties: {
    tags: { type: "array", items: { type: "string" } },
    priority: { type: "string", enum: ["low", "normal", "high", "urgent"] },
    language: { type: "string" },
    reason: { type: "string" },
  },
  required: ["tags", "priority", "language", "reason"],
  additionalProperties: false,
};

// C4: tags and priority from the content (complaint, refund, delivery, legal threat…).
async function classify(ticket, messages) {
  return ask({
    system: DESK_SYSTEM,
    user:
      `${transcript(ticket, messages)}\n\nClassify this SR. tags: 1-4 lowercase tags from complaint, refund, payment, delivery, booking, cancellation, technical, account, legal_threat, feedback, enquiry (or a short new one). ` +
      "priority: urgent for safety issues, legal threats or a serious complaint; high for money lost or a customer about to buy; low for general enquiries; else normal. " +
      "language: the customer's language in English (e.g. Hindi, Hinglish, English, Kannada). reason: one short sentence.",
    maxTokens: 600,
    schema: CLASSIFY_SCHEMA,
  });
}

// C6: a solved SR's answer as an FAQ for the bot.
async function faqFrom(ticket, messages) {
  return ask({
    system: DESK_SYSTEM,
    user: `${transcript(ticket, messages)}\n\nThis SR is solved. Write one FAQ the bot could use next time, as JSON: question (how a customer would ask), answer (the general answer, no personal details).`,
    maxTokens: 800,
    schema: {
      type: "object",
      properties: { question: { type: "string" }, answer: { type: "string" } },
      required: ["question", "answer"],
      additionalProperties: false,
    },
  });
}

module.exports = { MODEL, configured, AiUnavailable, summarize, draftReply, rewrite, classify, faqFrom };
