// The scraperAI side of the link (PRD "How the two connect"). scraperAI owns
// conversations and channels; scraperDesk reads them and sends agents'
// replies through it. Per org: org.scraperai = { baseUrl, apiToken (a
// scraperAI service token), clientId, webhookSecret (signs events both
// ways), eventsUrl (where desk events go), handoffPipelineId }.
//
// scraperAI endpoints used (its routes/chat.routes.js and friends):
//   GET  /api/chats/:chatId                    the chat and its messages (chat:read)
//   GET  /api/chats?phone=<digits>             a customer's chats (chat:read)
//   GET  /api/chats/:chatId/customer           the customer panel (chat:read)
//   POST /api/chats/:chatId/messages           team reply { text, source: "scraperdesk", agentName, mediaUrl? } (chat:reply)
//   POST /api/chats/:chatId/templates          WhatsApp template { name, language, params } (chat:reply)
//   GET  /api/whatsapp/templates               approved templates
//   POST /api/assistant/draft                  suggested reply with sources (copilot)
//   POST /api/actions/:id/run                  a client action for this customer
// The last five are what scraperDesk needs from scraperAI and must exist
// there for replies, templates, drafts and actions to work (the first three
// exist today). Until an org is connected these calls throw NotConnected and
// the desk works on its own.
const TIMEOUT_MS = 8000;

class NotConnected extends Error {
  constructor() {
    super("This organization isn't connected to scraperAI.");
    this.code = "not_connected";
  }
}

class UpstreamError extends Error {
  constructor(message, status) {
    super(message);
    this.code = "upstream";
    this.status = status;
  }
}

function connected(org) {
  const s = org && org.scraperai;
  return !!(s && s.baseUrl && s.apiToken);
}

async function call(org, method, path, body) {
  if (!connected(org)) throw new NotConnected();
  const s = org.scraperai;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(`${s.baseUrl.replace(/\/+$/, "")}${path}`, {
      method,
      headers: { Authorization: `Bearer ${s.apiToken}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (err) {
    throw new UpstreamError(err.name === "AbortError" ? "scraperAI didn't answer in time." : `Couldn't reach scraperAI: ${err.message}`, 0);
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch (e) {
    json = null;
  }
  if (!res.ok) throw new UpstreamError((json && json.message) || `scraperAI answered ${res.status}.`, res.status);
  return json && json.data !== undefined ? json.data : json;
}

// scraperAI message senders → the desk's: customer | bot | agent | system.
const SENDER = { user: "customer", bot: "bot", client: "agent", agent: "agent", system: "system" };

function normalizeMessage(m) {
  return {
    id: m.messageId || m._id || m.id || null,
    sender: SENDER[m.sender] || m.sender,
    type: m.type || "text",
    text: m.text || m.caption || m.mediaText || "",
    mediaUrl: m.mediaUrl || null,
    filename: m.filename || null,
    source: (m.outbound && m.outbound.source) || null,
    agentName: m.agentName || (m.outbound && m.outbound.agentName) || null,
    conversationId: m.conversationId || null,
    at: m.timestamp || m.received_at || m.createdAt,
  };
}

// The chat's messages, oldest first (I1). Only the conversation's own when a conversationId is set.
async function getConversation(org, ref) {
  const data = await call(org, "GET", `/api/chats/${encodeURIComponent(ref.chatId)}`);
  const chat = Array.isArray(data) ? data[0] : data;
  if (!chat) return { chat: null, messages: [] };
  let messages = (chat.messages || []).map(normalizeMessage);
  if (ref.conversationId) {
    const own = messages.filter((m) => String(m.conversationId) === String(ref.conversationId));
    if (own.length) messages = own;
  }
  messages.sort((a, b) => new Date(a.at) - new Date(b.at));
  return {
    chat: {
      chatId: chat.chatId,
      platform: chat.platform,
      name: chat.name || chat.emailName || null,
      phone: chat.phone || null,
      email: chat.email || null,
      aiEnabled: chat.aiEnabled !== false,
      agentActiveUntil: chat.agentActiveUntil || null,
      summary: chat.summary || null,
    },
    messages,
  };
}

async function customerChats(org, { phone }) {
  if (!phone) return [];
  const data = await call(org, "GET", `/api/chats?phone=${encodeURIComponent(phone)}&limit=10`);
  return (data || []).map((c) => ({
    chatId: c.chatId,
    platform: c.platform,
    lastMessageAt: c.messages && c.messages[0] ? c.messages[0].timestamp : c.updatedAt,
    lastMessage: c.messages && c.messages[0] ? c.messages[0].text : null,
    status: c.status || null,
  }));
}

async function customerPanel(org, chatId) {
  return call(org, "GET", `/api/chats/${encodeURIComponent(chatId)}/customer`);
}

async function sendReply(org, ref, { text, agentName, mediaUrl }) {
  return call(org, "POST", `/api/chats/${encodeURIComponent(ref.chatId)}/messages`, { text, sender: "client", source: "scraperdesk", agentName, mediaUrl });
}

async function sendTemplate(org, ref, { name, language, params }) {
  return call(org, "POST", `/api/chats/${encodeURIComponent(ref.chatId)}/templates`, { name, language, params, source: "scraperdesk" });
}

async function listTemplates(org) {
  return call(org, "GET", "/api/whatsapp/templates");
}

async function draftReply(org, payload) {
  return call(org, "POST", "/api/assistant/draft", payload);
}

async function listActions(org) {
  const data = await call(org, "GET", "/api/actions");
  return (data || []).filter((a) => a.enabled !== false).map((a) => ({ id: a._id || a.id, key: a.key, name: a.name, inputs: a.inputs || [] }));
}

async function runAction(org, actionId, payload) {
  return call(org, "POST", `/api/actions/${encodeURIComponent(actionId)}/run`, payload);
}

// WhatsApp only lets a business message a customer freely for 24 h after their last message.
function outsideWhatsappWindow(ticket) {
  if (!ticket.conversationRef || ticket.conversationRef.platform !== "whatsapp") return false;
  const last = ticket.lastCustomerMessageAt ? new Date(ticket.lastCustomerMessageAt).getTime() : 0;
  return Date.now() - last > 24 * 3600 * 1000;
}

module.exports = {
  NotConnected,
  UpstreamError,
  connected,
  normalizeMessage,
  getConversation,
  customerChats,
  customerPanel,
  sendReply,
  sendTemplate,
  listTemplates,
  draftReply,
  listActions,
  runAction,
  outsideWhatsappWindow,
};
