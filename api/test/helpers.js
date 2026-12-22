// Starts the app on a fresh seeded data file in a temp directory and gives
// a tiny HTTP client. Each test file gets its own process (node --test).
const fs = require("fs");
const os = require("os");
const path = require("path");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scraperdesk-test-"));
process.env.DB_FILE = path.join(dir, "db.json");
process.env.UPLOAD_DIR = path.join(dir, "uploads");
delete process.env.SQL_HOST;

async function start() {
  const { init } = require("../src/db");
  await init();
  const app = require("../src/app");
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;

  async function call(method, url, { token, body, headers = {} } = {}) {
    const res = await fetch(base + url, {
      method,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch (e) {
      json = text;
    }
    return { status: res.status, body: json };
  }

  async function login(employeeId, password, org) {
    const r = await call("POST", "/profile/agent/v2/login", { body: { employeeId, password, org } });
    if (r.status !== 200) throw new Error(`login ${employeeId}@${org}: ${r.status} ${JSON.stringify(r.body)}`);
    return r.body.userData.token;
  }

  return { base, call, login, close: () => new Promise((r) => server.close(r)), dir };
}

module.exports = { start };
