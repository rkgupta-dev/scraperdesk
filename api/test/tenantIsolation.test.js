// Tenant isolation (PRD non-functional requirement): every route that takes
// an id or a code, called by one org's admin with another org's id, must not
// see or change it. Demo Rentals' admin attacks Northwind's rows.
const test = require("node:test");
const assert = require("node:assert");
const { start } = require("./helpers");

let h;
let demo;
let nw;
let other; // Northwind's ids

test.before(async () => {
  h = await start();
  demo = await h.login("ADMIN001", "admin123", "demo");
  nw = await h.login("ADMIN001", "admin123", "northwind");
  const { db } = require("../src/db");
  const d = db();
  const nwOrg = d.orgs.find((o) => o.slug === "northwind");
  const of = (table) => d[table].find((r) => r.orgId === nwOrg.id);
  const ticket = of("tickets");
  // Northwind needs one of everything for the CRUD routes.
  for (const [path, body] of [
    ["/desk/macros", { name: "NW macro", body: "hi" }],
    ["/desk/views", { name: "NW view", shared: true, filters: {} }],
    ["/desk/custom-fields", { label: "NW field" }],
    ["/desk/triggers", { name: "NW rule", event: "created", conditions: [], actions: [{ type: "tag_add", value: "x" }] }],
  ]) {
    const r = await h.call("POST", path, { token: nw, body });
    assert.strictEqual(r.status, 201, `${path}: ${JSON.stringify(r.body)}`);
  }
  const att = await fetch(`${h.base}/crm/tickets/${ticket.code}/attachments?filename=a.pdf`, { method: "POST", headers: { Authorization: `Bearer ${nw}`, "Content-Type": "application/octet-stream" }, body: Buffer.from("%PDF-1.4 x") });
  assert.strictEqual(att.status, 201);
  other = {
    ticket: ticket.code,
    // Northwind's code, also tried as Demo's prefix (codes are per org).
    agent: of("agents").id,
    pipeline: of("pipelines").id,
    stage: of("stages").id,
    team: of("teams").id,
    role: d.roles.find((r) => r.orgId === nwOrg.id && !r.system) ? null : d.roles.find((r) => r.orgId === nwOrg.id && r.system === "agent").id,
    hours: of("businessHours").id,
    sla: of("slaPolicies").id,
    macro: of("macros").id,
    trigger: of("triggers").id,
    view: of("views").id,
    field: of("customFields").id,
    attachment: (await att.json()).id,
    mobile: ticket.contactMobile,
  };
});

test.after(() => h && h.close());

const notFound = (r, what) => assert.ok([400, 403, 404].includes(r.status), `${what} answered ${r.status}: ${JSON.stringify(r.body).slice(0, 200)}`);

test("SR routes don't reach another org's SR", async () => {
  const c = other.ticket;
  const calls = [
    ["GET", `/crm/tickets/${c}`],
    ["PATCH", `/crm/tickets/${c}`, { title: "hacked" }],
    ["PATCH", `/crm/tickets/${c}/stage`, { stageId: other.stage }],
    ["PATCH", `/crm/tickets/${c}/assign`, { agentId: null }],
    ["PATCH", `/crm/tickets/${c}/status`, { status: "solved" }],
    ["POST", `/crm/tickets/${c}/comments`, { body: "x" }],
    ["POST", `/crm/tickets/${c}/notes`, { body: "x" }],
    ["POST", `/crm/tickets/${c}/replies`, { body: "x" }],
    ["GET", `/crm/tickets/${c}/conversation`],
    ["POST", `/crm/tickets/${c}/view`, {}],
    ["POST", `/crm/tickets/${c}/merge`, { into: c }],
    ["POST", `/crm/tickets/${c}/split`, { text: "x" }],
    ["POST", `/crm/tickets/${c}/macros/${other.macro}`, {}],
    ["POST", `/crm/tickets/${c}/ai/summary`, {}],
    ["GET", `/crm/tickets/${c}/attachments`],
    ["POST", `/crm/tickets/${c}/actions/1`, {}],
    ["DELETE", `/crm/tickets/${c}`],
  ];
  for (const [method, url, body] of calls) notFound(await h.call(method, url, { token: demo, body }), `${method} ${url}`);
  const bulk = await h.call("POST", "/crm/tickets/bulk", { token: demo, body: { codes: [c], action: "close" } });
  assert.strictEqual(bulk.body.updated, 0);
  // Untouched.
  const mine = await h.call("GET", `/crm/tickets/${c}`, { token: nw });
  assert.strictEqual(mine.status, 200);
  assert.notStrictEqual(mine.body.title, "hacked");
  assert.notStrictEqual(mine.body.status, "solved");
});

