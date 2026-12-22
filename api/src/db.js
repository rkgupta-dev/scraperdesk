// The whole dataset lives in memory; routes read and change it directly and
// then call save(). Where it's kept:
//  - a JSON file (default; DB_FILE or data/db.json), written atomically
//    (tmp + rename) on every save. Local development.
//  - MySQL when SQL_HOST is set (SQL_PORT, SQL_USER, SQL_PASSWORD,
//    SQL_DATABASE): one table per collection (store/mysql.js). save() writes
//    the rows that changed, in the background, one write at a time; a failed
//    write is retried until it works, and close() waits for the last one.
// Single process either way: the in-memory copy is the source of truth.
const fs = require("fs");
const path = require("path");

const DB_FILE = process.env.DB_FILE || path.join(__dirname, "..", "data", "db.json");
const SQL = process.env.SQL_HOST
  ? {
      host: process.env.SQL_HOST,
      port: Number(process.env.SQL_PORT) || 3306,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DATABASE,
    }
  : null;
if (SQL && !SQL.database) throw new Error("SQL_DATABASE must be set with SQL_HOST");

let data = null;
let store = null; // MySQL store, when SQL is set

// Required lazily: seed.js needs auth.js, which needs this module.
const seed = () => require("./seed").seedData();

function loadFile() {
  if (fs.existsSync(DB_FILE)) {
    data = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    if (migrate(data)) writeFile();
  } else {
    data = seed();
    migrate(data);
    require("./seed").seedHelpdesk();
    writeFile();
  }
  return data;
}

function writeFile() {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

// Call once before using db(). With MySQL: loads every table; an empty
// database is filled from DB_FILE when that exists (moving from the JSON
// file), else from the seed.
async function init() {
  if (data) return data;
  if (!SQL) return loadFile();
  store = store || require("./store/mysql").createMysqlStore(SQL);
  const loaded = await store.load();
  if (loaded) {
    data = loaded;
    if (migrate(data)) await save();
  } else if (fs.existsSync(DB_FILE)) {
    data = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    migrate(data);
    await save();
    console.log(`Imported ${DB_FILE} into ${store.describe} (the file is left as it was).`);
  } else {
    data = seed();
    migrate(data);
    require("./seed").seedHelpdesk();
    await save();
    console.log(`Seeded ${store.describe}.`);
  }
  return data;
}

// Backfills for older data files. Returns true when anything changed.
function migrate(d) {
  let changed = false;
  if (!Array.isArray(d.orgs)) changed = migrateToOrgs(d) || changed;
  if (!Array.isArray(d.apiClients)) {
    d.apiClients = [];
    changed = true;
  }
  changed = migrateHelpdesk(d) || changed;
  return changed;
}

// Helpdesk collections (teams, SLAs, roles, …) and the fields they added to
// orgs, agents and tickets. Every new collection is listed here.
const HELPDESK_COLLECTIONS = [
  "teams",
  "roles",
  "businessHours",
  "slaPolicies",
  "macros",
  "triggers",
  "views",
  "customFields",
  "eventLog",
  "notifications",
  "auditLog",
  "attachments",
  "botCsat",
  "conversationStats",
];

function migrateHelpdesk(d) {
  let changed = false;
  const { HELPDESK_DEFAULTS } = require("./model");
  const set = (row, key, value) => {
    if (row[key] === undefined) {
      row[key] = typeof value === "function" ? value(row) : value;
      changed = true;
    }
  };
  HELPDESK_COLLECTIONS.forEach((c) => {
    if (!Array.isArray(d[c])) {
      d[c] = [];
      changed = true;
    }
  });
  d.orgs.forEach((o) => {
    set(o, "iconUrl", null);
    set(o, "logoShape", "rounded");
  });
  d.orgs.forEach((o) => Object.entries(HELPDESK_DEFAULTS).forEach(([k, v]) => set(o, k, JSON.parse(JSON.stringify(v)))));
  d.agents.forEach((a) => {
    set(a, "identityId", null);
    set(a, "googleSub", null);
    set(a, "roleId", null);
    set(a, "presence", "offline");
    set(a, "capacity", null);
    set(a, "skills", []);
    set(a, "seatType", "full");
    set(a, "lastSeenAt", null);
  });
  d.tickets.forEach((t) => {
    // A closed disposition already solved the SR; an open one is open, or new if nobody has it yet.
    set(t, "status", (r) => (r.outcome !== "open" ? "solved" : r.assignedAgentId ? "open" : "new"));
    set(t, "solvedAt", (r) => (r.outcome !== "open" ? r.closedAt || r.updatedAt : null));
    set(t, "statusChangedAt", (r) => r.stageChangedAt || r.createdAt);
    set(t, "closedStatusAt", null);
    set(t, "channel", (r) => (r.createdByApiClientId ? "api" : "manual"));
    set(t, "contactEmail", null);
    set(t, "teamId", null);
    set(t, "tags", []);
    set(t, "customFields", {});
    set(t, "conversationRef", null);
    set(t, "sla", null);
    set(t, "firstRespondedAt", null);
    set(t, "lastCustomerMessageAt", null);
    set(t, "lastAgentReplyAt", null);
    set(t, "csat", null);
    set(t, "mergedInto", null);
    set(t, "parentId", null);
    set(t, "followUpOf", null);
    set(t, "snoozedUntil", null);
    set(t, "aiSummary", null);
    set(t, "language", null);
    set(t, "automationsFired", {});
  });
  (d.activities || []).forEach((a) => set(a, "visibility", "internal"));
  // Built-in roles per org (rbac.js needs db() to be this dataset, which it is by now).
  const { ensureRoles } = require("./services/rbac");
  d.orgs.forEach((o) => {
    if (ensureRoles(o.id)) changed = true;
  });
  return changed;
}

// Data from before multi-tenancy has no orgs: put everything into one
// "Default" org that keeps the SR prefix, IST and the existing codes.
function migrateToOrgs(d) {
  const lastCode = d.tickets.reduce((max, t) => Math.max(max, Number(String(t.code).replace(/\D/g, "")) || 0), 0);
  d.orgs = [
    {
      id: 1,
      name: "Default",
      slug: "default",
      codePrefix: "SR",
      utcOffsetMinutes: 330,
      brandColor: "#4176e6",
      logoUrl: null,
      defaultDispositions: null,
      ticketSeq: lastCode,
      active: true,
      createdAt: now(),
    },
  ];
  d.seq.orgs = 1;
  ["agents", "pipelines", "stages", "tickets"].forEach((table) =>
    d[table].forEach((row) => {
      if (row.orgId === undefined) row.orgId = 1;
    })
  );
  console.log(`Migrated ${DB_FILE} to multi-org: existing data is in org "default".`);
  console.log("Create a super admin with: npm run superadmin -- <employeeId> <password>");
  return true;
}

function db() {
  if (data) return data;
  if (SQL) throw new Error("db() before init(): await init() first");
  return loadFile();
}

// MySQL writes: one at a time; a save() during a write is picked up by the
// next one. Each save() resolves once its changes are in the database.
let writing = null;
let again = false;
let waiters = [];
let failures = 0;
let lastError = null;

function save() {
  if (!SQL) {
    writeFile();
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waiters.push(resolve);
    if (writing) again = true;
    else writing = runWrites();
  });
}

