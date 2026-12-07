<template>
  <!-- Admin: SR funnels, each with its own dispositions. A slimmed-down outreach CrmSettings. -->
  <div>
    <page-header title="Funnels & dispositions" subtitle="Every funnel has its own dispositions: the steps its SRs move through, and the ways they close.">
      <b-button variant="primary" @click="openNewFunnel"><app-icon name="plus" :size="18"></app-icon>New funnel</b-button>
    </page-header>

    <div v-if="!loaded" class="settings-grid" aria-busy="true">
      <div class="sr-card sr-card-body"><b-skeleton v-for="n in 3" :key="n" height="44px" class="mb-2"></b-skeleton></div>
      <div class="sr-card sr-card-body"><b-skeleton width="30%"></b-skeleton><b-skeleton v-for="n in 5" :key="n" height="40px" class="mt-3"></b-skeleton></div>
    </div>

    <empty-state v-else-if="!pipelines.length" class="sr-card" icon="funnel" title="No funnels yet" description="A funnel is a queue of SRs (e.g. Vehicle issues) with its own dispositions.">
      <b-button variant="primary" @click="openNewFunnel">Create a funnel</b-button>
    </empty-state>

    <div v-else class="settings-grid">
      <!-- Funnel list -->
      <nav class="funnel-list sr-card" aria-label="Funnels">
        <div class="list-head">Funnels <span class="sr-num">{{ pipelines.length }}</span></div>
        <button
          v-for="p in pipelines"
          :key="p.id"
          type="button"
          class="funnel-item"
          :class="{ active: p.id === selectedId }"
          :aria-current="p.id === selectedId ? 'true' : null"
          @click="selectedId = p.id"
        >
          <span class="funnel-icon" aria-hidden="true"><app-icon name="funnel" :size="16"></app-icon></span>
          <span class="funnel-text">
            <span class="funnel-name">{{ p.name }}</span>
            <span class="funnel-meta">{{ p.stages.length }} dispositions · {{ p.openTickets }} open</span>
          </span>
          <b-badge v-if="p.active === false" variant="light">Inactive</b-badge>
        </button>
      </nav>

      <div v-if="pipeline" class="funnel-panel">
        <!-- Funnel settings -->
        <section class="sr-card" aria-labelledby="funnel-settings-title">
          <header class="sr-card-header">
            <h2 id="funnel-settings-title" class="sr-card-title">Funnel settings</h2>
          </header>
          <b-form class="sr-card-body" novalidate @submit.prevent="saveFunnel">
            <b-form-row>
              <b-col md="5">
                <b-form-group label="Name" label-for="funnel-name" :state="funnel.name ? null : false" invalid-feedback="The funnel needs a name.">
                  <b-form-input id="funnel-name" v-model.trim="funnel.name" :state="funnel.name ? null : false"></b-form-input>
                </b-form-group>
              </b-col>
              <b-col md="4">
                <b-form-group label="Category" label-for="funnel-category" description="Shown above the funnel's name.">
                  <b-form-input id="funnel-category" v-model.trim="funnel.category"></b-form-input>
                </b-form-group>
              </b-col>
              <b-col md="3">
                <b-form-group label="SLA (hours)" label-for="funnel-sla" description="Blank for no SLA.">
                  <b-form-input id="funnel-sla" v-model.number="funnel.slaHours" type="number" min="1" inputmode="numeric"></b-form-input>
                </b-form-group>
              </b-col>
            </b-form-row>
            <div class="form-foot">
              <b-form-checkbox v-model="funnel.active" switch>
                Active <span class="sr-meta">· inactive funnels can't get new SRs</span>
              </b-form-checkbox>
              <div class="form-actions">
                <b-button v-if="funnelDirty" variant="ghost" @click="resetFunnel">Discard</b-button>
                <b-button type="submit" variant="primary" :disabled="saving || !funnelDirty || !funnel.name">Save changes</b-button>
              </div>
            </div>
          </b-form>
        </section>

        <!-- Dispositions -->
        <section class="sr-card" aria-labelledby="dispositions-title">
          <header class="sr-card-header dispo-header">
            <div class="dispo-title">
              <h2 id="dispositions-title" class="sr-card-title">Dispositions in {{ pipeline.name }}</h2>
              <p class="sr-meta mb-0">Only SRs in this funnel use these. New SRs start in <b>{{ entryStageName }}</b>; outcomes other than open close the SR.</p>
            </div>
            <b-button variant="outline-primary" @click="editStage(null)"><app-icon name="plus" :size="16"></app-icon>Add disposition</b-button>
          </header>

          <ol class="stage-list">
            <li v-for="(s, index) in pipeline.stages" :key="s.id" class="stage-row">
              <div class="stage-order">
                <icon-button
                  icon="chevron-up"
                  size="sm"
                  :label="`Move ${s.name} up`"
                  :disabled="index === 0 || saving"
                  @click="move(index, -1)"
                ></icon-button>
                <icon-button
                  icon="chevron-down"
                  size="sm"
                  :label="`Move ${s.name} down`"
                  :disabled="index === pipeline.stages.length - 1 || saving"
                  @click="move(index, 1)"
                ></icon-button>
              </div>
              <div class="stage-main">
                <stage-chip :stage="s"></stage-chip>
                <b-badge :variant="outcomeMeta(s.outcome).variant">{{ s.outcome === "open" ? "Keeps open" : `Closes · ${outcomeMeta(s.outcome).text}` }}</b-badge>
                <span v-if="s.requiresReason" class="rule"><app-icon name="message-square" :size="13"></app-icon>Reason</span>
                <span v-if="s.requiresFollowUp" class="rule"><app-icon name="alarm-clock" :size="13"></app-icon>Follow-up</span>
              </div>
              <span class="stage-count sr-num" :class="{ 'is-zero': !s.openTickets }">{{ s.openTickets }} open</span>
              <div class="stage-actions">
                <icon-button icon="pencil" :label="`Edit ${s.name}`" @click="editStage(s)"></icon-button>
                <span v-b-tooltip.hover :title="s.openTickets ? `Move its ${s.openTickets} open SRs first` : ''">
                  <icon-button
                    icon="trash-2"
                    variant="ghost-danger"
                    :label="`Delete ${s.name}`"
                    :disabled="saving || s.openTickets > 0"
                    @click="removeStage(s)"
                  ></icon-button>
                </span>
              </div>
            </li>
          </ol>

          <footer class="dispo-foot">
            <span class="sr-meta">Want new funnels to start with this set?</span>
            <b-button variant="ghost" :disabled="saving" @click="useAsDefaults">Use as default for new funnels</b-button>
          </footer>
        </section>
      </div>
    </div>

    <!-- Add / edit disposition -->
    <b-modal v-model="stageFormOpen" :title="stageForm.id ? `Edit ${stageFormName}` : `Add a disposition to ${pipeline ? pipeline.name : ''}`" centered>
      <b-form novalidate @submit.prevent="saveStage">
        <b-form-group label="Name" label-for="stage-name" :state="stageNameState" invalid-feedback="Give the disposition a name.">
          <b-form-input id="stage-name" v-model.trim="stageForm.name" placeholder="e.g. Mechanic assigned" :state="stageNameState" autofocus @blur="stageTouched = true"></b-form-input>
        </b-form-group>
        <b-form-group label="Colour" label-for="stage-color-custom">
          <div class="swatches" role="radiogroup" aria-label="Colour">
            <button
              v-for="c in swatches"
              :key="c"
              type="button"
              role="radio"
              class="swatch"
              :class="{ active: stageForm.color === c }"
              :style="{ background: c }"
              :aria-checked="String(stageForm.color === c)"
              :aria-label="c"
              @click="stageForm.color = c"
            ><app-icon v-if="stageForm.color === c" name="check" :size="14"></app-icon></button>
            <input id="stage-color-custom" v-model="stageForm.color" type="color" class="swatch-custom" title="Custom colour" />
          </div>
          <div class="mt-2"><stage-chip :stage="{ name: stageForm.name || 'Preview', color: stageForm.color }"></stage-chip></div>
        </b-form-group>
        <b-form-group label="Outcome" label-for="stage-outcome" :description="outcomeHelp">
          <b-form-select id="stage-outcome" v-model="stageForm.outcome" :options="outcomeOptions"></b-form-select>
        </b-form-group>
        <b-form-checkbox v-model="stageForm.requiresReason">Ask for a reason</b-form-checkbox>
        <b-form-checkbox v-model="stageForm.requiresFollowUp" :disabled="stageForm.outcome !== 'open'">
          Ask for a follow-up time <span v-if="stageForm.outcome !== 'open'" class="sr-meta">(open dispositions only)</span>
        </b-form-checkbox>
        <button type="submit" class="d-none"></button>
      </b-form>
      <template #modal-footer="{ cancel }">
        <b-button variant="outline-secondary" @click="cancel()">Cancel</b-button>
        <b-button variant="primary" :disabled="saving" @click="saveStage">{{ stageForm.id ? "Save" : "Add disposition" }}</b-button>
      </template>
    </b-modal>

    <!-- New funnel -->
    <b-modal v-model="newFunnelOpen" title="New funnel" size="lg" centered>
      <b-form novalidate @submit.prevent="createFunnel">
        <b-form-row>
          <b-col md="6">
            <b-form-group label="Name" label-for="nf-name" :state="newFunnelNameState" invalid-feedback="The funnel needs a name.">
              <b-form-input id="nf-name" v-model.trim="newFunnel.name" placeholder="e.g. Damage claims" :state="newFunnelNameState" autofocus @blur="newFunnelTouched = true"></b-form-input>
            </b-form-group>
          </b-col>
          <b-col md="3" cols="6">
            <b-form-group label="Category" label-for="nf-category">
              <b-form-input id="nf-category" v-model.trim="newFunnel.category" placeholder="Service"></b-form-input>
            </b-form-group>
          </b-col>
          <b-col md="3" cols="6">
            <b-form-group label="SLA (hours)" label-for="nf-sla">
              <b-form-input id="nf-sla" v-model.number="newFunnel.slaHours" type="number" min="1" inputmode="numeric"></b-form-input>
            </b-form-group>
          </b-col>
        </b-form-row>

        <fieldset>
          <legend class="col-form-label">Dispositions to start with</legend>
          <div class="start-options">
            <label v-for="o in startOptions" :key="o.value" class="start-option" :class="{ active: newFunnel.startWith === o.value }">
              <input v-model="newFunnel.startWith" type="radio" name="start-with" :value="o.value" class="sr-visually-hidden" />
              <span class="start-title">{{ o.title }}</span>
              <span class="start-desc">{{ o.description }}</span>
            </label>
          </div>
          <b-form-group v-if="newFunnel.startWith === 'copy'" label="Copy from" label-for="nf-copy" class="mt-3 mb-0">
            <b-form-select id="nf-copy" v-model="newFunnel.copyFrom" :options="copyOptions"></b-form-select>
          </b-form-group>
          <div class="start-preview" aria-live="polite">
            <span class="sr-meta">It will start with:</span>
            <stage-chip v-for="(d, i) in startPreview" :key="i" :stage="d"></stage-chip>
          </div>
          <p class="sr-meta mt-2 mb-0">You can add, rename, reorder and remove them after; other funnels don't change.</p>
        </fieldset>
        <button type="submit" class="d-none"></button>
      </b-form>
      <template #modal-footer="{ cancel }">
        <b-button variant="outline-secondary" @click="cancel()">Cancel</b-button>
        <b-button variant="primary" :disabled="saving" @click="createFunnel">Create funnel</b-button>
      </template>
    </b-modal>
  </div>
