// MySQL persistence for the in-memory dataset (see db.js). One table per
// collection with real columns, so other systems can query and join them.
// The app still works on the in-memory object: load() reads every table at
// start, and flush() writes the rows that changed since the last flush (and
// deletes the ones that are gone) in one transaction.
//
// Lossless: a value that doesn't fit its column (wrong type, an unexpected
// field) goes into the row's `extra` JSON column instead, so a write can't be
// refused for its data and nothing is dropped. `extra.__absent` lists the
// columns the object didn't have at all, so they load back as missing, not null.
const mysql = require("mysql2/promise");

// [field, type]: int | num | bool | str | text | date | json. `id` is the
// primary key of every table.
const TABLES = {
  orgs: {
    table: "orgs",
    columns: [
      ["name", "text"], ["slug", "str"], ["codePrefix", "str"], ["utcOffsetMinutes", "int"], ["brandColor", "str"],
      ["logoUrl", "text"], ["defaultDispositions", "json"], ["ticketSeq", "int"], ["active", "bool"], ["createdAt", "date"],
      ["reopenDays", "int"], ["botCountsAsFirstResponse", "bool"], ["businessHoursId", "int"], ["plan", "json"],
      ["awayAfterMinutes", "int"], ["slackWebhookUrl", "text"], ["notifyByEmail", "bool"], ["retentionMonths", "int"],
      ["customerNotifications", "json"], ["csatEnabled", "bool"], ["ai", "json"], ["scraperai", "json"], ["webhooks", "json"],
      ["iconUrl", "text"], ["logoShape", "str"],
    ],
    indexes: ["slug"],
  },
  agents: {
    table: "agents",
    columns: [
      ["orgId", "int"], ["name", "text"], ["employeeId", "str"], ["email", "text"], ["mobile", "str"], ["role", "str"],
      ["status", "int"], ["passwordHash", "text"], ["createdAt", "date"],
      ["identityId", "str"], ["roleId", "int"], ["presence", "str"], ["capacity", "int"], ["skills", "json"], ["seatType", "str"],
      ["lastSeenAt", "date"], ["googleSub", "str"],
    ],
    indexes: ["orgId", "employeeId", "identityId"],
  },
  pipelines: {
    table: "pipelines",
    columns: [
      ["orgId", "int"], ["name", "text"], ["slug", "str"], ["kind", "str"], ["category", "text"], ["slaHours", "num"],
      ["active", "bool"], ["sort", "int"], ["createdAt", "date"],
    ],
    indexes: ["orgId"],
  },
  stages: {
    table: "stages",
    columns: [
      ["orgId", "int"], ["pipelineId", "int"], ["name", "text"], ["color", "str"], ["outcome", "str"],
      ["requiresReason", "bool"], ["requiresFollowUp", "bool"], ["sort", "int"],
    ],
    indexes: ["orgId", "pipelineId"],
  },
  tickets: {
    table: "tickets",
    columns: [
      ["orgId", "int"], ["code", "str"], ["title", "text"], ["priority", "str"], ["pipelineId", "int"], ["stageId", "int"],
      ["outcome", "str"], ["outcomeReason", "text"], ["contactName", "text"], ["contactMobile", "str"], ["reference", "text"],
      ["assignedAgentId", "int"], ["createdById", "int"], ["nextFollowUpAt", "date"], ["followUpNote", "text"],
      ["slaDueAt", "date"], ["stageChangedAt", "date"], ["closedAt", "date"], ["createdAt", "date"], ["updatedAt", "date"],
      ["createdByApiClientId", "int"], ["status", "str"], ["solvedAt", "date"], ["statusChangedAt", "date"], ["closedStatusAt", "date"],
      ["channel", "str"], ["contactEmail", "str"], ["teamId", "int"], ["tags", "json"], ["customFields", "json"],
      ["conversationRef", "json"], ["sla", "json"], ["firstRespondedAt", "date"], ["lastCustomerMessageAt", "date"],
      ["lastAgentReplyAt", "date"], ["csat", "json"], ["mergedInto", "str"], ["parentId", "int"], ["followUpOf", "str"],
      ["snoozedUntil", "date"], ["aiSummary", "text"], ["language", "str"], ["automationsFired", "json"],
    ],
    indexes: ["orgId", "code", "pipelineId", "contactMobile", "assignedAgentId", "status", "teamId", "contactEmail"],
  },
  activities: {
    table: "activities",
    columns: [
      ["ticketId", "int"], ["type", "str"], ["body", "text"], ["agentId", "int"], ["apiClientId", "int"],
      ["fromStageId", "int"], ["toStageId", "int"], ["meta", "json"], ["createdAt", "date"], ["visibility", "str"],
    ],
    indexes: ["ticketId"],
  },
  apiClients: {
    table: "api_clients",
    columns: [
      ["orgId", "int"], ["name", "text"], ["keyHash", "str"], ["keyPrefix", "str"], ["scopes", "json"], ["active", "bool"],
      ["lastUsedAt", "date"], ["createdById", "int"], ["createdAt", "date"],
    ],
    indexes: ["orgId"],
  },
  // Helpdesk collections. Nested settings are JSON columns.
  teams: {
    table: "teams",
    columns: [
      ["orgId", "int"], ["name", "text"], ["memberIds", "json"], ["leadIds", "json"], ["pipelineIds", "json"], ["channels", "json"],
      ["assignmentMode", "str"], ["businessHoursId", "int"], ["reassignIdleMinutes", "int"], ["lastAssignedAgentId", "int"], ["createdAt", "date"],
    ],
    indexes: ["orgId"],
  },
  roles: {
    table: "roles",
    columns: [["orgId", "int"], ["name", "text"], ["permissions", "json"], ["system", "str"], ["createdAt", "date"]],
    indexes: ["orgId"],
  },
  businessHours: {
    table: "business_hours",
    columns: [["orgId", "int"], ["name", "text"], ["utcOffsetMinutes", "int"], ["schedule", "json"], ["holidays", "json"], ["createdAt", "date"]],
    indexes: ["orgId"],
  },
  slaPolicies: {
    table: "sla_policies",
    columns: [
      ["orgId", "int"], ["name", "text"], ["order", "int"], ["active", "bool"], ["conditions", "json"], ["targets", "json"],
      ["businessHours", "bool"], ["businessHoursId", "int"], ["pauseStatuses", "json"], ["botCountsAsFirstResponse", "bool"],
      ["escalation", "json"], ["createdAt", "date"],
    ],
    indexes: ["orgId"],
  },
  macros: {
    table: "macros",
    columns: [["orgId", "int"], ["agentId", "int"], ["name", "text"], ["body", "text"], ["actions", "json"], ["usageCount", "int"], ["createdAt", "date"]],
    indexes: ["orgId"],
  },
  triggers: {
    table: "triggers",
    columns: [["orgId", "int"], ["name", "text"], ["event", "str"], ["conditions", "json"], ["actions", "json"], ["active", "bool"], ["order", "int"], ["createdAt", "date"]],
    indexes: ["orgId"],
  },
  views: {
    table: "views",
    columns: [["orgId", "int"], ["agentId", "int"], ["name", "text"], ["filters", "json"], ["sort", "str"], ["columns", "json"], ["createdAt", "date"]],
    indexes: ["orgId"],
  },
  customFields: {
    table: "custom_fields",
    columns: [["orgId", "int"], ["key", "str"], ["label", "text"], ["type", "str"], ["options", "json"], ["requiredOnSolve", "bool"], ["active", "bool"], ["sort", "int"]],
    indexes: ["orgId"],
  },
  eventLog: {
    table: "event_log",
    columns: [
      ["orgId", "int"], ["direction", "str"], ["eventId", "str"], ["type", "str"], ["target", "text"], ["payload", "json"],
      ["attempts", "int"], ["status", "str"], ["lastError", "text"], ["nextAttemptAt", "date"], ["createdAt", "date"],
    ],
    indexes: ["orgId", "eventId", "status"],
  },
  notifications: {
    table: "notifications",
    columns: [["orgId", "int"], ["agentId", "int"], ["type", "str"], ["title", "text"], ["body", "text"], ["ticketCode", "str"], ["read", "bool"], ["createdAt", "date"]],
    indexes: ["orgId", "agentId"],
  },
  auditLog: {
    table: "audit_log",
    columns: [["orgId", "int"], ["agentId", "int"], ["action", "str"], ["target", "text"], ["detail", "json"], ["createdAt", "date"]],
    indexes: ["orgId"],
  },
  attachments: {
    table: "attachments",
    columns: [["orgId", "int"], ["ticketId", "int"], ["filename", "text"], ["mime", "str"], ["size", "int"], ["path", "text"], ["agentId", "int"], ["createdAt", "date"]],
    indexes: ["orgId", "ticketId"],
  },
  botCsat: {
    table: "bot_csat",
    columns: [["orgId", "int"], ["chatId", "str"], ["conversationId", "str"], ["score", "int"], ["comment", "text"], ["createdAt", "date"]],
    indexes: ["orgId"],
  },
  conversationStats: {
    table: "conversation_stats",
    columns: [["orgId", "int"], ["day", "str"], ["conversations", "int"], ["botResolved", "int"], ["handovers", "int"]],
    indexes: ["orgId", "day"],
  },
};
const COLLECTIONS = Object.keys(TABLES);

