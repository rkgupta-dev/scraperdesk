// SR tickets — API calls and display helpers. A trimmed copy of outreach's
// src/services/crmTickets.js (service side only, no bookings/customers/AI/claims).
//
// Funnels (pipelines) have ordered dispositions (stages); each disposition has
// an outcome: open | won | lost | closed — anything but open closes the SR.
import Vue from "vue";
import moment from "moment";
import { HTTP } from "@/services/axios";

const enc = encodeURIComponent;

// Times show in the org's timezone (a fixed UTC offset), set from the
// logged-in org by the store. Defaults to IST until then.
let utcOffsetMinutes = 330;

export function setUtcOffset(minutes) {
  utcOffsetMinutes = Number.isFinite(Number(minutes)) ? Number(minutes) : 330;
}

// ---- API ------------------------------------------------------------------

export const srApi = {
  pipelines(config = {}) {
    return HTTP.get("/crm/pipelines", { params: { kind: "service" }, ...config });
  },
  analytics(params) {
    return HTTP.get("/crm/analytics", { params });
  },
  // Analytics page: every section in one call. { from, to, pipeline? }
  analyticsReport(params) {
    return HTTP.get("/crm/analytics/report", { params });
  },
  tickets(params, config = {}) {
    return HTTP.get("/crm/tickets", { params, ...config });
  },
  ticket(code, config = {}) {
    return HTTP.get(`/crm/tickets/${enc(code)}`, config);
  },
  create(body, config = {}) {
    return HTTP.post("/crm/tickets", body, config);
  },
  changeStage(code, body) {
    return HTTP.patch(`/crm/tickets/${enc(code)}/stage`, body);
  },
  assign(code, agentId) {
    return HTTP.patch(`/crm/tickets/${enc(code)}/assign`, { agentId });
  },
  update(code, body) {
    return HTTP.patch(`/crm/tickets/${enc(code)}`, body);
  },
  comment(code, body) {
    return HTTP.post(`/crm/tickets/${enc(code)}/comments`, { body });
  },
  followUpCounts(config = {}) {
    return HTTP.get("/crm/follow-ups/counts", { params: { assignee: "me" }, ...config });
  },
  // Includes inactive agents; use activeAgents() for pickers.
  agents() {
    return HTTP.get("/outreach/agents");
  },
  // Admin only
  createAgent(body) {
    return HTTP.post("/outreach/agents", body);
  },
  updateAgent(id, body) {
    return HTTP.patch(`/outreach/agents/${id}`, body);
  },
  createPipeline(body) {
    return HTTP.post("/crm/pipelines", body);
  },
  updatePipeline(id, body) {
    return HTTP.patch(`/crm/pipelines/${id}`, body);
  },
  createStage(pipelineId, body) {
    return HTTP.post(`/crm/pipelines/${pipelineId}/stages`, body);
  },
  updateStage(id, body) {
    return HTTP.patch(`/crm/stages/${id}`, body);
  },
  reorderStages(pipelineId, stageIds) {
    return HTTP.put(`/crm/pipelines/${pipelineId}/stages/order`, { stageIds });
  },
  deleteStage(id) {
    return HTTP.delete(`/crm/stages/${id}`);
  },
  // Sign-in: Google's client id, and this person's other organizations
  authConfig() {
    return HTTP.get("/auth/config", { suppressErrorToast: true });
  },
  accounts() {
    return HTTP.get("/auth/accounts", { suppressErrorToast: true });
  },
  // Organizations
  publicOrg(slug) {
    return HTTP.get(`/orgs/public/${enc(slug)}`, { suppressErrorToast: true });
  },
  currentOrg() {
    return HTTP.get("/orgs/current");
  },
  updateCurrentOrg(body) {
    return HTTP.patch("/orgs/current", body);
  },
  // Admin: API clients (machine access with scoped permissions)
  apiClients() {
    return HTTP.get("/api-clients");
  },
  createApiClient(body) {
    return HTTP.post("/api-clients", body);
  },
  updateApiClient(id, body) {
    return HTTP.patch(`/api-clients/${id}`, body);
  },
  rotateApiClient(id) {
    return HTTP.post(`/api-clients/${id}/rotate`);
  },
  deleteApiClient(id) {
    return HTTP.delete(`/api-clients/${id}`);
  },
  // ---- Helpdesk: work on an SR ----
  setStatus(code, status, reason) {
    return HTTP.patch(`/crm/tickets/${enc(code)}/status`, { status, reason });
  },
  // { body, template?, attachmentIds?, status?, lastSeenActivityId?, force? }
  reply(code, body, config = {}) {
    return HTTP.post(`/crm/tickets/${enc(code)}/replies`, body, config);
  },
  note(code, body, mentions = [], attachmentIds = []) {
    return HTTP.post(`/crm/tickets/${enc(code)}/notes`, { body, mentions, attachmentIds });
  },
  conversation(code, config = {}) {
    return HTTP.get(`/crm/tickets/${enc(code)}/conversation`, config);
  },
  view(code, body = {}) {
    return HTTP.post(`/crm/tickets/${enc(code)}/view`, body, { suppressErrorToast: true });
  },
  bulk(codes, action, value) {
    return HTTP.post("/crm/tickets/bulk", { codes, action, value });
  },
  merge(code, into) {
    return HTTP.post(`/crm/tickets/${enc(code)}/merge`, { into });
  },
  split(code, text, title) {
    return HTTP.post(`/crm/tickets/${enc(code)}/split`, { text, title });
  },
  applyMacro(code, macroId) {
    return HTTP.post(`/crm/tickets/${enc(code)}/macros/${macroId}`, {});
  },
  // task: summary | draft | rewrite | classify | faq
  ai(code, task, body = {}, config = {}) {
    return HTTP.post(`/crm/tickets/${enc(code)}/ai/${task}`, body, config);
  },
  templates(config = {}) {
    return HTTP.get("/crm/whatsapp/templates", config);
  },
  clientActions(config = {}) {
    return HTTP.get("/crm/actions", config);
  },
  runClientAction(code, actionId, body) {
    return HTTP.post(`/crm/tickets/${enc(code)}/actions/${enc(actionId)}`, body);
  },
  attachments(code) {
    return HTTP.get(`/crm/tickets/${enc(code)}/attachments`);
  },
  upload(code, file) {
    return HTTP.post(`/crm/tickets/${enc(code)}/attachments`, file, {
      params: { filename: file.name },
      headers: { "Content-Type": "application/octet-stream" },
    });
  },
  // A file as a blob (the API needs the auth header, so no plain <a href>).
  attachmentBlob(id) {
    return HTTP.get(`/crm/attachments/${id}`, { responseType: "blob" });
  },
  deleteTicket(code) {
    return HTTP.delete(`/crm/tickets/${enc(code)}`);
  },
  exportCsv(params) {
    return HTTP.get("/crm/tickets/export.csv", { params, responseType: "blob" });
  },
  customer(params, config = {}) {
    return HTTP.get("/crm/customers", { params, ...config });
  },
  eraseCustomer(params) {
    return HTTP.delete("/crm/customers", { params });
  },
  myDay() {
    return HTTP.get("/crm/my-day");
  },
  helpdeskReport(params) {
    return HTTP.get("/crm/reports/helpdesk", { params });
  },
  liveReport(config = {}) {
    return HTTP.get("/crm/reports/live", config);
  },

  // ---- Helpdesk: settings collections (teams, roles, business-hours,
  // sla-policies, macros, triggers, views, custom-fields) ----
  list(collection, config = {}) {
    return HTTP.get(`/desk/${collection}`, config);
  },
  createIn(collection, body) {
    return HTTP.post(`/desk/${collection}`, body);
  },
  updateIn(collection, id, body) {
    return HTTP.patch(`/desk/${collection}/${id}`, body);
  },
  deleteIn(collection, id) {
    return HTTP.delete(`/desk/${collection}/${id}`);
  },
  reapplySla() {
    return HTTP.post("/desk/sla-policies/reapply");
  },
  automationOptions() {
    return HTTP.get("/desk/automation-options");
  },
  permissions() {
    return HTTP.get("/desk/permissions");
  },
  deskMe(config = {}) {
    return HTTP.get("/desk/me", config);
  },
  deskSettings() {
    return HTTP.get("/desk/settings");
  },
  updateDeskSettings(body) {
    return HTTP.patch("/desk/settings", body);
  },
  seats() {
    return HTTP.get("/desk/seats");
  },
  setPlan(body) {
    return HTTP.patch("/desk/plan", body);
  },
  notifications(config = {}) {
    return HTTP.get("/desk/notifications", config);
  },
  readNotifications(ids) {
    return HTTP.post("/desk/notifications/read", ids ? { ids } : {}, { suppressErrorToast: true });
  },
  setPresence(presence) {
    return HTTP.patch("/desk/presence", { presence });
  },
  audit() {
    return HTTP.get("/desk/audit");
  },
  eventLog() {
    return HTTP.get("/desk/events");
  },
  retryEvents() {
    return HTTP.post("/desk/events/retry");
  },
  // One login from scraperAI (A1)
  scraperaiLogin(token) {
    return HTTP.post("/auth/scraperai", { token }, { suppressErrorToast: true });
  },
  // The customer's rating page (no login)
  csat(token) {
    return HTTP.get(`/public/csat/${enc(token)}`, { suppressErrorToast: true });
  },
  rate(token, score, comment) {
    return HTTP.post(`/public/csat/${enc(token)}`, { score, comment });
  },

  // Super admin only
  orgs() {
    return HTTP.get("/orgs");
  },
  createOrg(body) {
    return HTTP.post("/orgs", body);
  },
  updateOrg(id, body) {
    return HTTP.patch(`/orgs/${id}`, body);
  },
};