</template>

<script>
import toast from "@/toast";
import StageChip from "@/components/StageChip.vue";
import PageHeader from "@/components/ui/PageHeader.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import IconButton from "@/components/ui/IconButton.vue";
import { confirmDialog } from "@/components/ui/confirm";
import { srApi, srState, loadPipelines, emitTicketsChanged, OUTCOMES, outcomeMeta } from "@/services/srTickets";

const SWATCHES = ["#6c757d", "#17a2b8", "#007bff", "#6610f2", "#6f42c1", "#fd7e14", "#dc3545", "#28a745", "#20c997", "#343a40"];
const OUTCOME_HELP = {
  open: "The SR stays open in this disposition.",
  won: "Closes the SR as resolved.",
  lost: "Closes the SR as unresolved.",
  closed: "Closes the SR without an outcome (e.g. duplicates).",
};
// Mirrors the API's starter set for `blank: true` (routes/pipelines.js).
const BLANK_PREVIEW = [
  { name: "New", color: "#6c757d" },
  { name: "Resolved", color: "#28a745" },
  { name: "Unresolved", color: "#6f42c1" },
  { name: "Closed", color: "#343a40" },
];
const emptyFunnel = () => ({ name: "", category: "", slaHours: 24, startWith: "default", copyFrom: null });