const snake = (s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const SQL_TYPE = {
  int: "BIGINT NULL",
  num: "DOUBLE NULL",
  bool: "TINYINT(1) NULL",
  str: "VARCHAR(191) NULL",
  text: "TEXT NULL",
  date: "DATETIME(3) NULL",
  json: "JSON NULL",
};

// Does `v` fit a column of `type` exactly (it reads back as the same value)?
function fits(type, v) {
  switch (type) {
    case "int": return typeof v === "number" && Number.isSafeInteger(v);
    case "num": return typeof v === "number" && Number.isFinite(v);
    case "bool": return typeof v === "boolean";
    case "str": return typeof v === "string" && [...v].length <= 191;
    case "text": return typeof v === "string" && Buffer.byteLength(v) <= 65535;
    case "date": return typeof v === "string" && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v;
    case "json": return v !== undefined;
    default: return false;
  }
}

function encodeRow(spec, obj) {
  const values = [obj.id];
  const extra = {};
  const absent = [];
  const known = new Set(["id", ...spec.columns.map(([f]) => f)]);
  for (const [field, type] of spec.columns) {
    if (!(field in obj)) {
      absent.push(field);
      values.push(null);
      continue;
    }
    const v = obj[field];
    if (v === null) values.push(null);
    else if (fits(type, v)) values.push(type === "date" ? new Date(v) : type === "json" ? JSON.stringify(v) : v);
    else {
      extra[field] = v;
      values.push(null);
    }
  }
  for (const [k, v] of Object.entries(obj)) if (!known.has(k)) extra[k] = v;
  if (absent.length) extra.__absent = absent;
  values.push(Object.keys(extra).length ? JSON.stringify(extra) : null);
  return values;
}

function decodeRow(spec, row) {
  const obj = { id: Number(row.id) };
  for (const [field, type] of spec.columns) {
    let v = row[snake(field)];
    if (v === null || v === undefined) v = null;
    else if (type === "int") v = Number(v);
    else if (type === "num") v = Number(v);
    else if (type === "bool") v = !!v;
    else if (type === "date") v = new Date(v).toISOString();
    else if (type === "json" && typeof v === "string") v = JSON.parse(v);
    obj[field] = v;
  }
  const extra = typeof row.extra === "string" ? JSON.parse(row.extra) : row.extra;
  if (extra) {
    const { __absent: absent = [], ...rest } = extra;
    absent.forEach((f) => delete obj[f]);
    Object.assign(obj, rest);
  }
  return obj;
}

function createMysqlStore(config) {
  const pool = mysql.createPool({
    host: config.host,
    port: config.port || 3306,
    user: config.user,
    password: config.password,
    database: config.database,
    timezone: "Z",
    supportBigNumbers: true,
    bigNumberStrings: false,
    charset: "utf8mb4",
    connectionLimit: 4,
  });

  // What the database holds, per collection: id → JSON of the object.
  const persisted = Object.fromEntries([...COLLECTIONS, "seq"].map((c) => [c, new Map()]));

  async function ensureSchema() {
    for (const spec of Object.values(TABLES)) {
      const cols = spec.columns.map(([f, t]) => `\`${snake(f)}\` ${SQL_TYPE[t]}`);
      const idx = spec.indexes.map((f) => `KEY \`${snake(f)}\` (\`${snake(f)}\`)`);
      await pool.query(
        `CREATE TABLE IF NOT EXISTS \`${spec.table}\` (\`id\` BIGINT NOT NULL, ${cols.join(", ")}, \`extra\` JSON NULL, PRIMARY KEY (\`id\`)${idx.length ? ", " + idx.join(", ") : ""}) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
      );
      await addMissingColumns(spec);
    }
    await pool.query(
      "CREATE TABLE IF NOT EXISTS `id_sequences` (`name` VARCHAR(64) NOT NULL, `value` BIGINT NOT NULL, PRIMARY KEY (`name`)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
    );
  }

  // A table made by an older release lacks the columns added since. Its rows are
  // first marked as not having those fields (`extra.__absent`), so they load as
  // missing rather than null and db.js migrate() backfills them. Marking comes
  // before the ALTER so that a crash in between is safe: the next start redoes it.
  async function addMissingColumns(spec) {
    const [existing] = await pool.query(`SHOW COLUMNS FROM \`${spec.table}\``);
    const have = new Set(existing.map((c) => c.Field));
    const missing = spec.columns.filter(([f]) => !have.has(snake(f)));
    if (!missing.length) return;
    const fields = missing.map(([f]) => f);
    const [rows] = await pool.query(`SELECT id, extra FROM \`${spec.table}\``);
    for (const row of rows) {
      const extra = (typeof row.extra === "string" ? JSON.parse(row.extra) : row.extra) || {};
      extra.__absent = [...new Set([...(extra.__absent || []), ...fields])];
      await pool.query(`UPDATE \`${spec.table}\` SET extra = ? WHERE id = ?`, [JSON.stringify(extra), row.id]);
    }
    const [keys] = await pool.query(`SHOW INDEX FROM \`${spec.table}\``);
    const indexed = new Set(keys.map((k) => k.Key_name));
    const changes = [
      ...missing.map(([f, t]) => `ADD COLUMN \`${snake(f)}\` ${SQL_TYPE[t]}`),
      ...spec.indexes.filter((f) => !indexed.has(snake(f))).map((f) => `ADD KEY \`${snake(f)}\` (\`${snake(f)}\`)`),
    ];
    await pool.query(`ALTER TABLE \`${spec.table}\` ${changes.join(", ")}`);
    console.log(`MySQL: added ${fields.join(", ")} to ${spec.table}.`);
  }

  // The whole dataset, or null when the database has no data yet.
  async function load() {
    await ensureSchema();
    const data = { seq: {} };
    let rows = 0;
    for (const [name, spec] of Object.entries(TABLES)) {
      const [result] = await pool.query(`SELECT * FROM \`${spec.table}\` ORDER BY id`);
      data[name] = result.map((r) => decodeRow(spec, r));
      rows += result.length;
    }
    const [seq] = await pool.query("SELECT name, value FROM id_sequences");
    seq.forEach((r) => (data.seq[r.name] = Number(r.value)));
    if (!rows && !seq.length) return null;
    remember(data);
    return data;
  }

  function remember(data) {
    for (const c of COLLECTIONS) {
      persisted[c] = new Map((data[c] || []).map((o) => [o.id, JSON.stringify(o)]));
    }
    persisted.seq = new Map(Object.entries(data.seq || {}).map(([k, v]) => [k, JSON.stringify(v)]));
  }

  // Writes what changed since the last write. Returns the number of rows touched.
  async function write(data) {
    const plan = [];
    for (const [name, spec] of Object.entries(TABLES)) {
      const before = persisted[name];
      const now = new Map();
      const upserts = [];
      for (const obj of data[name] || []) {
        const json = JSON.stringify(obj);
        now.set(obj.id, json);
        if (before.get(obj.id) !== json) upserts.push(obj);
      }
      const deletes = [...before.keys()].filter((id) => !now.has(id));
      if (upserts.length || deletes.length) plan.push({ name, spec, upserts, deletes, now });
    }
    const seqNow = new Map(Object.entries(data.seq || {}).map(([k, v]) => [k, JSON.stringify(v)]));
    const seqChanged = [...seqNow].filter(([k, v]) => persisted.seq.get(k) !== v);
    if (!plan.length && !seqChanged.length) return 0;

    const conn = await pool.getConnection();
    let touched = 0;
    try {
      await conn.beginTransaction();
      for (const { spec, upserts, deletes } of plan) {
        const cols = ["id", ...spec.columns.map(([f]) => snake(f)), "extra"];
        const update = cols.slice(1).map((c) => `\`${c}\` = VALUES(\`${c}\`)`).join(", ");
        for (let i = 0; i < upserts.length; i += 500) {
          const chunk = upserts.slice(i, i + 500).map((o) => encodeRow(spec, o));
          await conn.query(`INSERT INTO \`${spec.table}\` (${cols.map((c) => `\`${c}\``).join(", ")}) VALUES ? ON DUPLICATE KEY UPDATE ${update}`, [chunk]);
        }
        for (let i = 0; i < deletes.length; i += 500) {
          await conn.query(`DELETE FROM \`${spec.table}\` WHERE id IN (?)`, [deletes.slice(i, i + 500)]);
        }
        touched += upserts.length + deletes.length;
      }
      for (const [k] of seqChanged) {
        await conn.query("INSERT INTO id_sequences (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [k, data.seq[k]]);
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback().catch(() => {});
      throw err;
    } finally {
      conn.release();
    }
    // Only now: a failed write leaves these as they were, so the next write retries them.
    for (const { name, now } of plan) persisted[name] = now;
    for (const [k, v] of seqChanged) persisted.seq.set(k, v);
    return touched;
  }

  // Empties every table (npm run reset).
  async function clear() {
    await ensureSchema();
    for (const spec of Object.values(TABLES)) await pool.query(`DELETE FROM \`${spec.table}\``);
    await pool.query("DELETE FROM id_sequences");
    remember({ seq: {} });
  }

  return { load, write, clear, end: () => pool.end(), describe: `mysql://${config.host}/${config.database}` };
}

module.exports = { createMysqlStore, TABLES, encodeRow, decodeRow };
