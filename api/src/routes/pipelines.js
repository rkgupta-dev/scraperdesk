// SR funnels and their dispositions (stages). Paths match glacier's /api/crm.
// Reads are open to every agent; writes are admin-only. All scoped to req.org.
const express = require("express");
const { db, save, nextId, now } = require("../db");
const { requireAuth, requireOrg, requireAdmin } = require("../auth");
const {
  OUTCOMES,
  uniqueSlug,
  orgDispositions,
  orgPipelines,
  findPipeline,
  findStage,
  stagesOf,
  makeStage,
  serializePipeline,
} = require("../model");

const router = express.Router();
router.use("/crm/pipelines", requireAuth, requireOrg);
router.use("/crm/stages", requireAuth, requireOrg, requireAdmin);

// A funnel must always have an open stage for new SRs to land in.
function keepsAnOpenStage(pipelineId, without, changed) {
  return stagesOf(pipelineId)
    .filter((s) => s.id !== without)
    .map((s) => (changed && s.id === changed.id ? changed : s))
    .some((s) => s.outcome === "open");
}

function validStageInput(body, partial) {
  if (!partial || body.name !== undefined) {
    if (!body.name || !String(body.name).trim()) return "Name is required.";
  }
  if (body.outcome !== undefined && !OUTCOMES.includes(body.outcome)) {
    return `Outcome must be one of ${OUTCOMES.join(", ")}.`;
  }
  if (body.color !== undefined && !/^#[0-9a-f]{6}$/i.test(body.color)) return "Colour must be a hex like #28a745.";
  return null;
}

// ?kind=service (the only kind here; sales filters to nothing)
router.get("/crm/pipelines", (req, res) => {
  const { kind } = req.query;
  const pipelines = orgPipelines(req.org.id)
    .filter((p) => !kind || p.kind === kind)
    .sort((a, b) => a.sort - b.sort || a.id - b.id)
    .map(serializePipeline);
  res.json(pipelines);
});

// Starter set for `blank: true`: one open disposition and the three ways to close.
const BLANK_DISPOSITIONS = [
  { name: "New", color: "#6c757d", outcome: "open" },
  { name: "Resolved", color: "#28a745", outcome: "won" },
  { name: "Unresolved", color: "#6f42c1", outcome: "lost", requiresReason: true },
  { name: "Closed", color: "#343a40", outcome: "closed", requiresReason: true },
];

// { name, category?, slaHours?, copyFrom?: funnel id, blank?: true }
// Dispositions: copyFrom's, else BLANK_DISPOSITIONS, else the org's defaults.
router.post("/crm/pipelines", requireAdmin, (req, res) => {
  const { name, category = "Service", slaHours = 24, copyFrom, blank } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ message: "Name is required." });
  let dispositions = orgDispositions(req.org);
  if (copyFrom !== undefined && copyFrom !== null && copyFrom !== "") {
    const source = findPipeline(req.org.id, copyFrom);
    if (!source) return res.status(400).json({ message: "The funnel to copy from wasn't found." });
    dispositions = stagesOf(source.id);
  } else if (blank) {
    dispositions = BLANK_DISPOSITIONS;
  }
  const existing = orgPipelines(req.org.id);
  const pipeline = {
    id: nextId("pipelines"),
    orgId: req.org.id,
    name: String(name).trim(),
    slug: uniqueSlug(name, existing),
    kind: "service",
    category: String(category || "Service").trim(),
    slaHours: Number(slaHours) > 0 ? Number(slaHours) : null,
    active: true,
    sort: existing.length + 1,
    createdAt: now(),
  };
  db().pipelines.push(pipeline);
  dispositions.forEach((d, i) => db().stages.push(makeStage(pipeline, d, i)));
  save();
  res.status(201).json(serializePipeline(pipeline));
});

router.patch("/crm/pipelines/:id", requireAdmin, (req, res) => {
  const pipeline = findPipeline(req.org.id, req.params.id);
  if (!pipeline) return res.status(404).json({ message: "Funnel not found." });
  const { name, category, slaHours, active, sort } = req.body || {};
  if (name !== undefined) {
    if (!String(name).trim()) return res.status(400).json({ message: "Name can't be empty." });
    pipeline.name = String(name).trim();
  }
  if (category !== undefined) pipeline.category = String(category || "Service").trim();
  if (slaHours !== undefined) pipeline.slaHours = Number(slaHours) > 0 ? Number(slaHours) : null;
  if (active !== undefined) pipeline.active = !!active;
  if (sort !== undefined) pipeline.sort = Number(sort) || 0;
  save();
  res.json(serializePipeline(pipeline));
});

router.post("/crm/pipelines/:id/stages", requireAdmin, (req, res) => {
  const pipeline = findPipeline(req.org.id, req.params.id);
  if (!pipeline) return res.status(404).json({ message: "Funnel not found." });
  const error = validStageInput(req.body || {}, false);
  if (error) return res.status(400).json({ message: error });
  const last = stagesOf(pipeline.id).slice(-1)[0];
  const stage = makeStage(pipeline, req.body, last ? last.sort + 1 : 0);
  db().stages.push(stage);
  save();
  res.status(201).json(stage);
});

router.put("/crm/pipelines/:id/stages/order", requireAdmin, (req, res) => {
  const pipeline = findPipeline(req.org.id, req.params.id);
  if (!pipeline) return res.status(404).json({ message: "Funnel not found." });
  const ids = (req.body && req.body.stageIds) || [];
  const current = stagesOf(pipeline.id);
  const same = ids.length === current.length && current.every((s) => ids.map(Number).includes(s.id));
  if (!same) return res.status(400).json({ message: "stageIds must list every stage of this funnel once." });
  ids.forEach((id, i) => (findStage(req.org.id, id).sort = i));
  save();
  res.json(serializePipeline(pipeline));
});

router.patch("/crm/stages/:id", (req, res) => {
  const stage = findStage(req.org.id, req.params.id);
  if (!stage) return res.status(404).json({ message: "Disposition not found." });
  const body = req.body || {};
  const error = validStageInput(body, true);
  if (error) return res.status(400).json({ message: error });
  const next = { ...stage };
  if (body.name !== undefined) next.name = String(body.name).trim();
  ["color", "outcome"].forEach((k) => body[k] !== undefined && (next[k] = body[k]));
  ["requiresReason", "requiresFollowUp"].forEach((k) => body[k] !== undefined && (next[k] = !!body[k]));
  if (next.outcome !== stage.outcome) {
    if (!keepsAnOpenStage(stage.pipelineId, null, next)) {
      return res.status(400).json({ message: "A funnel needs at least one open disposition." });
    }
    // Changing the outcome would silently close/reopen tickets sitting in it.
    if (db().tickets.some((t) => t.stageId === stage.id)) {
      return res.status(409).json({ message: "Move its tickets out before changing the outcome." });
    }
  }
  Object.assign(stage, next);
  save();
  res.json(stage);
});

router.delete("/crm/stages/:id", (req, res) => {
  const stage = findStage(req.org.id, req.params.id);
  if (!stage) return res.status(404).json({ message: "Disposition not found." });
  if (db().tickets.some((t) => t.stageId === stage.id)) {
    return res.status(409).json({ message: "Tickets are in this disposition; move them first." });
  }
  if (!keepsAnOpenStage(stage.pipelineId, stage.id)) {
    return res.status(400).json({ message: "A funnel needs at least one open disposition." });
  }
  db().stages = db().stages.filter((s) => s.id !== stage.id);
  save();
  res.status(204).end();
});

module.exports = router;