// Unwrap list endpoints that return either an array or { data: [...] }.
export function asArray(data, key) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data[key])) return data[key];
  if (data && Array.isArray(data.data)) return data.data;
  return [];
}

// ---- Display helpers ---------------------------------------------------------

export const PRIORITIES = [
  { value: "low", text: "Low", variant: "light" },
  { value: "normal", text: "Normal", variant: "secondary" },
  { value: "high", text: "High", variant: "warning" },
  { value: "urgent", text: "Urgent", variant: "danger" },
];

export function priorityMeta(priority) {
  return PRIORITIES.find((p) => p.value === priority) || PRIORITIES[1];
}

// Helpdesk status, separate from the disposition: a disposition that closes
// the SR solves it; solved reopens on a customer reply, closed never does.
export const STATUSES = [
  { value: "new", text: "New", tone: "info", hint: "Nobody has picked it up yet" },
  { value: "open", text: "Open", tone: "primary", hint: "Being worked" },
  { value: "pending", text: "Pending", tone: "warning", hint: "Waiting on the customer (SLA paused)" },
  { value: "on_hold", text: "On hold", tone: "neutral", hint: "Waiting on a third party (SLA paused)" },
  { value: "solved", text: "Solved", tone: "success", hint: "Reopens if the customer replies" },
  { value: "closed", text: "Closed", tone: "dark", hint: "Final: a reply makes a follow-up SR" },
];

