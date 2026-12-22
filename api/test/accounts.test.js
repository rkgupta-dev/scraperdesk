// Google sign-in and one email in several organizations (services/accounts.js).
const test = require("node:test");
const assert = require("node:assert");
process.env.GOOGLE_CLIENT_ID = "test-client";
const { start } = require("./helpers");
const google = require("../src/services/google");

let h;
let demo;
let nw;
const EMAIL = "asha@example.com";
// Google itself is stubbed: the credential is the payload.
google.verifyCredential = async (c) => {
  if (c === "forged") throw new Error("bad signature");
  return JSON.parse(c);
};
const cred = (sub, email, emailVerified = true) => JSON.stringify({ sub, email, emailVerified, name: "" });
const viaGoogle = (...a) => h.call("POST", "/auth/google", { body: { credential: cred(...a) } });
const password = (employeeId, pw, org) => h.call("POST", "/profile/agent/v2/login", { body: { employeeId, password: pw, org } });
const add = (token, body) => h.call("POST", "/outreach/agents", { token, body: { name: "Asha", ...body } });
const accountsOf = async (token) => (await h.call("GET", "/auth/accounts", { token })).body.accounts;

test.before(async () => {
  h = await start();
  demo = await h.login("ADMIN001", "admin123", "demo");
  nw = await h.login("ADMIN001", "admin123", "northwind");
  assert.strictEqual((await add(demo, { employeeId: EMAIL, password: "demo-pass" })).status, 201);
  assert.strictEqual((await add(nw, { employeeId: "Asha@Example.com", password: "nw-pass" })).status, 201);
});
test.after(() => h && h.close());

test("an email once per org; a username once anywhere", async () => {
  assert.strictEqual((await add(demo, { employeeId: EMAIL, password: "another" })).status, 409);
  assert.strictEqual((await add(demo, { employeeId: "asha", password: "secret1" })).status, 201);
  assert.strictEqual((await add(nw, { employeeId: "asha", password: "secret1" })).status, 409);
});

test("a password opens only the orgs it belongs to, and can't switch to the others", async () => {
  const r = await password(EMAIL, "nw-pass");
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.userData.org.slug, "northwind");
  const { token } = r.body.userData;
  assert.strictEqual((await accountsOf(token)).length, 1);
  const demoAgent = (await password(EMAIL, "demo-pass")).body.userData.id;
  assert.strictEqual((await h.call("POST", "/auth/switch", { token, body: { agentId: demoAgent } })).status, 403);
});

test("the same password in two orgs: choose one, then switch", async () => {
  const r = await password("ADMIN001", "admin123");
  assert.strictEqual(r.body.choose, true);
  assert.strictEqual(r.body.userData, undefined);
  assert.strictEqual(r.body.accounts.length, 2);
  const [a, b] = r.body.accounts;
  const { selectionToken } = r.body;
  assert.strictEqual((await h.call("GET", "/orgs/current", { token: selectionToken })).status, 401, "a selection token is no session");
  assert.strictEqual((await h.call("POST", "/auth/select", { body: { selectionToken, agentId: 1 } })).status, 403);
  const s = await h.call("POST", "/auth/select", { body: { selectionToken, agentId: a.agentId } });
  assert.strictEqual(s.body.userData.orgId, a.orgId);
  const w = await h.call("POST", "/auth/switch", { token: s.body.userData.token, body: { agentId: b.agentId } });
  assert.strictEqual(w.body.userData.orgId, b.orgId);
  assert.strictEqual((await h.call("GET", "/orgs/current", { token: w.body.userData.token })).body.id, b.orgId);
  assert.strictEqual((await accountsOf(w.body.userData.token)).length, 2);
  assert.strictEqual((await h.call("POST", "/auth/select", { body: { selectionToken: s.body.userData.token, agentId: b.agentId } })).status, 401, "a session is no selection token");
});