async function runWrites() {
  for (;;) {
    again = false;
    const done = waiters;
    waiters = [];
    try {
      await store.write(data);
      failures = 0;
      lastError = null;
      done.forEach((resolve) => resolve());
    } catch (err) {
      failures++;
      lastError = err.message;
      waiters = done.concat(waiters);
      const wait = Math.min(30000, 1000 * 2 ** Math.min(failures - 1, 5));
      console.error(`MySQL write failed (${failures}x, retrying in ${wait / 1000}s): ${err.message}`);
      await new Promise((r) => setTimeout(r, wait));
      again = true;
    }
    if (!again && !waiters.length) break;
  }
  writing = null;
}

// Waits for pending writes and closes the connection.
async function close() {
  if (!SQL) return;
  while (writing) await writing;
  if (store) await store.end();
}

// Empties the database (MySQL) or deletes the file, so init() seeds again.
async function wipe() {
  data = null;
  if (!SQL) {
    if (fs.existsSync(DB_FILE)) fs.unlinkSync(DB_FILE);
    return;
  }
  store = store || require("./store/mysql").createMysqlStore(SQL);
  await store.clear();
}

const storage = () => (SQL ? { kind: "mysql", where: `${SQL.host}/${SQL.database}`, writing: !!writing, failures, lastError } : { kind: "file", where: DB_FILE });

function nextId(table) {
  const seq = db().seq;
  seq[table] = (seq[table] || 0) + 1;
  return seq[table];
}

function now() {
  return new Date().toISOString();
}

module.exports = { db, init, save, close, wipe, storage, nextId, now, DB_FILE };
