// Tiny JSON-file store: the whole dataset lives in memory and is written back
// (atomically, tmp + rename) after every change. Fine for one process and a
// few thousand tickets; swap for MariaDB when this outgrows it.
const fs = require("fs");
const path = require("path");

const DB_FILE = process.env.DB_FILE || path.join(__dirname, "..", "data", "db.json");

let data = null;

function load() {
  if (fs.existsSync(DB_FILE)) {
    data = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    if (migrate(data)) save();
  } else {
    // Required lazily: seed.js needs auth.js, which needs this module.
    data = require("./seed").seedData();
    save();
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
      brandColor: "#4e44d8",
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
  return data || load();
}

function save() {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

function nextId(table) {
  const seq = db().seq;
  seq[table] = (seq[table] || 0) + 1;
  return seq[table];
}

function now() {
  return new Date().toISOString();
}

module.exports = { db, save, nextId, now, DB_FILE };