export default {
  name: "SettingsPage",
  components: { StageChip, PageHeader, EmptyState, IconButton },
  data() {
    return {
      selectedId: null,
      funnel: {},
      saving: false,
      stageFormOpen: false,
      stageForm: {},
      stageFormName: "",
      stageTouched: false,
      newFunnelOpen: false,
      newFunnel: emptyFunnel(),
      newFunnelTouched: false,
      orgDefaults: [],
      swatches: SWATCHES,
      outcomeOptions: OUTCOMES.map((o) => ({ value: o.value, text: o.value === "open" ? "Open (keeps the SR open)" : `${o.text} (closes the SR)` })),
    };
  },
  computed: {
    loaded() {
      return srState.loaded;
    },
    pipelines() {
      return srState.pipelines;
    },
    pipeline() {
      return srState.pipelines.find((p) => p.id === this.selectedId) || null;
    },
    funnelDirty() {
      const p = this.pipeline;
      const f = this.funnel;
      return !!p && (f.name !== p.name || f.category !== p.category || (f.slaHours || null) !== (p.slaHours || null) || f.active !== p.active);
    },
    entryStageName() {
      const s = this.pipeline && this.pipeline.stages.find((x) => x.outcome === "open");
      return s ? s.name : "—";
    },
    stageNameState() {
      return this.stageTouched && !this.stageForm.name ? false : null;
    },
    outcomeHelp() {
      return OUTCOME_HELP[this.stageForm.outcome] + (this.stageForm.id ? " Can't change while SRs sit in it." : "");
    },
    newFunnelNameState() {
      return this.newFunnelTouched && !this.newFunnel.name ? false : null;
    },
    startOptions() {
      return [
        { value: "default", title: "Organization defaults", description: `${this.orgDefaults.length || "The"} standard dispositions` },
        { value: "copy", title: "Copy a funnel", description: "Same dispositions as an existing funnel" },
        { value: "blank", title: "Minimal", description: "New, then Resolved / Unresolved / Closed" },
      ];
    },
    copyOptions() {
      return srState.pipelines.map((p) => ({ value: p.id, text: `${p.name} (${p.stages.length} dispositions)` }));
    },
    startPreview() {
      if (this.newFunnel.startWith === "blank") return BLANK_PREVIEW;
      if (this.newFunnel.startWith === "copy") {
        const source = srState.pipelines.find((p) => p.id === this.newFunnel.copyFrom);
        return source ? source.stages : [];
      }
      return this.orgDefaults;
    },
  },
  watch: {
    pipeline: {
      immediate: true,
      handler() {
        this.resetFunnel();
      },
    },
  },
  created() {
    this.reload().then(() => {
      if (!this.selectedId && srState.pipelines.length) this.selectedId = srState.pipelines[0].id;
    });
    this.loadOrgDefaults();
  },
  methods: {
    outcomeMeta,
    reload() {
      return loadPipelines({ force: true }).catch(() => {});
    },
    loadOrgDefaults() {
      return srApi
        .currentOrg()
        .then(({ data }) => (this.orgDefaults = data.defaultDispositions || []))
        .catch(() => {});
    },
    resetFunnel() {
      const p = this.pipeline;
      this.funnel = p ? { name: p.name, category: p.category, slaHours: p.slaHours, active: p.active } : {};
    },
    // Run an admin write, then refresh funnels everywhere.
    async run(request, success) {
      if (this.saving) return false;
      this.saving = true;
      try {
        const result = await request();
        if (success) toast.success(success);
        await this.reload();
        emitTicketsChanged();
        return result || true;
      } catch (e) {
        return false; // toasted by the interceptor
      } finally {
        this.saving = false;
      }
    },
    saveFunnel() {
      if (!this.funnel.name || !this.funnelDirty) return;
      const body = { ...this.funnel, slaHours: this.funnel.slaHours || null };
      return this.run(() => srApi.updatePipeline(this.pipeline.id, body), "Funnel saved");
    },
    openNewFunnel() {
      this.newFunnel = { ...emptyFunnel(), copyFrom: this.selectedId };
      this.newFunnelTouched = false;
      this.newFunnelOpen = true;
    },
    async createFunnel() {
      this.newFunnelTouched = true;
      if (!this.newFunnel.name) return;
      const { name, category, slaHours, startWith, copyFrom } = this.newFunnel;
      const body = { name, slaHours: slaHours || null };
      if (category) body.category = category;
      if (startWith === "copy" && copyFrom) body.copyFrom = copyFrom;
      if (startWith === "blank") body.blank = true;
      const result = await this.run(() => srApi.createPipeline(body), "Funnel created");
      if (result) {
        this.selectedId = result.data.id;
        this.newFunnelOpen = false;
      }
    },
    editStage(stage) {
      this.stageForm = stage
        ? { id: stage.id, name: stage.name, color: stage.color, outcome: stage.outcome, requiresReason: stage.requiresReason, requiresFollowUp: stage.requiresFollowUp }
        : { id: null, name: "", color: "#6c757d", outcome: "open", requiresReason: false, requiresFollowUp: false };
      this.stageFormName = stage ? stage.name : "";
      this.stageTouched = false;
      this.stageFormOpen = true;
    },
    async saveStage() {
      this.stageTouched = true;
      if (!this.stageForm.name) return;
      const { id, ...body } = this.stageForm;
      if (body.outcome !== "open") body.requiresFollowUp = false;
      const ok = await this.run(
        () => (id ? srApi.updateStage(id, body) : srApi.createStage(this.pipeline.id, body)),
        id ? "Disposition saved" : "Disposition added"
      );
      if (ok) this.stageFormOpen = false;
    },
    async removeStage(stage) {
      const ok = await confirmDialog(this, {
        title: `Delete “${stage.name}”?`,
        message: `It's removed from ${this.pipeline.name} only. This can't be undone.`,
        okTitle: "Delete",
        danger: true,
      });
      if (ok) this.run(() => srApi.deleteStage(stage.id), "Disposition deleted");
    },
    // This funnel's dispositions become the org's defaults for new funnels.
    async useAsDefaults() {
      const ok = await confirmDialog(this, {
        title: "Use as default?",
        message: `New funnels will start with ${this.pipeline.name}'s ${this.pipeline.stages.length} dispositions. Existing funnels don't change.`,
        okTitle: "Use these",
      });
      if (!ok) return;
      const defaultDispositions = this.pipeline.stages.map(({ name, color, outcome, requiresReason, requiresFollowUp }) => ({
        name,
        color,
        outcome,
        requiresReason,
        requiresFollowUp,
      }));
      if (await this.run(() => srApi.updateCurrentOrg({ defaultDispositions }), "Default dispositions saved")) this.loadOrgDefaults();
    },
    move(index, delta) {
      const ids = this.pipeline.stages.map((s) => s.id);
      [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
      return this.run(() => srApi.reorderStages(this.pipeline.id, ids));
    },
  },
};
</script>

<style scoped>
.settings-grid {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  align-items: start;
  gap: var(--sr-space-6);
}

/* Funnel list */
.funnel-list {
  position: sticky;
  top: calc(var(--sr-topbar-h) + var(--sr-space-6));
  padding: var(--sr-space-2);
}
.list-head {
  padding: var(--sr-space-2) var(--sr-space-3) var(--sr-space-2);
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-semibold);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--sr-text-muted);
}
.funnel-item {
  display: flex;
  align-items: center;
  gap: var(--sr-space-3);
  width: 100%;
  min-height: 56px;
  padding: var(--sr-space-2) var(--sr-space-3);
  text-align: left;
  background: transparent;
  border: 0;
  border-radius: var(--sr-radius);
  transition: background-color var(--sr-duration) var(--sr-ease);
}
.funnel-item:hover {
  background: var(--sr-gray-50);
}
.funnel-item.active {
  background: var(--sr-primary-soft);
}
.funnel-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  color: var(--sr-gray-600);
  background: var(--sr-gray-100);
  border-radius: var(--sr-radius);
}
.funnel-item.active .funnel-icon {
  color: var(--sr-primary);
  background: var(--sr-surface);
}
.funnel-text {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}
.funnel-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: var(--sr-weight-semibold);
  color: var(--sr-text);
}
.funnel-item.active .funnel-name {
  color: var(--sr-primary);
}
.funnel-meta {
  font-size: var(--sr-text-xs);
  color: var(--sr-text-muted);
}