export function statusMeta(status) {
  return STATUSES.find((s) => s.value === status) || STATUSES[1];
}

export const CHANNELS = [
  { value: "whatsapp", text: "WhatsApp", icon: "message-circle" },
  { value: "webchat", text: "Web chat", icon: "messages-square" },
  { value: "email", text: "Email", icon: "mail" },
  { value: "voice", text: "Phone call", icon: "phone" },
  { value: "manual", text: "Added by hand", icon: "pencil" },
  { value: "api", text: "API", icon: "key-round" },
];

export function channelMeta(channel) {
  return CHANNELS.find((c) => c.value === channel) || { value: channel, text: channel || "—", icon: "inbox" };
}

export const SLA_TARGETS = [
  { key: "firstResponse", text: "First response" },
  { key: "nextResponse", text: "Next response" },
  { key: "resolution", text: "Resolution" },
];

// "12 min left" / "2h 5m over" for a target's remaining time.
export function slaText(target) {
  if (!target) return "";
  if (target.state === "paused") return "Paused";
  const over = target.remainingMs <= 0;
  return `${formatDuration(Math.abs(target.remainingMs))} ${over ? "over" : "left"}`;
}

// The tone of an SLA state, for chips: ok | at_risk | breached | paused.
export function slaTone(state) {
  return { breached: "danger", at_risk: "warning", paused: "neutral", ok: "quiet" }[state] || "quiet";
}

// The org's people as a mention list: "@Priya Sharma" → ids that are mentioned.
export function mentionedIds(text, agents) {
  const lower = String(text || "").toLowerCase();
  return agents.filter((a) => lower.includes(`@${a.name.toLowerCase()}`)).map((a) => a.id);
}

// Save a blob from the API as a file.
export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Outcome values are shared with sales tickets; SRs read them as below.
export const OUTCOMES = [
  { value: "open", text: "Open", variant: "primary" },
  { value: "won", text: "Resolved", variant: "success" },
  { value: "lost", text: "Unresolved", variant: "danger" },
  { value: "closed", text: "Closed", variant: "dark" },
];

