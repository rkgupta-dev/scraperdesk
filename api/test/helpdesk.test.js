// The helpdesk rules: status vs disposition, reopen and follow-up, roles, seats, bulk, macros.
const test = require("node:test");
const assert = require("node:assert");
const { start } = require("./helpers");

let h;
let admin;
test.before(async () => {
  h = await start();
  admin = await h.login("ADMIN001", "admin123", "demo");
});
test.after(() => h && h.close());

async function newTicket(extra = {}) {
  const r = await h.call("POST", "/crm/tickets", { token: admin, body: { pipeline: "vehicle-issues", title: "Test SR", contactMobile: `98${Math.floor(10000000 + Math.random() * 89999999)}`, ...extra } });
  assert.strictEqual(r.status, 201, JSON.stringify(r.body));
  return r.body;
}

test("a closing disposition solves the SR; reopening opens it", async () => {
  const t = await newTicket();
  const full = await h.call("GET", `/crm/tickets/${t.code}`, { token: admin });
  const pipeline = (await h.call("GET", "/crm/pipelines", { token: admin })).body.find((p) => p.id === full.body.pipelineId);
  const won = pipeline.stages.find((s) => s.outcome === "won");
  const open = pipeline.stages.find((s) => s.outcome === "open" && s.id !== full.body.stageId && !s.requiresFollowUp && !s.requiresReason);
  const r1 = await h.call("PATCH", `/crm/tickets/${t.code}/stage`, { token: admin, body: { stageId: won.id } });
  assert.strictEqual(r1.body.status, "solved");
  const r2 = await h.call("PATCH", `/crm/tickets/${t.code}/stage`, { token: admin, body: { stageId: open.id } });
  assert.strictEqual(r2.body.status, "open");
});

test("closed never reopens by status", async () => {
  const t = await newTicket();
  await h.call("PATCH", `/crm/tickets/${t.code}/status`, { token: admin, body: { status: "closed" } });
  const r = await h.call("PATCH", `/crm/tickets/${t.code}/status`, { token: admin, body: { status: "open" } });
  assert.strictEqual(r.status, 400);
});

test("one active SR per number per funnel, but a solved one doesn't block", async () => {
  const t = await newTicket();
  const dup = await h.call("POST", "/crm/tickets", { token: admin, body: { pipeline: "vehicle-issues", title: "Again", contactMobile: t.contactMobile } });
  assert.strictEqual(dup.status, 409);
  assert.strictEqual(dup.body.code, t.code);
  await h.call("PATCH", `/crm/tickets/${t.code}/status`, { token: admin, body: { status: "solved" } });
  await newTicket({ contactMobile: t.contactMobile });
});

test("email-only SRs are allowed", async () => {
  const t = await newTicket({ contactMobile: undefined, contactEmail: "Someone@Example.com", channel: "email" });
  assert.strictEqual(t.contactEmail, "someone@example.com");
});

test("required fields block solving", async () => {
  const f = await h.call("POST", "/desk/custom-fields", { token: admin, body: { label: "Invoice no", requiredOnSolve: true } });
  const t = await newTicket();
  const r = await h.call("PATCH", `/crm/tickets/${t.code}/status`, { token: admin, body: { status: "solved" } });
  assert.strictEqual(r.status, 400);
  await h.call("PATCH", `/crm/tickets/${t.code}`, { token: admin, body: { customFields: { invoice_no: "INV1" } } });
  const ok = await h.call("PATCH", `/crm/tickets/${t.code}/status`, { token: admin, body: { status: "solved" } });
  assert.strictEqual(ok.status, 200);
  await h.call("DELETE", `/desk/custom-fields/${f.body.id}`, { token: admin });
});

test("a light seat can note but not reply, and seats are enforced", async () => {
  const create = await h.call("POST", "/outreach/agents", { token: admin, body: { name: "Finance", employeeId: "finance@demo.test", password: "secret1", seatType: "light" } });
  assert.strictEqual(create.status, 201, JSON.stringify(create.body));
  const light = await h.login("finance@demo.test", "secret1");
  const t = await newTicket();
  assert.strictEqual((await h.call("POST", `/crm/tickets/${t.code}/notes`, { token: light, body: { body: "checked" } })).status, 201);
  assert.strictEqual((await h.call("POST", `/crm/tickets/${t.code}/replies`, { token: light, body: { body: "hi" } })).status, 403);
  // Plan with no free seats.
  const { db } = require("../src/db");
  const org = db().orgs.find((o) => o.slug === "demo");
  const was = org.plan;
  org.plan = { seats: 1, lightSeats: 1 };
  const r = await h.call("POST", "/outreach/agents", { token: admin, body: { name: "X", employeeId: "x@demo.test", password: "secret1" } });
  assert.strictEqual(r.status, 402);
  org.plan = was;
});

test("a custom role without read_all sees only its own and unassigned SRs", async () => {
  const role = await h.call("POST", "/desk/roles", { token: admin, body: { name: "Own only", permissions: ["ticket:reply", "ticket:note", "ticket:update"] } });
  const agent = await h.call("POST", "/outreach/agents", { token: admin, body: { name: "Scoped", employeeId: "scoped@demo.test", password: "secret1", roleId: role.body.id } });
  assert.strictEqual(agent.status, 201);
  const token = await h.login("scoped@demo.test", "secret1");
  const list = await h.call("GET", "/crm/tickets?outcome=all&limit=200", { token });
  assert.ok(list.body.tickets.every((t) => !t.assignedAgentId || t.assignedAgentId === agent.body.id));
  const other = (await h.call("GET", "/crm/tickets?assignee=" + 3 + "&outcome=all", { token: admin })).body.tickets[0];
  if (other) assert.strictEqual((await h.call("GET", `/crm/tickets/${other.code}`, { token })).status, 404);
  assert.strictEqual((await h.call("GET", "/crm/reports/live", { token })).status, 403);
});

test("bulk and macros", async () => {
  const a = await newTicket();
  const b = await newTicket();
  const bulk = await h.call("POST", "/crm/tickets/bulk", { token: admin, body: { codes: [a.code, b.code], action: "tags_add", value: ["vip"] } });
  assert.strictEqual(bulk.body.updated, 2);
  const macros = (await h.call("GET", "/desk/macros", { token: admin })).body.macros;
  const m = macros.find((x) => x.name === "Refund initiated");
  const applied = await h.call("POST", `/crm/tickets/${a.code}/macros/${m.id}`, { token: admin, body: {} });
  assert.ok(applied.body.body.includes(a.code));
  assert.strictEqual(applied.body.status, "pending");
  assert.ok(applied.body.ticket.tags.includes("refund"));
});