test("Google opens every org with that email, linked to that Google account only", async () => {
  const r = await viaGoogle("g-asha", EMAIL);
  assert.strictEqual(r.body.choose, true);
  assert.strictEqual(r.body.accounts.length, 2);
  let token;
  for (const a of r.body.accounts) {
    const s = await h.call("POST", "/auth/select", { body: { selectionToken: r.body.selectionToken, agentId: a.agentId } });
    assert.strictEqual(s.status, 200);
    assert.strictEqual(s.body.userData.googleLinked, true);
    assert.strictEqual(s.body.userData.googleSub, undefined);
    token = s.body.userData.token;
  }
  assert.strictEqual((await viaGoogle("g-other", EMAIL)).status, 404, "another Google account with the same address");
  assert.strictEqual((await accountsOf(token)).length, 2);
  // Deactivated in one org: that org goes, the other stays.
  const off = r.body.accounts.find((a) => a.orgName !== "Northwind Logistics" && a.orgId !== undefined);
  const owner = [demo, nw];
  let done = false;
  for (const t of owner) if ((await h.call("PATCH", `/outreach/agents/${off.agentId}`, { token: t, body: { status: 0 } })).status === 200) done = true;
  assert.ok(done);
  assert.strictEqual((await viaGoogle("g-asha", EMAIL)).body.userData.orgId, r.body.accounts.find((a) => a !== off).orgId);
});

test("Google refusals: forged, unverified, unknown email, missing", async () => {
  assert.strictEqual((await h.call("POST", "/auth/google", { body: { credential: "forged" } })).status, 401);
  assert.strictEqual((await viaGoogle("g-x", "ravi@example.com", false)).status, 401);
  assert.strictEqual((await viaGoogle("g-x", "nobody@example.com")).status, 404);
  assert.strictEqual((await h.call("POST", "/auth/google", { body: {} })).status, 400);
});

test("Google-only accounts: no password needed, none works; changing the email unlinks", async () => {
  assert.strictEqual((await add(demo, { employeeId: "ravi" })).status, 400, "a username still needs a password");
  assert.strictEqual((await add(demo, { employeeId: "ravi@example.com" })).status, 201);
  assert.strictEqual((await password("ravi@example.com", "")).status, 401);
  assert.strictEqual((await viaGoogle("g-ravi", "ravi@example.com")).status, 200);
  const m = await add(demo, { employeeId: "meena", password: "secret1", email: "meena@example.com" });
  assert.strictEqual((await viaGoogle("g-meena", "meena@example.com")).status, 200);
  await h.call("PATCH", `/outreach/agents/${m.body.id}`, { token: demo, body: { email: "new@example.com" } });
  assert.strictEqual((await viaGoogle("g-meena", "meena@example.com")).status, 404);
});

test("a new org's admin can be someone already in another org", async () => {
  const sa = (await password("SUPER001", "super123")).body.userData.token;
  const org = await h.call("POST", "/orgs", { token: sa, body: { name: "Third", admin: { name: "Ravi", employeeId: "ravi@example.com" } } });
  assert.strictEqual(org.status, 201, JSON.stringify(org.body));
  assert.strictEqual((await viaGoogle("g-ravi", "ravi@example.com")).body.accounts.length, 2);
});

test("an org's icon is saved, shown and validated", async () => {
  const icon = "https://example.com/icon.png";
  assert.strictEqual((await h.call("PATCH", "/orgs/current", { token: demo, body: { iconUrl: icon } })).body.iconUrl, icon);
  assert.strictEqual((await h.call("GET", "/orgs/public/demo")).body.iconUrl, icon);
  assert.strictEqual((await h.call("PATCH", "/orgs/current", { token: demo, body: { iconUrl: "javascript:x" } })).status, 400);
  assert.strictEqual((await h.call("PATCH", "/orgs/current", { token: demo, body: { iconUrl: "" } })).body.iconUrl, null);
});

test("logo corners: rounded by default, saved, validated", async () => {
  assert.strictEqual((await h.call("GET", "/orgs/current", { token: demo })).body.logoShape, "rounded");
  assert.strictEqual((await h.call("PATCH", "/orgs/current", { token: demo, body: { logoShape: "circle" } })).body.logoShape, "circle");
  assert.strictEqual((await h.call("PATCH", "/orgs/current", { token: demo, body: { logoShape: "star" } })).status, 400);
});
