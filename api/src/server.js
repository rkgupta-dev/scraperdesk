// scraperDesk Ticketing System Management API: loads the data, listens, and
// runs the once-a-minute sweeper (SLA alerts, snoozes, presence, automations,
// event delivery). See app.js for the routes.
const { init, close, storage } = require("./db");

const PORT = Number(process.env.PORT) || 3002;

// Load (or seed) before taking requests; on stop, finish the last write first.
init()
  .then(() => {
    const app = require("./app");
    const sweeper = require("./services/sweeper");
    const server = app.listen(PORT, () => {
      const s = storage();
      console.log(`scraperDesk API on http://localhost:${PORT}/api (data: ${s.kind} ${s.where})`);
    });
    sweeper.start();
    let stopping = false;
    const stop = (signal) => {
      if (stopping) return;
      stopping = true;
      console.log(`${signal}: finishing writes`);
      sweeper.stop();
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
