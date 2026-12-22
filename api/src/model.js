// Shared lookups, serializers and the activity log.
//
// Same model as glacier's Ticket 2.0, service side only: a pipeline (funnel)
// has ordered stages, and every stage — a "disposition" here — carries an
// outcome: open | won | lost | closed. Anything but open closes the SR.
//
// Multi-tenant: every agent, pipeline, stage and ticket has an orgId (the
// client). Super admins have orgId null and act inside one org at a time.
// Lookups that take an orgId only ever return that org's rows.
const { db, nextId, now } = require("./db");

const OUTCOMES = ["open", "won", "lost", "closed"];
const PRIORITIES = ["low", "normal", "high", "urgent"];

// Helpdesk status, separate from the disposition (stage): new → open →
// pending (waiting on the customer) / on_hold (waiting on a third party) →
// solved → closed. A disposition that closes the SR also solves it; a solved
// SR reopens on a customer reply within org.reopenDays, a closed one never
// does (a reply makes a follow-up SR linked to it).
const STATUSES = ["new", "open", "pending", "on_hold", "solved", "closed"];
const DONE_STATUSES = ["solved", "closed"];
const CHANNELS = ["whatsapp", "webchat", "email", "voice", "manual", "api"];

// Still being worked: an open disposition and not solved/closed.
function isActive(t) {
  return t.outcome === "open" && !DONE_STATUSES.includes(t.status);
}

// New funnels start with these dispositions unless the org has its own
// (org.defaultDispositions); admins edit them in Settings.
const DEFAULT_DISPOSITIONS = [
  { name: "New", color: "#6c757d", outcome: "open" },
  { name: "Contacted", color: "#17a2b8", outcome: "open" },
  { name: "Callback scheduled", color: "#007bff", outcome: "open", requiresFollowUp: true },
  { name: "Awaiting customer", color: "#fd7e14", outcome: "open", requiresFollowUp: true },
  { name: "Escalated", color: "#dc3545", outcome: "open", requiresReason: true },
  { name: "Resolved", color: "#28a745", outcome: "won" },
  { name: "Not reachable", color: "#6f42c1", outcome: "lost", requiresReason: true },
  { name: "Duplicate / invalid", color: "#343a40", outcome: "closed", requiresReason: true },
];

// Settings a new org gets when none are given.
const ORG_DEFAULTS = { codePrefix: "SR", utcOffsetMinutes: 330, brandColor: "#4176e6", logoUrl: null, iconUrl: null, logoShape: "rounded" };
const LOGO_SHAPES = ["square", "rounded", "circle"];

// Helpdesk settings every org has (db.js migrate() backfills them).
const HELPDESK_DEFAULTS = {
  reopenDays: 7, // a solved SR reopens on a customer reply within this; after it, it's closed
  botCountsAsFirstResponse: false, // S7
  businessHoursId: null,
  plan: { seats: 10, lightSeats: 10 }, // set by super admins (billing)
  awayAfterMinutes: 10, // presence: online → away with no activity
  slackWebhookUrl: null,
  notifyByEmail: false,
  retentionMonths: null, // null = keep forever
  customerNotifications: { created: true, solved: true, reopened: true },
  csatEnabled: true,
  ai: { autoTag: false, autoSummary: true },
  scraperai: null, // { baseUrl, apiToken, clientId, webhookSecret, eventsUrl, handoffPipelineId }
  webhooks: [], // AU4: [{ id, url, secret, events[], active }]
};

