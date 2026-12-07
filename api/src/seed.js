// First-run dataset: a super admin and two client orgs, each with its own
// agents, SR funnels (default dispositions) and a handful of tickets. Builds
// plain data with its own id counters (db.js isn't loaded yet when this runs).
const { hashPassword } = require("./auth");
const { DEFAULT_DISPOSITIONS } = require("./model");

// Each demo funnel gets dispositions that fit its work (funnels don't share them).
const D = (name, color, outcome, rules = {}) => ({ name, color, outcome, ...rules });
const FUNNEL_DISPOSITIONS = {
  "Vehicle Issues": [
    D("New", "#6c757d", "open"),
    D("Contacted", "#17a2b8", "open"),
    D("Callback scheduled", "#007bff", "open", { requiresFollowUp: true }),
    D("Mechanic assigned", "#6610f2", "open"),
    D("Awaiting parts", "#fd7e14", "open", { requiresFollowUp: true }),
    D("Vehicle replaced", "#20c997", "won"),
    D("Repaired", "#28a745", "won"),
    D("Not reachable", "#6f42c1", "lost", { requiresReason: true }),
    D("Duplicate / invalid", "#343a40", "closed", { requiresReason: true }),
  ],
  "Payments & Refunds": [
    D("New", "#6c757d", "open"),
    D("Verifying payment", "#17a2b8", "open"),
    D("Awaiting customer", "#fd7e14", "open", { requiresFollowUp: true }),
    D("Refund initiated", "#007bff", "open"),
    D("Escalated to finance", "#dc3545", "open", { requiresReason: true }),
    D("Refund processed", "#28a745", "won"),
    D("Charge explained", "#20c997", "won"),
    D("Refund rejected", "#6f42c1", "lost", { requiresReason: true }),
    D("Duplicate / invalid", "#343a40", "closed", { requiresReason: true }),
  ],
  "New Bookings": [
    D("New", "#6c757d", "open"),
    D("Contacted", "#17a2b8", "open"),
    D("Callback scheduled", "#007bff", "open", { requiresFollowUp: true }),
    D("Documents pending", "#fd7e14", "open", { requiresFollowUp: true }),
    D("Payment pending", "#e83e8c", "open", { requiresFollowUp: true }),
    D("Booking confirmed", "#28a745", "won"),
    D("Customer cancelled", "#dc3545", "lost", { requiresReason: true }),
    D("Not reachable", "#6f42c1", "lost", { requiresReason: true }),
    D("Duplicate / invalid", "#343a40", "closed", { requiresReason: true }),
  ],
  Deliveries: [
    D("New", "#6c757d", "open"),
    D("Driver contacted", "#17a2b8", "open"),
    D("Redelivery scheduled", "#007bff", "open", { requiresFollowUp: true }),
    D("Escalated", "#dc3545", "open", { requiresReason: true }),
    D("Delivered", "#28a745", "won"),
    D("Lost in transit", "#6f42c1", "lost", { requiresReason: true }),
    D("Cancelled by customer", "#343a40", "closed", { requiresReason: true }),
  ],
};

