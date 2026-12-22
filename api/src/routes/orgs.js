// Organizations (clients / tenants). Not part of glacier's API.
//   GET   /orgs/public/:slug  no auth: name and branding for the login page
//   GET   /orgs/current       the org the request works in
//   PATCH /orgs/current       admin: name, branding, timezone, code prefix, default dispositions
//   GET   /orgs               super admin: every org with counts
//   POST  /orgs               super admin: an org, its first admin and a "General" funnel
//   PATCH /orgs/:id           super admin: as /orgs/current, plus slug and active
const express = require("express");
const { db, save, nextId, now } = require("../db");
const { hashPassword, publicAgent, requireAuth, requireOrg, requireAdmin, requireSuperAdmin } = require("../auth");
const {
  OUTCOMES,
  ORG_DEFAULTS,
  LOGO_SHAPES,
  HELPDESK_DEFAULTS,
  uniqueSlug,
  findOrg,
  publicOrg,
  orgDispositions,
  orgAgents,
  orgPipelines,
  orgTickets,
  makeStage,
} = require("../model");

const { isEmail, loginTaken } = require("../services/accounts");

const router = express.Router();

// Everything an admin can see and edit about an org.
function orgSettings(org) {
  return { ...publicOrg(org), defaultDispositions: orgDispositions(org), createdAt: org.createdAt };
}