export function outcomeMeta(outcome) {
  return OUTCOMES.find((o) => o.value === outcome) || OUTCOMES[0];
}

export function formatTime(value, format = "DD MMM YYYY, h:mm a") {
  if (!value) return "";
  return moment(value).utcOffset(utcOffsetMinutes).format(format);
}

// "Today, 3:10 pm" / "Yesterday, 9:02 am" / "04 Sep, 11:30 am"
export function formatRelativeTime(value) {
  if (!value) return "";
  const t = moment(value).utcOffset(utcOffsetMinutes);
  const today = moment().utcOffset(utcOffsetMinutes);
  if (t.isSame(today, "day")) return `Today, ${t.format("h:mm a")}`;
  if (t.isSame(today.clone().subtract(1, "day"), "day")) return `Yesterday, ${t.format("h:mm a")}`;
  if (t.isSame(today.clone().add(1, "day"), "day")) return `Tomorrow, ${t.format("h:mm a")}`;
  return t.format(t.isSame(today, "year") ? "DD MMM, h:mm a" : "DD MMM YYYY, h:mm a");
}

// 45 min / 3h 20m / 2.5 days. null → "—".
export function formatDuration(ms) {
  if (ms === null || ms === undefined) return "—";
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
  const days = ms / (24 * 3600 * 1000);
  return `${days < 10 ? days.toFixed(1) : Math.round(days)} days`;
}

// 0.825 → "83%". null → "—".
export function formatPercent(ratio) {
  return ratio === null || ratio === undefined ? "—" : `${Math.round(ratio * 100)}%`;
}

export function todayInOrg() {
  return moment().utcOffset(utcOffsetMinutes).format("YYYY-MM-DD");
}

export const PERIOD_PRESETS = [
  { key: "today", label: "Today" },
  { key: "last7", label: "Last 7 days" },
  { key: "last30", label: "Last 30 days" },
  { key: "month", label: "This month" },
];

// { from, to } (YYYY-MM-DD, org days) for a PERIOD_PRESETS key.
export function presetRange(key) {
  const today = moment(todayInOrg());
  const ranges = {
    today: [today, today],
    last7: [today.clone().subtract(6, "days"), today],
    last30: [today.clone().subtract(29, "days"), today],
    last90: [today.clone().subtract(89, "days"), today],
    month: [today.clone().startOf("month"), today],
    prevMonth: [today.clone().subtract(1, "month").startOf("month"), today.clone().subtract(1, "month").endOf("month")],
  };
  const [from, to] = ranges[key];
  return { from: from.format("YYYY-MM-DD"), to: to.format("YYYY-MM-DD") };
}

export function isPast(value) {
  return !!value && moment(value).isBefore(moment());
}

export function agentName(agent) {
  return agent ? agent.name || `Agent #${agent.id}` : "";
}

// Readable text on a stage-colour background.
export function textColorFor(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return "#fff";
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#212529" : "#fff";
}

export function errorMessage(error, fallback = "Something went wrong") {
  return (error && error.response && error.response.data && error.response.data.message) || fallback;
}

export function ticketPath(code) {
  return `/dashboard/t/${code}`;
}

// "nw 12" / "NW000012" → "NW000012" for the org's prefix, else null.
export function ticketCodeFrom(text, prefix) {
  const m = new RegExp(`^${prefix}\\s*0*(\\d+)$`, "i").exec(String(text || "").trim());
  return m ? `${prefix}${m[1].padStart(6, "0")}` : null;
}