.funnel-panel {
  display: flex;
  flex-direction: column;
  gap: var(--sr-space-6);
  min-width: 0;
}
.form-foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--sr-space-3);
}
.form-actions {
  display: flex;
  gap: var(--sr-space-2);
}

/* Dispositions */
.dispo-header {
  align-items: flex-start;
  flex-wrap: wrap;
}
.dispo-title {
  flex: 1 1 280px;
  min-width: 0;
}
.dispo-title .sr-meta {
  margin-top: var(--sr-space-1);
}
.stage-list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.stage-row {
  display: flex;
  align-items: center;
  gap: var(--sr-space-3);
  padding: var(--sr-space-2) var(--sr-space-5) var(--sr-space-2) var(--sr-space-3);
  border-bottom: 1px solid var(--sr-border);
  transition: background-color var(--sr-duration) var(--sr-ease);
}
.stage-row:hover {
  background: var(--sr-gray-50);
}
.stage-order {
  display: flex;
  gap: 2px;
}
.stage-main {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  flex: 1;
  min-width: 0;
  gap: var(--sr-space-2);
}
.rule {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--sr-text-xs);
  color: var(--sr-text-secondary);
}
.stage-count {
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-medium);
  color: var(--sr-text-secondary);
  white-space: nowrap;
}
.stage-count.is-zero {
  color: var(--sr-text-muted);
  font-weight: var(--sr-weight-regular);
}
.stage-actions {
  display: flex;
  gap: var(--sr-space-1);
}
.dispo-foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--sr-space-2);
  padding: var(--sr-space-3) var(--sr-space-5);
}