function slugify(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// A slug for `name` not used by any of `rows` (other than exceptId).
function uniqueSlug(name, rows, exceptId, fallback = "funnel") {
  const base = slugify(name) || fallback;
  let slug = base;
  for (let i = 2; rows.some((r) => r.slug === slug && r.id !== exceptId); i++) slug = `${base}-${i}`;
  return slug;
}

// ---- Orgs --------------------------------------------------------------------

function findOrg(idOrSlug) {
  if (idOrSlug === null || idOrSlug === undefined || idOrSlug === "") return null;
  const key = String(idOrSlug).toLowerCase();
  const orgs = db().orgs;
  return orgs.find((o) => String(o.id) === key) || orgs.find((o) => o.slug === key) || null;
}

// What agents see about their org (branding and display settings).
function publicOrg(org) {
  if (!org) return null;
  const { id, name, slug, codePrefix, utcOffsetMinutes, brandColor, logoUrl, iconUrl = null, logoShape = "rounded", active } = org;
  return { id, name, slug, codePrefix, utcOffsetMinutes, brandColor, logoUrl, iconUrl, logoShape, active };
}

function orgDispositions(org) {
  return org && Array.isArray(org.defaultDispositions) && org.defaultDispositions.length ? org.defaultDispositions : DEFAULT_DISPOSITIONS;
}

// SR codes are numbered per org: SR000001, NW000001, …
function nextTicketCode(org) {
  org.ticketSeq = (org.ticketSeq || 0) + 1;
  return `${org.codePrefix}${String(org.ticketSeq).padStart(6, "0")}`;
}

// ---- Day boundaries in the org's timezone (fixed UTC offset, no DST) ---------

function endOfToday(org) {
  const offsetMs = org.utcOffsetMinutes * 60 * 1000;
  const local = new Date(Date.now() + offsetMs);
  local.setUTCHours(23, 59, 59, 999);
  return local.getTime() - offsetMs;
}

// "YYYY-MM-DD" → start of that day in the org's timezone (ms), or NaN.
function startOfDay(org, yyyyMmDd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(yyyyMmDd || ""));
  if (!m) return NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - org.utcOffsetMinutes * 60 * 1000;
}

// ---- Org-scoped lookups -------------------------------------------------------

function orgAgents(orgId) {
  return db().agents.filter((a) => a.orgId === orgId);
}

function orgPipelines(orgId) {
  return db().pipelines.filter((p) => p.orgId === orgId);
}

function orgTickets(orgId) {
  return db().tickets.filter((t) => t.orgId === orgId);
}

// Any org-owned collection (teams, roles, macros, …).
function orgRows(table, orgId) {
  return (db()[table] || []).filter((r) => r.orgId === orgId);
}

function findOrgRow(table, orgId, id) {
  return (db()[table] || []).find((r) => r.orgId === orgId && String(r.id) === String(id)) || null;
}

function findPipeline(orgId, idOrSlug) {
  return orgPipelines(orgId).find((p) => String(p.id) === String(idOrSlug) || p.slug === idOrSlug) || null;
}

function findStage(orgId, id) {
  return db().stages.find((s) => s.orgId === orgId && String(s.id) === String(id)) || null;
}

function stagesOf(pipelineId) {
  return db()
    .stages.filter((s) => s.pipelineId === pipelineId)
    .sort((a, b) => a.sort - b.sort || a.id - b.id);
}

// Where new SRs land: the first open stage.
function entryStage(pipelineId) {
  return stagesOf(pipelineId).find((s) => s.outcome === "open") || null;
}

function makeStage(pipeline, input, sort) {
  return {
    id: nextId("stages"),
    orgId: pipeline.orgId,
    pipelineId: pipeline.id,
    name: String(input.name).trim(),
    color: input.color || "#6c757d",
    outcome: OUTCOMES.includes(input.outcome) ? input.outcome : "open",
    requiresReason: !!input.requiresReason,
    requiresFollowUp: !!input.requiresFollowUp,
    sort,
  };
}

// Any agent, any org (activity logs can name a super admin).
function findAgent(id) {
  return db().agents.find((a) => String(a.id) === String(id)) || null;
}

function findOrgAgent(orgId, id) {
  const agent = findAgent(id);
  return agent && agent.orgId === orgId ? agent : null;
}

function findTicket(orgId, code) {
  const c = String(code || "").toUpperCase();
  return db().tickets.find((t) => t.orgId === orgId && t.code === c) || null;
}

function agentRef(id) {
  const a = id ? findAgent(id) : null;
  return a ? { id: a.id, name: a.name } : null;
}

function apiClientRef(id) {
  const c = id ? (db().apiClients || []).find((x) => x.id === id) : null;
  return c ? { id: c.id, name: c.name } : null;
}

function stageRef(id) {
  const s = db().stages.find((x) => x.id === id);
  return s ? { id: s.id, name: s.name, color: s.color, outcome: s.outcome } : null;
}

function serializeStage(stage) {
  const openTickets = db().tickets.filter((t) => t.stageId === stage.id && t.outcome === "open").length;
  return { ...stage, openTickets };
}

