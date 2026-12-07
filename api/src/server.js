// scraperDesk Ticketing System Management API. Everything is under /api, like glacier, so the frontend's
// axios base URL is the only thing that changes between the two. Multi-tenant:
// see routes/orgs.js and the org middleware in auth.js.
const express = require("express");
const cors = require("cors");
const { init, close, storage } = require("./db");

const PORT = Number(process.env.PORT) || 3002;
// Comma-separated origins; unset = allow all (local dev).
const CORS_ORIGINS = process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(",").map((s) => s.trim()) : null;

const app = express();
app.use(cors(CORS_ORIGINS ? { origin: CORS_ORIGINS } : {}));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (req, res) => {
  const s = storage();
  res.json({ ok: !s.failures, storage: s.kind, ...(s.failures ? { writeFailures: s.failures } : {}) });
});
app.use("/api", require("./routes/orgs"));
app.use("/api", require("./routes/agents"));
app.use("/api", require("./routes/pipelines"));
// Before tickets: its /crm middleware would otherwise authenticate these twice.
app.use("/api", require("./routes/analytics"));
app.use("/api", require("./routes/tickets"));
app.use("/api", require("./routes/apiClients"));

app.use("/api", (req, res) => res.status(404).json({ message: `No route for ${req.method} ${req.originalUrl}` }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ message: "Body isn't valid JSON." });
  console.error(err);
  res.status(500).json({ message: "Something went wrong on the server." });
});

// Load (or seed) before taking requests; on stop, finish the last write first.
init()
  .then(() => {
    const server = app.listen(PORT, () => {
      const s = storage();
      console.log(`scraperDesk API on http://localhost:${PORT}/api (data: ${s.kind} ${s.where})`);
    });
    let stopping = false;
    const stop = (signal) => {
      if (stopping) return;
      stopping = true;
      console.log(`${signal}: finishing writes`);
      server.close();
      close()
        .catch((err) => console.error(err))
        .finally(() => process.exit(0));
    };
    process.on("SIGINT", () => stop("SIGINT"));
    process.on("SIGTERM", () => stop("SIGTERM"));
  })
  .catch((err) => {
    console.error("Could not load the data:", err.message);
    process.exit(1);
  });