function validDispositions(list) {
  if (!Array.isArray(list) || !list.length) return "Default dispositions must be a non-empty list.";
  for (const d of list) {
    if (!d || !String(d.name || "").trim()) return "Every default disposition needs a name.";
    if (!OUTCOMES.includes(d.outcome)) return `Outcome must be one of ${OUTCOMES.join(", ")}.`;
    if (d.color !== undefined && !/^#[0-9a-f]{6}$/i.test(d.color)) return "Colour must be a hex like #28a745.";
  }
  if (!list.some((d) => d.outcome === "open")) return "Default dispositions need at least one open one.";
  return null;
}

// Validate `body` and copy it onto `org`. Returns an error message or null.
// `superAdmin` also allows slug and active.
function applyOrgInput(org, body, { superAdmin = false } = {}) {
  const next = {};
  if (body.name !== undefined) {
    if (!String(body.name).trim()) return "Name can't be empty.";
    next.name = String(body.name).trim();
  }
  if (superAdmin && body.slug !== undefined) {
    const slug = String(body.slug).trim().toLowerCase();
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return "Slug can only have lowercase letters, digits and dashes.";
    if (/^\d+$/.test(slug)) return "Slug can't be only digits.";
    if (db().orgs.some((o) => o.slug === slug && o.id !== org.id)) return `Slug ${slug} is taken.`;
    next.slug = slug;
  }
  if (body.codePrefix !== undefined) {
    const prefix = String(body.codePrefix).trim().toUpperCase();
    if (!/^[A-Z]{1,6}$/.test(prefix)) return "Code prefix must be 1–6 letters.";
    next.codePrefix = prefix;
  }
  if (body.utcOffsetMinutes !== undefined) {
    const m = Number(body.utcOffsetMinutes);
    if (!Number.isInteger(m) || m < -720 || m > 840) return "Timezone offset must be whole minutes between -720 and 840.";
    next.utcOffsetMinutes = m;
  }
  if (body.brandColor !== undefined) {
    if (!/^#[0-9a-f]{6}$/i.test(body.brandColor)) return "Brand colour must be a hex like #4176e6.";
    next.brandColor = body.brandColor;
  }
  for (const [key, label] of [["logoUrl", "Logo"], ["iconUrl", "Icon"]]) {
    if (body[key] === undefined) continue;
    const url = String(body[key] || "").trim();
    if (url && (!/^https?:\/\//i.test(url) || url.length > 500)) return `${label} URL must be an http(s) link.`;
    next[key] = url || null;
  }
  if (body.logoShape !== undefined) {
    if (!LOGO_SHAPES.includes(body.logoShape)) return `Logo corners must be one of ${LOGO_SHAPES.join(", ")}.`;
    next.logoShape = body.logoShape;
  }
  if (body.defaultDispositions !== undefined) {
    if (body.defaultDispositions === null) {
      next.defaultDispositions = null;
    } else {
      const error = validDispositions(body.defaultDispositions);
      if (error) return error;
      next.defaultDispositions = body.defaultDispositions.map((d) => ({
        name: String(d.name).trim(),
        color: d.color || "#6c757d",
        outcome: d.outcome,
        requiresReason: !!d.requiresReason,
        requiresFollowUp: d.outcome === "open" && !!d.requiresFollowUp,
      }));
    }
  }
  if (superAdmin && body.active !== undefined) next.active = !!body.active;
  Object.assign(org, next);
  return null;
}

router.get("/orgs/public/:slug", (req, res) => {
  const org = findOrg(String(req.params.slug).toLowerCase());
  if (!org || !org.active || org.slug !== String(req.params.slug).toLowerCase()) {
    return res.status(404).json({ message: "Organization not found." });
  }
  const { name, slug, brandColor, logoUrl, iconUrl = null, logoShape } = org;
  res.json({ name, slug, brandColor, logoUrl, iconUrl, logoShape });
});

router.get("/orgs/current", requireAuth, requireOrg, (req, res) => {
  res.json(orgSettings(req.org));
});

router.patch("/orgs/current", requireAuth, requireOrg, requireAdmin, (req, res) => {
  const error = applyOrgInput(req.org, req.body || {});
  if (error) return res.status(400).json({ message: error });
  save();
  res.json(orgSettings(req.org));
});

router.use("/orgs", requireAuth, requireSuperAdmin);

router.get("/orgs", (req, res) => {
  const orgs = db().orgs.map((o) => ({
    ...orgSettings(o),
    agents: orgAgents(o.id).filter((a) => a.status === 1).length,
    funnels: orgPipelines(o.id).length,
    openTickets: orgTickets(o.id).filter((t) => t.outcome === "open").length,
    plan: o.plan,
    seats: require("../services/rbac").seatUsage(o),
  }));
  res.json({ orgs });
});

// { name, slug?, codePrefix?, utcOffsetMinutes?, brandColor?, logoUrl?, iconUrl?, logoShape?, admin: { name, employeeId, password } }
router.post("/orgs", (req, res) => {
  const body = req.body || {};
  if (!String(body.name || "").trim()) return res.status(400).json({ message: "Name is required." });
  const admin = body.admin || {};
  if (!String(admin.name || "").trim()) return res.status(400).json({ message: "The first admin needs a name." });
  const empId = String(admin.employeeId || "").trim();
  if (!empId) return res.status(400).json({ message: "The first admin needs an email or username to sign in with." });
  const passwordError = require("./agents").newPasswordError(empId, admin.password);
  if (passwordError) return res.status(400).json({ message: `Admin: ${passwordError}` });
  // An email may already be in other orgs; a username can't.
  if (loginTaken(empId)) {
    return res.status(409).json({ message: `${empId} is already used by another account.` });
  }

  const at = now();
  const org = {
    id: null,
    name: "",
    slug: uniqueSlug(body.slug || body.name, db().orgs, null, "org"),
    ...ORG_DEFAULTS,
    defaultDispositions: null,
    ticketSeq: 0,
    active: true,
    createdAt: at,
    ...JSON.parse(JSON.stringify(HELPDESK_DEFAULTS)),
  };
  const error = applyOrgInput(org, { ...body, slug: body.slug || org.slug }, { superAdmin: true });
  if (error) return res.status(400).json({ message: error });
  org.id = nextId("orgs");
  db().orgs.push(org);
  require("../services/rbac").ensureRoles(org.id);

  const agent = {
    id: nextId("agents"),
    orgId: org.id,
    name: String(admin.name).trim(),
    employeeId: empId,
    email: admin.email || (isEmail(empId) ? empId : null),
    mobile: admin.mobile || null,
    role: "ADMIN",
    status: 1,
    passwordHash: admin.password ? hashPassword(admin.password) : null,
    createdAt: at,
    identityId: null,
    googleSub: null,
    roleId: null,
    presence: "offline",
    capacity: null,
    skills: [],
    seatType: "full",
    lastSeenAt: null,
  };
  db().agents.push(agent);

  const pipeline = {
    id: nextId("pipelines"),
    orgId: org.id,
    name: "General",
    slug: "general",
    kind: "service",
    category: "Service",
    slaHours: 24,
    active: true,
    sort: 1,
    createdAt: at,
  };
  db().pipelines.push(pipeline);
  orgDispositions(org).forEach((d, i) => db().stages.push(makeStage(pipeline, d, i)));

  save();
  res.status(201).json({ ...orgSettings(org), admin: publicAgent(agent) });
});

router.patch("/orgs/:id", (req, res) => {
  const org = db().orgs.find((o) => String(o.id) === String(req.params.id));
  if (!org) return res.status(404).json({ message: "Organization not found." });
  const error = applyOrgInput(org, req.body || {}, { superAdmin: true });
  if (error) return res.status(400).json({ message: error });
  save();
  res.json(orgSettings(org));
});

module.exports = router;