function serializePipeline(pipeline) {
  const stages = stagesOf(pipeline.id).map(serializeStage);
  const openTickets = db().tickets.filter((t) => t.pipelineId === pipeline.id && t.outcome === "open").length;
  return { ...pipeline, stages, openTickets };
}

function teamRef(id) {
  const t = id ? (db().teams || []).find((x) => x.id === id) : null;
  return t ? { id: t.id, name: t.name } : null;
}

function maskMobile(m) {
  return m ? `${"•".repeat(Math.max(0, m.length - 4))}${m.slice(-4)}` : m;
}

function maskEmail(e) {
  if (!e) return e;
  const [user, domain] = String(e).split("@");
  return `${user.slice(0, 1)}•••@${domain || ""}`;
}

// opts.mask: hide the customer's phone and email (roles without customer:contact).
// (Called from Array#map too, so a non-object second argument is ignored.)
function serializeTicket(ticket, opts) {
  const { mask = false } = opts && typeof opts === "object" ? opts : {};
  const p = db().pipelines.find((x) => x.id === ticket.pipelineId);
  // eslint-disable-next-line no-unused-vars
  const { csatToken, automationsFired, ...fields } = ticket;
  const out = {
    ...fields,
    pipeline: p ? { id: p.id, name: p.name, slug: p.slug, kind: p.kind, category: p.category } : null,
    stage: stageRef(ticket.stageId),
    assignee: agentRef(ticket.assignedAgentId),
    createdBy: agentRef(ticket.createdById),
    createdByApiClient: apiClientRef(ticket.createdByApiClientId),
    team: teamRef(ticket.teamId),
    requester: { name: ticket.contactName, mobile: ticket.contactMobile, email: ticket.contactEmail || null },
    slaState: require("./services/sla").slaState(ticket),
    active: isActive(ticket),
  };
  if (mask) {
    out.contactMobile = maskMobile(out.contactMobile);
    out.contactEmail = maskEmail(out.contactEmail);
    out.requester = { ...out.requester, mobile: out.contactMobile, email: out.contactEmail };
    out.masked = true;
  }
  return out;
}

function serializeActivity(a) {
  return {
    ...a,
    agent: agentRef(a.agentId),
    apiClient: apiClientRef(a.apiClientId),
    fromStage: a.fromStageId ? stageRef(a.fromStageId) : null,
    toStage: a.toStageId ? stageRef(a.toStageId) : null,
  };
}

// Who did it: an agent, or an API client (agentId null). Spread into logActivity.
function actor(req) {
  return { agentId: req.agent.id, apiClientId: req.apiClient ? req.apiClient.id : null };
}

// Public activities are what the customer saw (replies, their messages);
// everything else is internal.
const PUBLIC_TYPES = ["reply_sent", "message_in"];

function logActivity(ticket, type, { agentId = null, apiClientId = null, body = null, fromStageId = null, toStageId = null, meta = null, visibility } = {}) {
  const activity = {
    id: nextId("activities"),
    ticketId: ticket.id,
    type,
    body,
    agentId,
    apiClientId,
    fromStageId,
    toStageId,
    meta,
    visibility: visibility || (PUBLIC_TYPES.includes(type) ? "public" : "internal"),
    createdAt: now(),
  };
  db().activities.push(activity);
  require("./services/realtime").publish(ticket.orgId, "ticket.updated", { code: ticket.code, activityType: type });
  return activity;
}

function touch(ticket) {
  ticket.updatedAt = now();
}

module.exports = {
  OUTCOMES,
  PRIORITIES,
  STATUSES,
  DONE_STATUSES,
  CHANNELS,
  HELPDESK_DEFAULTS,
  isActive,
  orgRows,
  findOrgRow,
  teamRef,
  agentRef,
  DEFAULT_DISPOSITIONS,
  ORG_DEFAULTS,
  LOGO_SHAPES,
  uniqueSlug,
  findOrg,
  publicOrg,
  orgDispositions,
  nextTicketCode,
  endOfToday,
  startOfDay,
  orgAgents,
  orgPipelines,
  orgTickets,
  findPipeline,
  findStage,
  stagesOf,
  entryStage,
  makeStage,
  findAgent,
  findOrgAgent,
  findTicket,
  serializePipeline,
  serializeTicket,
  serializeActivity,
  actor,
  logActivity,
  touch,
};