// "UTC+05:30" for an offset in minutes.
export function formatUtcOffset(minutes) {
  const m = Number(minutes) || 0;
  const abs = Math.abs(m);
  return `UTC${m < 0 ? "−" : "+"}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
}

// Offsets in use around the world, for the org timezone picker.
const UTC_OFFSETS = [
  -720, -660, -600, -570, -540, -480, -420, -360, -300, -240, -210, -180, -120, -60, 0, 60, 120, 180, 210, 240, 270, 300, 330, 345,
  360, 390, 420, 480, 525, 540, 570, 600, 630, 660, 720, 765, 780, 840,
];
const OFFSET_EXAMPLES = { "-300": "New York (EST)", 0: "London (GMT)", 60: "Paris (CET)", 240: "Dubai", 330: "India", 480: "Singapore", 600: "Sydney (AEST)" };

export const TIMEZONE_OPTIONS = UTC_OFFSETS.map((m) => ({
  value: m,
  text: OFFSET_EXAMPLES[m] ? `${formatUtcOffset(m)} · ${OFFSET_EXAMPLES[m]}` : formatUtcOffset(m),
}));

// vue-router 3.1+ push() rejects on duplicate navigation; swallow that.
export function navigate(router, location) {
  const result = router.push(location);
  if (result && typeof result.catch === "function") result.catch(() => {});
}

// Agents that can be assigned (assigning an inactive agent is a 400).
export async function activeAgents() {
  const { data } = await srApi.agents();
  return asArray(data, "agents")
    .filter((a) => a.status === 1)
    .map((a) => ({ id: a.id, name: a.name }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

// Default for follow-up pickers (datetime-local): next full hour today; late
// at night, 30 min from now.
export function defaultFollowUpLocal() {
  const nextHour = moment().add(1, "hour").startOf("hour");
  const at = nextHour.isSame(moment(), "day") ? nextHour : moment().add(30, "minutes");
  return at.format("YYYY-MM-DDTHH:mm");
}

export const FOLLOW_UP_QUICK = [
  { key: "30m", label: "In 30 min", at: () => moment().add(30, "minutes") },
  { key: "1h", label: "In 1 hour", at: () => moment().add(1, "hour") },
  { key: "2h", label: "In 2 hours", at: () => moment().add(2, "hours") },
  { key: "tomorrow", label: "Tomorrow 10 am", at: () => moment().add(1, "day").startOf("day").hours(10) },
];

// ---- Shared state --------------------------------------------------------------
// What the signed-in agent may do (GET /desk/me), the org's teams, and the
// helpdesk settings the app reads. Loaded once per page load by MainLayout.
export const deskState = Vue.observable({ permissions: [], role: null, teamIds: [], presence: "offline", seatType: "full", teams: [], loaded: false });

export function can(permission) {
  return deskState.permissions.includes("*") || deskState.permissions.includes(permission);
}

let deskRequest = null;
export function loadDesk({ force = false } = {}) {
  if (deskRequest && !force) return deskRequest;
  deskRequest = Promise.all([srApi.deskMe({ suppressErrorToast: true }), srApi.list("teams", { suppressErrorToast: true })])
    .then(([me, teams]) => {
      Object.assign(deskState, me.data, { teams: asArray(teams.data, "teams"), loaded: true });
      return deskState;
    })
    .catch((error) => {
      deskRequest = null;
      throw error;
    });
  return deskRequest;
}

// Funnels (with dispositions and open counts) are read by the sidebar, the
// list filters, the create form and the ticket page.
export const srState = Vue.observable({ pipelines: [], loaded: false });

let pipelinesRequest = null;

export function loadPipelines({ force = false } = {}) {
  if (pipelinesRequest && !force) return pipelinesRequest;
  pipelinesRequest = srApi
    .pipelines()
    .then(({ data }) => {
      srState.pipelines = asArray(data, "pipelines").slice().sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.id - b.id);
      srState.loaded = true;
      return srState.pipelines;
    })
    .catch((error) => {
      pipelinesRequest = null;
      throw error;
    });
  return pipelinesRequest;
}

export function findPipeline(idOrSlug) {
  return srState.pipelines.find((p) => String(p.id) === String(idOrSlug) || p.slug === idOrSlug);
}

// Sidebar badge: my follow-ups that are overdue or due today.
export const followUpState = Vue.observable({ overdue: 0, dueToday: 0, upcoming: 0 });

export async function loadFollowUpCounts() {
  const { data } = await srApi.followUpCounts({ suppressErrorToast: true });
  followUpState.overdue = Number(data.overdue) || 0;
  followUpState.dueToday = Number(data.dueToday) || 0;
  followUpState.upcoming = Number(data.upcoming) || 0;
  return followUpState;
}

// Lists, counts and the sidebar refresh whenever a ticket changes anywhere.
// Debounced so a burst of writes triggers one refresh.
const ticketChangedListeners = new Set();
let ticketsChangedTimer = null;

export function onTicketsChanged(fn) {
  ticketChangedListeners.add(fn);
  return () => ticketChangedListeners.delete(fn);
}

export function emitTicketsChanged() {
  clearTimeout(ticketsChangedTimer);
  ticketsChangedTimer = setTimeout(() => ticketChangedListeners.forEach((fn) => fn()), 300);
}
