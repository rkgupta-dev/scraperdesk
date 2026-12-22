// Business-hours maths behind SLAs (S1–S3).
const test = require("node:test");
const assert = require("node:assert");
require("./helpers");
const sla = require("../src/services/sla");

// Mon–Fri 09:00–18:00 IST, 2026-12-25 a holiday.
const IST = { utcOffsetMinutes: 330, schedule: { ...sla.DEFAULT_SCHEDULE }, holidays: ["2026-12-25"] };
const ist = (s) => new Date(`${s}+05:30`).getTime();
const iso = (ms) => new Date(ms + 330 * 60000).toISOString().slice(0, 16);

test("adds minutes inside the working day", () => {
  assert.strictEqual(iso(sla.addBusinessMinutes(IST, ist("2026-12-21T10:00"), 60)), "2026-12-21T11:00");
});

test("carries over the night and the weekend", () => {
  assert.strictEqual(iso(sla.addBusinessMinutes(IST, ist("2026-12-21T17:30"), 60)), "2026-12-22T09:30");
  // Saturday morning: starts Monday 09:00.
  assert.strictEqual(iso(sla.addBusinessMinutes(IST, ist("2026-12-19T08:00"), 30)), "2026-12-21T09:30");
});

test("skips holidays", () => {
  // Thursday 24th 17:00 + 2h → Friday 25th is a holiday → Monday 28th 10:00.
  assert.strictEqual(iso(sla.addBusinessMinutes(IST, ist("2026-12-24T17:00"), 120)), "2026-12-28T10:00");
});

test("counts working minutes between two times", () => {
  assert.strictEqual(sla.businessMinutesBetween(IST, ist("2026-12-21T17:00"), ist("2026-12-22T10:00")), 120);
  assert.strictEqual(sla.businessMinutesBetween(IST, ist("2026-12-19T10:00"), ist("2026-12-20T10:00")), 0);
});

test("no hours at all means round the clock", () => {
  const none = { utcOffsetMinutes: 0, schedule: {}, holidays: [] };
  assert.strictEqual(sla.addBusinessMinutes(none, 0, 90), 90 * 60000);
});

test("pausing pushes the due time back", async () => {
  const { init, db } = require("../src/db");
  await init();
  const t = db().tickets.find((x) => x.sla && x.sla.resolutionDueAt && x.status !== "solved");
  const before = t.sla.resolutionDueAt;
  t.sla.pausedMinutes += 60;
  sla.recompute(t);
  assert.ok(new Date(t.sla.resolutionDueAt) > new Date(before));
});
