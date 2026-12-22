// The Express app, without listening (server.js listens; tests use it directly).
// Everything is under /api, like glacier, so the frontend's axios base URL is
// the only thing that changes between the two. Multi-tenant: see
// routes/orgs.js and the org middleware in auth.js.
const express = require("express");
const cors = require("cors");
const { storage } = require("./db");

// Comma-separated origins; unset = allow all (local dev).
const CORS_ORIGINS = process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(",").map((s) => s.trim()) : null;

const app = express();
app.use(cors(CORS_ORIGINS ? { origin: CORS_ORIGINS } : {}));
// rawBody: the exact bytes, for webhook signatures (routes/integrations.js).
app.use(express.json({ limit: "2mb", verify: (req, res, buf) => (req.rawBody = buf) }));

app.get("/api/health", (req, res) => {
  const s = storage();
  res.json({ ok: !s.failures, storage: s.kind, ...(s.failures ? { writeFailures: s.failures } : {}) });
});
app.use("/api", require("./routes/integrations"));
app.use("/api", require("./routes/accounts"));
app.use("/api", require("./routes/orgs"));
app.use("/api", require("./routes/agents"));
app.use("/api", require("./routes/pipelines"));
// Before tickets: its /crm/tickets/:code would otherwise catch these paths.
app.use("/api", require("./routes/analytics"));
app.use("/api", require("./routes/reports"));
app.use("/api", require("./routes/ticketActions"));
app.use("/api", require("./routes/tickets"));
app.use("/api", require("./routes/desk"));
app.use("/api", require("./routes/apiClients"));

app.use("/api", (req, res) => res.status(404).json({ message: `No route for ${req.method} ${req.originalUrl}` }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ message: "Body isn't valid JSON." });
  if (err.type === "entity.too.large") return res.status(413).json({ message: "That's too large (files up to 10 MB)." });
  console.error(err);
  res.status(500).json({ message: "Something went wrong on the server." });
});

module.exports = app;