test("lists, search and customers stay in the org", async () => {
  const list = await h.call("GET", "/crm/tickets?outcome=all&limit=200", { token: demo });
  assert.ok(list.body.tickets.every((t) => !t.code.startsWith("NW")));
  const search = await h.call("GET", `/crm/tickets?outcome=all&q=${other.mobile}`, { token: demo });
  assert.strictEqual(search.body.total, 0);
  const customer = await h.call("GET", `/crm/customers?mobile=${other.mobile}`, { token: demo });
  assert.strictEqual(customer.body.tickets.length, 0);
  const erase = await h.call("DELETE", `/crm/customers?mobile=${other.mobile}`, { token: demo });
  assert.strictEqual(erase.body.deleted, 0);
  const csv = await fetch(`${h.base}/crm/tickets/export.csv?outcome=all`, { headers: { Authorization: `Bearer ${demo}` } });
  assert.ok(!(await csv.text()).includes("NW0"));
  const att = await h.call("GET", `/crm/attachments/${other.attachment}`, { token: demo });
  notFound(att, "attachment");
});

test("settings collections don't reach another org's rows", async () => {
  const rows = [
    ["teams", other.team, { name: "x" }],
    ["business-hours", other.hours, { name: "x" }],
    ["sla-policies", other.sla, { name: "x" }],
    ["macros", other.macro, { name: "x" }],
    ["triggers", other.trigger, { name: "x" }],
    ["views", other.view, { name: "x" }],
    ["custom-fields", other.field, { label: "x" }],
  ];
  if (other.role) rows.push(["roles", other.role, { name: "x" }]);
  for (const [path, id, body] of rows) {
    notFound(await h.call("PATCH", `/desk/${path}/${id}`, { token: demo, body }), `PATCH ${path}`);
    notFound(await h.call("DELETE", `/desk/${path}/${id}`, { token: demo }), `DELETE ${path}`);
    const list = await h.call("GET", `/desk/${path}`, { token: demo });
    const key = Object.keys(list.body)[0];
    assert.ok(!list.body[key].some((r) => r.id === id), `${path} list leaks`);
  }
});

test("agents, funnels and assignment don't cross orgs", async () => {
  notFound(await h.call("PATCH", `/outreach/agents/${other.agent}`, { token: demo, body: { name: "x" } }), "agent patch");
  const agents = await h.call("GET", "/outreach/agents", { token: demo });
  assert.ok(!agents.body.agents.some((a) => a.id === other.agent));
  notFound(await h.call("PATCH", `/crm/stages/${other.stage}`, { token: demo, body: { name: "x" } }), "stage patch");
  notFound(await h.call("PATCH", `/crm/pipelines/${other.pipeline}`, { token: demo, body: { name: "x" } }), "pipeline patch");
  // A demo SR can't be given to a Northwind agent, put in its team, or use its funnel.
  const list = await h.call("GET", "/crm/tickets?limit=1", { token: demo });
  const code = list.body.tickets[0].code;
  notFound(await h.call("PATCH", `/crm/tickets/${code}/assign`, { token: demo, body: { agentId: other.agent } }), "assign to other org's agent");
  notFound(await h.call("PATCH", `/crm/tickets/${code}`, { token: demo, body: { teamId: other.team } }), "other org's team");
  notFound(await h.call("POST", "/crm/tickets", { token: demo, body: { pipeline: other.pipeline, title: "x", contactMobile: "9876543210" } }), "other org's funnel");
  notFound(await h.call("POST", "/desk/teams", { token: demo, body: { name: "x", memberIds: [other.agent] } }), "team with other org's agent");
});

test("events and inbound email need the org's own secret", async () => {
  const r = await h.call("POST", "/integrations/scraperai/northwind/events", { body: { id: "e", type: "handover", data: {} }, headers: { "X-ScraperAI-Signature": "sha256=00" } });
  assert.ok([401, 404].includes(r.status));
  const e = await h.call("POST", "/integrations/email/northwind/wrongkey", { body: { From: "a@b.co", Subject: "x" } });
  assert.strictEqual(e.status, 404);
});