/* Modals */
.swatches {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sr-space-2);
}
.swatch {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  color: #fff;
  border: 0;
  border-radius: var(--sr-radius-pill);
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.1);
  transition: transform var(--sr-duration) var(--sr-ease);
}
.swatch:hover {
  transform: scale(1.08);
}
.swatch.active {
  box-shadow: 0 0 0 2px var(--sr-surface), 0 0 0 4px var(--sr-gray-700);
}
.swatch-custom {
  width: 40px;
  height: 32px;
  padding: 2px;
  background: var(--sr-surface);
  border: 1px solid var(--sr-border-strong);
  border-radius: var(--sr-radius-sm);
  cursor: pointer;
}
.start-options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--sr-space-3);
}
.start-option {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: var(--sr-space-3) var(--sr-space-4);
  background: var(--sr-surface);
  border: 1px solid var(--sr-border-strong);
  border-radius: var(--sr-radius);
  cursor: pointer;
  transition: border-color var(--sr-duration) var(--sr-ease), background-color var(--sr-duration) var(--sr-ease);
}
.start-option:hover {
  border-color: var(--sr-gray-400);
}
.start-option.active {
  background: var(--sr-primary-soft);
  border-color: var(--sr-primary);
  box-shadow: 0 0 0 1px var(--sr-primary);
}
.start-option:focus-within {
  outline: 2px solid var(--sr-primary);
  outline-offset: 2px;
}
.start-title {
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-semibold);
  color: var(--sr-text);
}
.start-desc {
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-regular);
  color: var(--sr-text-muted);
}
.start-preview {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sr-space-2);
  margin-top: var(--sr-space-4);
  padding: var(--sr-space-3);
  background: var(--sr-gray-50);
  border-radius: var(--sr-radius);
}

@media (max-width: 991.98px) {
  .settings-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--sr-space-4);
  }
  /* Funnel list becomes a sideways strip */
  .funnel-list {
    position: static;
    display: flex;
    gap: var(--sr-space-2);
    overflow-x: auto;
  }
  .list-head {
    display: none;
  }
  .funnel-item {
    flex: 0 0 auto;
    width: auto;
    max-width: 260px;
  }
}
@media (max-width: 575.98px) {
  .stage-row {
    flex-wrap: wrap;
    padding-right: var(--sr-space-3);
  }
  .stage-main {
    flex-basis: calc(100% - 60px);
  }
  .stage-count {
    margin-left: 48px;
  }
  .stage-actions {
    margin-left: auto;
  }
  .start-options {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