function seedData() {
  const t0 = Date.now();
  const iso = (hoursAgo) => new Date(t0 - hoursAgo * 3600 * 1000).toISOString();
  const seq = { orgs: 0, agents: 0, pipelines: 0, stages: 0, tickets: 0, activities: 0 };
  const id = (table) => ++seq[table];
  const orgs = [];
  const agents = [];
  const pipelines = [];
  const stages = [];
  const tickets = [];
  const activities = [];

  const addAgent = (orgId, a) => {
    const agent = {
      id: id("agents"),
      orgId,
      name: a.name,
      employeeId: a.employeeId,
      email: null,
      mobile: null,
      role: a.role,
      status: 1,
      passwordHash: hashPassword(a.password),
      createdAt: iso(24 * 30),
    };
    agents.push(agent);
    return agent;
  };

  const log = (ticket, type, extra, hoursAgo) =>
    activities.push({
      id: id("activities"),
      ticketId: ticket.id,
      type,
      body: null,
      agentId: null,
      fromStageId: null,
      toStageId: null,
      meta: null,
      ...extra,
      createdAt: iso(hoursAgo),
    });

  // srs[].p and srs[].agent index into this org's funnels and people (0 = its admin).
  const addOrg = (o, people, funnels, srs) => {
    const org = {
      id: id("orgs"),
      name: o.name,
      slug: o.slug,
      codePrefix: o.codePrefix,
      utcOffsetMinutes: o.utcOffsetMinutes,
      brandColor: o.brandColor,
      logoUrl: null,
      defaultDispositions: null,
      ticketSeq: 0,
      active: true,
      createdAt: iso(24 * 30),
    };
    orgs.push(org);
    const staff = people.map((p) => addAgent(org.id, p));

    const orgPipelines = funnels.map((f, i) => {
      const pipeline = {
        id: id("pipelines"),
        orgId: org.id,
        name: f.name,
        slug: f.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
        kind: "service",
        category: f.category || "Service",
        slaHours: f.slaHours,
        active: true,
        sort: i + 1,
        createdAt: iso(24 * 30),
      };
      pipelines.push(pipeline);
      (FUNNEL_DISPOSITIONS[f.name] || DEFAULT_DISPOSITIONS).forEach((d, sort) => {
        stages.push({
          id: id("stages"),
          orgId: org.id,
          pipelineId: pipeline.id,
          name: d.name,
          color: d.color,
          outcome: d.outcome,
          requiresReason: !!d.requiresReason,
          requiresFollowUp: !!d.requiresFollowUp,
          sort,
        });
      });
      return pipeline;
    });

    const stageOf = (pipelineId, name) => stages.find((s) => s.pipelineId === pipelineId && s.name === name);
    srs.forEach((s) => {
      const pipeline = orgPipelines[s.p];
      const stage = stageOf(pipeline.id, s.stage);
      const agentId = s.agent != null ? staff[s.agent].id : null;
      const adminId = staff[0].id;
      const closed = stage.outcome !== "open";
      org.ticketSeq++;
      const ticket = {
        id: id("tickets"),
        orgId: org.id,
        code: `${org.codePrefix}${String(org.ticketSeq).padStart(6, "0")}`,
        title: s.title,
        priority: s.priority || "normal",
        pipelineId: pipeline.id,
        stageId: stage.id,
        outcome: stage.outcome,
        outcomeReason: closed ? s.reason || null : null,
        contactName: s.name,
        contactMobile: s.mobile,
        reference: s.reference || null,
        assignedAgentId: agentId,
        createdById: adminId,
        nextFollowUpAt: s.followUpIn != null ? iso(-s.followUpIn) : null,
        followUpNote: null,
        slaDueAt: new Date(t0 - s.hours * 3600 * 1000 + pipeline.slaHours * 3600 * 1000).toISOString(),
        stageChangedAt: iso(Math.max(0, s.hours - 1)),
        closedAt: closed ? iso(Math.max(0, s.hours - 1)) : null,
        createdAt: iso(s.hours),
        updatedAt: iso(Math.max(0, s.hours - 1)),
      };
      tickets.push(ticket);
      const entry = stageOf(pipeline.id, "New");
      log(ticket, "created", { agentId: adminId, toStageId: entry.id }, s.hours);
      if (agentId) log(ticket, "assigned", { agentId: adminId, meta: { from: null, to: agentId } }, s.hours);
      if (stage.id !== entry.id) {
        log(ticket, "stage_changed", { agentId: agentId || adminId, fromStageId: entry.id, toStageId: stage.id, body: s.reason || null }, Math.max(0, s.hours - 1));
      }
    });
  };

  // Platform owner: no org, manages all of them.
  addAgent(null, { name: "Super Admin", employeeId: "SUPER001", role: "SUPER_ADMIN", password: "super123" });

  addOrg(
    { name: "Demo Rentals", slug: "demo", codePrefix: "SR", utcOffsetMinutes: 330, brandColor: "#4e44d8" },
    [
      { name: "Admin", employeeId: "ADMIN001", role: "ADMIN", password: "admin123" },
      { name: "Priya Sharma", employeeId: "AGENT001", role: "AGENT", password: "agent123" },
      { name: "Arjun Rao", employeeId: "AGENT002", role: "AGENT", password: "agent123" },
    ],
    [
      { name: "Vehicle Issues", slaHours: 24 },
      { name: "Payments & Refunds", slaHours: 48 },
      { name: "New Bookings", category: "Booking", slaHours: 4 },
    ],
    [
      { p: 0, title: "Brake noise on Activa", name: "Rahul Verma", mobile: "9876500001", stage: "New", agent: null, hours: 2 },
      { p: 0, title: "Flat tyre near Koramangala", name: "Sneha K", mobile: "9876500002", stage: "Contacted", agent: 1, hours: 5, priority: "high" },
      { p: 0, title: "Helmet not provided at pickup", name: "Imran Ali", mobile: "9876500003", stage: "Callback scheduled", agent: 2, hours: 30, followUpIn: -1 },
      { p: 0, title: "Engine won't start after refuel", name: "Vikram P", mobile: "9876500006", stage: "Mechanic assigned", agent: 1, hours: 12, priority: "urgent" },
      { p: 1, title: "Refund not received for cancelled booking", name: "Deepa N", mobile: "9876500004", stage: "Awaiting customer", agent: 1, hours: 50, followUpIn: 3 },
      { p: 1, title: "UPI payment debited but booking failed", name: "Rahul Verma", mobile: "9876500001", stage: "Refund initiated", agent: 1, hours: 8 },
      // New Bookings: confirm fresh bookings (documents, payment) before pickup.
      { p: 2, title: "New booking: Activa 6G for 3 days from Koramangala", name: "Ananya Rao", mobile: "9876500011", reference: "BK10452", stage: "New", agent: null, hours: 1 },
      { p: 2, title: "Driving licence not uploaded before pickup", name: "Rohan Mehta", mobile: "9876500012", reference: "BK10421", stage: "Documents pending", agent: 1, hours: 6, followUpIn: 2 },
      { p: 2, title: "Weekend Royal Enfield booking, payment link sent", name: "Farhan Q", mobile: "9876500013", reference: "BK10433", stage: "Payment pending", agent: 2, hours: 20, priority: "high", followUpIn: -1 },
      { p: 2, title: "Monthly rental enquiry for Ather 450X", name: "Meera Iyer", mobile: "9876500014", stage: "Callback scheduled", agent: 1, hours: 26, followUpIn: 20 },
      { p: 2, title: "Airport pickup booking confirmed", name: "Sanjay Gupta", mobile: "9876500015", reference: "BK10398", stage: "Booking confirmed", agent: 2, hours: 48, reason: "Documents verified, paid in full" },
      { p: 2, title: "Customer found a cheaper option", name: "Neha Sharma", mobile: "9876500016", reference: "BK10377", stage: "Customer cancelled", agent: 1, hours: 70, reason: "Chose another provider" },
      { p: 1, title: "Charged twice for extension", name: "Karthik S", mobile: "9876500005", stage: "Refund processed", agent: 2, hours: 72, reason: "Duplicate charge reversed" },
    ]
  );

  // A second client: its own IDs (ADMIN001 again), prefix, timezone and colour.
  addOrg(
    { name: "Northwind Logistics", slug: "northwind", codePrefix: "NW", utcOffsetMinutes: 240, brandColor: "#0f766e" },
    [
      { name: "Northwind Admin", employeeId: "ADMIN001", role: "ADMIN", password: "admin123" },
      { name: "Sam Lee", employeeId: "AGENT001", role: "AGENT", password: "agent123" },
    ],
    [{ name: "Deliveries", slaHours: 12 }],
    [
      { p: 0, title: "Parcel marked delivered but not received", name: "Omar H", mobile: "9876511001", stage: "New", agent: null, hours: 3 },
      { p: 0, title: "Driver asked for extra cash", name: "Lina M", mobile: "9876511002", stage: "Escalated", agent: 1, hours: 20, priority: "urgent", reason: "Complaint against driver" },
    ]
  );

  return { seq, orgs, agents, pipelines, stages, tickets, activities, apiClients: [] };
}

module.exports = { seedData };
