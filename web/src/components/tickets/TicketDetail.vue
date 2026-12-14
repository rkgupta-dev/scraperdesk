<template>
  <!-- One SR: shown in the list's dialog and on its own page (/t/:code). -->
  <div class="ticket-detail" :class="{ 'in-dialog': inDialog }">
    <!-- Loading -->
    <div v-if="loading && !ticket" class="detail-grid" aria-busy="true">
      <div class="detail-main">
        <div>
          <b-skeleton width="30%"></b-skeleton>
          <b-skeleton width="85%" height="28px" class="mt-3"></b-skeleton>
          <b-skeleton width="55%" height="28px" class="mt-2"></b-skeleton>
        </div>
        <div class="sr-card sr-card-body"><b-skeleton width="25%"></b-skeleton><b-skeleton width="75%" height="36px" class="mt-3"></b-skeleton></div>
        <div class="sr-card sr-card-body"><b-skeleton height="72px"></b-skeleton></div>
      </div>
      <div class="detail-side">
        <div class="sr-card sr-card-body">
          <b-skeleton width="40%"></b-skeleton><b-skeleton width="70%" class="mt-2"></b-skeleton>
          <b-skeleton height="36px" class="mt-4"></b-skeleton><b-skeleton height="36px" class="mt-3"></b-skeleton>
        </div>
      </div>
    </div>

    <!-- Not found -->
    <empty-state
      v-else-if="notFound"
      class="sr-card"
      icon="search-x"
      :title="`SR ${code} wasn't found`"
      description="Check the code. It may also belong to another organization."
    >
      <b-button to="/dashboard/tickets" variant="outline-secondary">Back to SRs</b-button>
    </empty-state>

    <div v-else-if="ticket" class="detail-grid">
      <div class="detail-main">
        <!-- Head -->
        <section class="d-head">
          <div class="d-meta">
            <span class="sr-code">{{ ticket.code }}</span>
            <b-badge :variant="outcomeMeta(ticket.outcome).variant">{{ outcomeMeta(ticket.outcome).text }}</b-badge>
            <span v-if="ticket.pipeline" class="d-meta-text">
              <router-link :to="{ path: '/dashboard/tickets', query: { pipeline: ticket.pipeline.slug } }">{{ ticket.pipeline.name }}</router-link>
              <template v-if="ticket.pipeline.category"> · {{ ticket.pipeline.category }}</template>
            </span>
            <b-button variant="outline-secondary" size="sm" class="d-share" aria-label="Copy link" @click="copyLink">
              <app-icon name="link" :size="15"></app-icon><span class="d-none d-sm-inline">Copy link</span>
            </b-button>
          </div>

          <b-form v-if="editingTitle" class="d-title-form" novalidate @submit.prevent="saveTitle">
            <label :for="`title-${ticket.code}`" class="sr-visually-hidden">Title</label>
            <b-form-input
              :id="`title-${ticket.code}`"
              v-model="titleDraft"
              maxlength="200"
              autofocus
              :state="titleDraft.trim() ? null : false"
              aria-describedby="title-error"
              @keydown.esc="editingTitle = false"
            ></b-form-input>
            <b-form-invalid-feedback id="title-error">The title can't be empty.</b-form-invalid-feedback>
            <div class="d-title-actions">
              <b-button type="submit" variant="primary" size="sm" :disabled="!titleDraft.trim() || saving">Save</b-button>
              <b-button variant="ghost" size="sm" @click="editingTitle = false">Cancel</b-button>
            </div>
          </b-form>
          <div v-else class="d-title-row">
            <component :is="inDialog ? 'h2' : 'h1'" class="d-title">{{ ticket.title }}</component>
            <icon-button icon="pencil" label="Edit title" size="sm" @click="startTitleEdit"></icon-button>
          </div>
        </section>

        <!-- Dispositions -->
        <section class="sr-card sr-card-body d-stage" aria-labelledby="stage-heading">
          <h3 id="stage-heading" class="sr-overline mb-3">{{ ticket.outcome === "open" ? "Move to disposition" : "Reopen or change" }}</h3>
          <div v-for="g in stageGroups" :key="g.key" class="stage-group">
            <span v-if="g.label" class="stage-group-label">{{ g.label }}</span>
            <div class="stage-buttons">
              <button
                v-for="s in g.stages"
                :key="s.id"
                type="button"
                class="stage-btn"
                :class="{ current: s.id === ticket.stageId }"
                :disabled="saving || s.id === ticket.stageId"
                :aria-current="s.id === ticket.stageId ? 'true' : null"
                :title="stageHint(s)"
                @click="targetStage = s"
              >
                <span class="stage-dot" :style="{ background: s.color }" aria-hidden="true"></span>
                {{ s.name }}
                <span v-if="s.outcome !== 'open'" class="stage-outcome">({{ outcomeMeta(s.outcome).text }})</span>
                <app-icon v-if="s.requiresReason" name="message-square" :size="12" class="stage-rule"></app-icon>
                <app-icon v-if="s.requiresFollowUp" name="alarm-clock" :size="12" class="stage-rule"></app-icon>
                <span v-if="stageHint(s)" class="sr-visually-hidden">, {{ stageHint(s) }}</span>
              </button>
            </div>
          </div>
          <p v-if="ticket.outcome !== 'open' && ticket.outcomeReason" class="d-reason">
            <app-icon name="info" :size="15"></app-icon>
            <span><strong>Closing reason:</strong> {{ ticket.outcomeReason }}</span>
          </p>
        </section>

        <!-- Comment -->
        <section class="sr-card sr-card-body d-comment">
          <b-form @submit.prevent="addComment">
            <label :for="`comment-${ticket.code}`" class="sr-visually-hidden">Add a comment</label>
            <b-form-textarea
              :id="`comment-${ticket.code}`"
              v-model="comment"
              rows="3"
              max-rows="10"
              placeholder="Add a comment…"
              @keydown.enter.ctrl.exact.prevent="addComment"
              @keydown.enter.meta.exact.prevent="addComment"
            ></b-form-textarea>
            <div class="d-comment-foot">
              <span class="sr-meta d-none d-md-inline"><kbd class="sr-kbd">Ctrl</kbd> + <kbd class="sr-kbd">Enter</kbd> to post</span>
              <b-button type="submit" variant="primary" :disabled="saving || !comment.trim()">
                <app-icon name="message-square" :size="16"></app-icon>Comment
              </b-button>
            </div>
          </b-form>
        </section>

        <!-- Activity -->
        <section class="d-activity" aria-labelledby="activity-heading">
          <div class="d-activity-head">
            <h3 id="activity-heading" class="sr-overline mb-0">Activity</h3>
            <segmented-control v-model="activityFilter" :options="activityOptions" label="Show activity"></segmented-control>
          </div>
          <div class="sr-card sr-card-body">
            <ticket-timeline :activities="filteredActivities" :agents-by-id="agentsById" :empty-text="activityEmpty"></ticket-timeline>
          </div>
        </section>
      </div>

      <!-- ---- Side ---- -->
      <aside class="detail-side">
        <section class="sr-card sr-card-body side-card" aria-label="Customer and details">
          <div class="side-block">
            <h3 class="sr-overline">Customer</h3>
            <div class="customer">
              <div class="customer-text">
                <div class="customer-name">{{ ticket.contactName || "Unknown" }}</div>
                <div class="customer-phone">
                  <app-icon name="phone" :size="14"></app-icon>
                  <span class="sr-num">{{ ticket.contactMobile }}</span>
                  <icon-button icon="copy" label="Copy mobile number" size="sm" class="copy-btn" @click="copy(ticket.contactMobile, 'Mobile number copied')"></icon-button>
                </div>
                <div v-if="ticket.reference" class="customer-ref"><span class="text-muted">Ref</span> {{ ticket.reference }}</div>
              </div>
              <a :href="`tel:${ticket.contactMobile}`" class="call-btn" :aria-label="`Call ${ticket.contactName || 'customer'}`">
                <app-icon name="phone" :size="18"></app-icon>
              </a>
            </div>
          </div>

          <div class="side-block">
            <label :for="`assignee-${ticket.code}`" class="sr-overline">Assignee</label>
            <b-form-select :id="`assignee-${ticket.code}`" :value="ticket.assignedAgentId" :options="assigneeOptions" :disabled="saving" @change="assign"></b-form-select>
            <b-button
              v-if="me && me.orgId && ticket.assignedAgentId !== me.id && ticket.outcome === 'open'"
              variant="link"
              size="sm"
              class="px-0 mt-1"
              @click="assign(me.id)"
            >Assign to me</b-button>
          </div>

          <div class="side-block">
            <label :for="`priority-${ticket.code}`" class="sr-overline">Priority</label>
            <b-form-select :id="`priority-${ticket.code}`" :value="ticket.priority" :options="priorityOptions" :disabled="saving" @change="update({ priority: $event })"></b-form-select>
          </div>

          <div v-if="ticket.outcome === 'open'" class="side-block">
            <h3 class="sr-overline">Next follow-up</h3>
            <b-form v-if="editingFollowUp" class="followup-form" @submit.prevent="saveFollowUp">
              <label :for="`fu-at-${ticket.code}`" class="sr-visually-hidden">Follow up on</label>
              <input :id="`fu-at-${ticket.code}`" v-model="followUpDraft" type="datetime-local" class="form-control" required />
              <label :for="`fu-note-${ticket.code}`" class="sr-visually-hidden">Note</label>
              <b-form-input :id="`fu-note-${ticket.code}`" v-model.trim="followUpNoteDraft" maxlength="200" placeholder="What's it about? e.g. call after 5 pm"></b-form-input>
              <div class="quick-times" role="group" aria-label="Quick times">
                <button v-for="q in quickTimes" :key="q.key" type="button" class="quick-time" @click="followUpDraft = q.at().format('YYYY-MM-DDTHH:mm')">{{ q.label }}</button>
              </div>
              <div class="followup-actions">
                <b-button type="submit" variant="primary" size="sm" :disabled="!followUpDraft || saving">Save</b-button>
                <b-button variant="ghost" size="sm" @click="editingFollowUp = false">Cancel</b-button>
              </div>
            </b-form>
            <div v-else-if="ticket.nextFollowUpAt" class="followup-current">
              <span class="followup-chip" :class="{ overdue: isPast(ticket.nextFollowUpAt) }">
                <app-icon name="alarm-clock" :size="15"></app-icon>
                {{ formatRelativeTime(ticket.nextFollowUpAt) }}<template v-if="isPast(ticket.nextFollowUpAt)"> · overdue</template>
              </span>
              <p v-if="ticket.followUpNote" class="followup-note">{{ ticket.followUpNote }}</p>
              <div class="followup-actions">
                <b-button variant="outline-secondary" size="sm" :disabled="saving" @click="update({ nextFollowUpAt: null })">
                  <app-icon name="check" :size="15"></app-icon>Mark done
                </b-button>
                <b-button variant="ghost" size="sm" @click="startFollowUpEdit">Change</b-button>
              </div>
            </div>
            <b-button v-else variant="outline-secondary" size="sm" @click="startFollowUpEdit">
              <app-icon name="plus" :size="15"></app-icon>Set follow-up
            </b-button>
          </div>

          <div class="side-block">
            <h3 class="sr-overline">Details</h3>
            <dl class="details">
              <template v-if="ticket.outcome === 'open' && ticket.slaDueAt">
                <dt>SLA due</dt>
                <dd :class="{ 'text-overdue': isPast(ticket.slaDueAt) }">{{ formatTime(ticket.slaDueAt) }}{{ isPast(ticket.slaDueAt) ? " · breached" : "" }}</dd>
              </template>
              <dt>Created</dt>
              <dd>
                {{ formatTime(ticket.createdAt) }}
                <template v-if="ticket.createdBy"><br /><span class="text-muted">by {{ ticket.createdBy.name }}</span></template>
                <template v-else-if="ticket.createdByApiClient"><br /><span class="text-muted">by {{ ticket.createdByApiClient.name }} (API)</span></template>
              </dd>
              <dt>Last moved</dt>
              <dd>{{ formatTime(ticket.stageChangedAt) }}</dd>
              <template v-if="ticket.closedAt">
                <dt>Closed</dt>
                <dd>{{ formatTime(ticket.closedAt) }}</dd>
              </template>
            </dl>
          </div>
        </section>

        <section v-if="related.length" class="sr-card sr-card-body" aria-labelledby="related-heading">
          <h3 id="related-heading" class="sr-overline">Also open for this customer</h3>
          <ul class="related">
            <li v-for="r in related" :key="r.id">
              <a :href="ticketHref(r.code)" class="related-link" @click="openRelated(r.code, $event)">
                <span class="related-top">
                  <span class="sr-code">{{ r.code }}</span>
                  <stage-chip :stage="r.stage"></stage-chip>
                </span>
                <span class="related-title">{{ r.title }}</span>
                <span v-if="r.pipeline" class="related-meta">{{ r.pipeline.name }}</span>
              </a>
            </li>
          </ul>
        </section>
      </aside>
    </div>

    <disposition-modal :stage="targetStage" :saving="saving" @close="targetStage = null" @submit="applyDisposition"></disposition-modal>
  </div>
</template>

<script>
import moment from "moment";
import toast from "@/toast";
import StageChip from "@/components/StageChip.vue";
import TicketTimeline from "@/components/TicketTimeline.vue";
import DispositionModal from "@/components/DispositionModal.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import IconButton from "@/components/ui/IconButton.vue";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import {
  srApi,
  srState,
  loadPipelines,
  findPipeline,
  asArray,
  emitTicketsChanged,
  PRIORITIES,
  FOLLOW_UP_QUICK,
  outcomeMeta,
  formatTime,
  formatRelativeTime,
  isPast,
  defaultFollowUpLocal,
  ticketPath,
} from "@/services/srTickets";

export default {
  name: "TicketDetail",
  components: { StageChip, TicketTimeline, DispositionModal, EmptyState, IconButton, SegmentedControl },
  props: {
    code: { type: String, required: true },
    inDialog: { type: Boolean, default: false },
  },
  data() {
    return {
      ticket: null,
      loading: false,
      notFound: false,
      saving: false,
      agents: [],
      comment: "",
      targetStage: null,
      editingTitle: false,
      titleDraft: "",
      editingFollowUp: false,
      followUpDraft: "",
      followUpNoteDraft: "",
      quickTimes: FOLLOW_UP_QUICK,
      related: [],
      activityFilter: "all",
      activityOptions: [
        { value: "all", label: "All" },
        { value: "comments", label: "Comments" },
        { value: "updates", label: "Updates" },
      ],
    };
  },
  computed: {
    me() {
      return this.$store.getters.getLoggedInUser;
    },
    pipeline() {
      return this.ticket && srState.pipelines.length ? findPipeline(this.ticket.pipelineId) : null;
    },
    // The funnel's dispositions: open ones, then the ones that close the SR.
    // The current one is shown (marked) in its group.
    stageGroups() {
      const all = (this.pipeline && this.pipeline.stages) || [];
      const closing = this.ticket.outcome !== "open";
      return [
        { key: "open", label: closing ? "Reopen as" : "", stages: all.filter((s) => s.outcome === "open") },
        { key: "close", label: closing ? "Closed as" : "Close as", stages: all.filter((s) => s.outcome !== "open") },
      ].filter((g) => g.stages.length);
    },
    agentsById() {
      return this.agents.reduce((map, a) => ({ ...map, [a.id]: a.name }), {});
    },
    // Active agents, plus the current assignee even if they've been deactivated.
    assigneeOptions() {
      const active = this.agents.filter((a) => a.status === 1);
      const current = this.ticket.assignee;
      const options = active.map((a) => ({ value: a.id, text: a.name }));
      if (current && !active.some((a) => a.id === current.id)) options.unshift({ value: current.id, text: `${current.name} (inactive)`, disabled: true });
      return [{ value: null, text: "Unassigned" }, ...options];
    },
    priorityOptions() {
      return PRIORITIES.map((p) => ({ value: p.value, text: p.text }));
    },
    filteredActivities() {
      const all = (this.ticket && this.ticket.activities) || [];
      if (this.activityFilter === "comments") return all.filter((a) => a.type === "comment");
      if (this.activityFilter === "updates") return all.filter((a) => a.type !== "comment");
      return all;
    },
    activityEmpty() {
      return this.activityFilter === "comments" ? "No comments yet." : "No activity yet.";
    },
  },
  watch: {
    // The dialog reuses this component when moving to a related SR.
    code() {
      this.ticket = null;
      this.related = [];
      this.comment = "";
      this.editingTitle = false;
      this.editingFollowUp = false;
      this.activityFilter = "all";
      this.load();
    },
  },
  created() {
    loadPipelines().catch(() => {});
    srApi
      .agents()
      .then(({ data }) => (this.agents = asArray(data, "agents")))
      .catch(() => {});
    this.load();
  },
  methods: {
    outcomeMeta,
    formatTime,
    formatRelativeTime,
    isPast,
    async load() {
      this.loading = true;
      try {
        const { data } = await srApi.ticket(this.code, { suppressErrorToast: true });
        this.ticket = data;
        this.notFound = false;
        this.loadRelated();
      } catch (error) {
        if (error.response && error.response.status === 404) this.notFound = true;
        else toast.error("Couldn't load the SR.");
      } finally {
        this.loading = false;
      }
    },
    // Other open SRs with the same mobile (list search by number).
    async loadRelated() {
      const { code, contactMobile } = this.ticket;
      try {
        const { data } = await srApi.tickets({ q: contactMobile, outcome: "open", limit: 6 }, { suppressErrorToast: true });
        if (!this.ticket || this.ticket.code !== code) return;
        this.related = asArray(data, "tickets").filter((t) => t.code !== code && t.contactMobile === contactMobile);
      } catch (e) {
        this.related = [];
      }
    },
    // Every write: run it, reload the SR (for the timeline), tell the lists.
    async run(request, success) {
      if (this.saving) return false;
      this.saving = true;
      try {
        await request();
        if (success) toast.success(success);
        emitTicketsChanged();
        await this.load();
        return true;
      } catch (e) {
        return false; // toasted by the interceptor
      } finally {
        this.saving = false;
      }
    },
    async applyDisposition(body) {
      const stage = this.targetStage;
      const ok = await this.run(() => srApi.changeStage(this.ticket.code, body), `Marked as ${stage.name}`);
      if (ok) this.targetStage = null;
    },
    assign(agentId) {
      return this.run(() => srApi.assign(this.ticket.code, agentId), agentId ? null : "Unassigned");
    },
    update(body) {
      return this.run(() => srApi.update(this.ticket.code, body));
    },
    async addComment() {
      const text = this.comment.trim();
      if (!text) return;
      if (await this.run(() => srApi.comment(this.ticket.code, text))) this.comment = "";
    },
    startTitleEdit() {
      this.titleDraft = this.ticket.title;
      this.editingTitle = true;
    },
    async saveTitle() {
      if (!this.titleDraft.trim()) return;
      if (await this.update({ title: this.titleDraft.trim() })) this.editingTitle = false;
    },
    startFollowUpEdit() {
      this.followUpDraft = this.ticket.nextFollowUpAt ? moment(this.ticket.nextFollowUpAt).format("YYYY-MM-DDTHH:mm") : defaultFollowUpLocal();
      this.followUpNoteDraft = this.ticket.followUpNote || "";
      this.editingFollowUp = true;
    },
    async saveFollowUp() {
      const ok = await this.update({ nextFollowUpAt: new Date(this.followUpDraft).toISOString(), followUpNote: this.followUpNoteDraft || null });
      if (ok) this.editingFollowUp = false;
    },

    // ---- UI only ----
    stageHint(s) {
      const rules = [s.requiresReason && "needs a reason", s.requiresFollowUp && "needs a follow-up time"].filter(Boolean);
      return rules.length ? `${s.name} ${rules.join(" and ")}` : null;
    },
    ticketHref(code) {
      return this.$router.resolve(ticketPath(code)).href;
    },
    // Plain click: let the parent decide (dialog switches SR); modified click: browser default.
    openRelated(code, event) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
      event.preventDefault();
      this.$emit("open-ticket", code);
    },
    copyLink() {
      this.copy(window.location.origin + this.ticketHref(this.ticket.code), "Link copied");
    },
    async copy(text, message) {
      try {
        await navigator.clipboard.writeText(text);
        toast.success(message);
      } catch (e) {
        toast.error("Couldn't copy. Select the text and copy it manually.");
      }
    },
  },
};
</script>

<style scoped>
.detail-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  align-items: start;
  gap: var(--sr-space-6);
}
.detail-main {
  display: flex;
  flex-direction: column;
  gap: var(--sr-space-5);
  min-width: 0;
}
.detail-side {
  position: sticky;
  top: calc(var(--sr-topbar-h) + var(--sr-space-6));
  display: flex;
  flex-direction: column;
  gap: var(--sr-space-4);
}
.in-dialog .detail-side {
  top: 0;
}

/* Head */
.d-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sr-space-2) var(--sr-space-3);
  margin-bottom: var(--sr-space-3);
}
.d-meta .sr-code {
  font-size: var(--sr-text-base);
}
.d-meta-text {
  font-size: var(--sr-text-sm);
  color: var(--sr-text-muted);
}
.d-meta-text a {
  color: var(--sr-text-secondary);
  font-weight: var(--sr-weight-medium);
}
.d-share {
  margin-left: auto;
}
.d-title-row {
  display: flex;
  align-items: flex-start;
  gap: var(--sr-space-2);
}
.d-title {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: var(--sr-text-xl);
  font-weight: var(--sr-weight-semibold);
  line-height: 1.35;
  letter-spacing: -0.015em;
  overflow-wrap: anywhere;
}
.d-title-form .form-control {
  height: 44px;
  font-size: var(--sr-text-md);
}
.d-title-actions {
  display: flex;
  gap: var(--sr-space-2);
  margin-top: var(--sr-space-2);
}

/* Dispositions */
.stage-buttons {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sr-space-2);
}
.stage-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--sr-space-2);
  min-height: var(--sr-control-h);
  padding: 0 var(--sr-space-3);
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-medium);
  color: var(--sr-gray-700);
  background: var(--sr-surface);
  border: 1px solid var(--sr-border-strong);
  border-radius: var(--sr-radius);
  box-shadow: var(--sr-shadow-xs);
  transition: background-color var(--sr-duration) var(--sr-ease), border-color var(--sr-duration) var(--sr-ease);
}
.stage-btn:hover:not(:disabled) {
  background: var(--sr-gray-50);
  border-color: var(--sr-gray-400);
}
.stage-btn:disabled:not(.current) {
  opacity: 0.5;
  cursor: not-allowed;
}
.stage-btn.current {
  color: #fff;
  background: var(--sr-gray-800);
  border-color: var(--sr-gray-800);
  cursor: default;
}
.stage-dot {
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: var(--sr-radius-pill);
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.6);
}
.stage-outcome {
  font-size: var(--sr-text-xs);
  color: var(--sr-text-muted);
}
.current .stage-outcome {
  color: var(--sr-gray-300);
}
.stage-rule {
  color: var(--sr-text-muted);
}
.current .stage-rule {
  color: var(--sr-gray-300);
}
.stage-group + .stage-group {
  margin-top: var(--sr-space-4);
}
.stage-group-label {
  display: block;
  margin-bottom: var(--sr-space-2);
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-medium);
  color: var(--sr-text-muted);
}
.d-reason {
  display: flex;
  gap: var(--sr-space-2);
  margin: var(--sr-space-4) 0 0;
  padding: var(--sr-space-3);
  font-size: var(--sr-text-sm);
  color: var(--sr-text-secondary);
  background: var(--sr-gray-50);
  border-radius: var(--sr-radius);
}
.d-reason .app-icon {
  flex-shrink: 0;
  margin-top: 2px;
}

/* Comment */
.d-comment-foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--sr-space-3);
  margin-top: var(--sr-space-3);
}
.d-comment-foot .sr-meta {
  margin-right: auto;
}

/* Activity */
.d-activity-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sr-space-3);
  margin-bottom: var(--sr-space-3);
}

/* Side */
.side-card {
  display: flex;
  flex-direction: column;
  gap: var(--sr-space-5);
}
.side-block .sr-overline {
  display: block;
  margin-bottom: var(--sr-space-2);
}
.customer {
  display: flex;
  align-items: flex-start;
  gap: var(--sr-space-3);
}
.customer-text {
  flex: 1;
  min-width: 0;
}
.customer-name {
  font-size: var(--sr-text-md);
  font-weight: var(--sr-weight-semibold);
  overflow-wrap: anywhere;
}
.customer-phone {
  display: flex;
  align-items: center;
  gap: var(--sr-space-1);
  margin-top: 2px;
  font-weight: var(--sr-weight-medium);
  color: var(--sr-text-secondary);
}
.copy-btn {
  margin-left: var(--sr-space-1);
}
.customer-ref {
  margin-top: var(--sr-space-1);
  font-size: var(--sr-text-sm);
}
.call-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  color: #fff;
  background: #22a55b;
  border-radius: var(--sr-radius);
  box-shadow: var(--sr-shadow-xs);
  transition: background-color var(--sr-duration) var(--sr-ease);
}
.call-btn:hover {
  color: #fff;
  background: var(--sr-success);
}
.followup-form {
  display: flex;
  flex-direction: column;
  gap: var(--sr-space-2);
}
.quick-times {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sr-space-2);
}
.quick-time {
  min-height: 30px;
  padding: 0 var(--sr-space-3);
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-medium);
  color: var(--sr-gray-700);
  background: var(--sr-surface);
  border: 1px solid var(--sr-border-strong);
  border-radius: var(--sr-radius-pill);
  transition: background-color var(--sr-duration) var(--sr-ease), color var(--sr-duration) var(--sr-ease);
}
.quick-time:hover {
  color: var(--sr-primary);
  background: var(--sr-primary-soft);
  border-color: var(--sr-primary-soft-hover);
}
.followup-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sr-space-2);
  margin-top: var(--sr-space-1);
}
.followup-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--sr-space-2);
  padding: var(--sr-space-1) var(--sr-space-3);
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-medium);
  color: var(--sr-info);
  background: var(--sr-info-bg);
  border-radius: var(--sr-radius-pill);
}
.followup-chip.overdue {
  color: var(--sr-danger);
  background: var(--sr-danger-bg);
}
.followup-note {
  margin: var(--sr-space-2) 0 0;
  font-size: var(--sr-text-sm);
  color: var(--sr-text-secondary);
}
.details {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: var(--sr-space-2) var(--sr-space-4);
  margin: 0;
  font-size: var(--sr-text-sm);
}
.details dt {
  font-weight: var(--sr-weight-regular);
  color: var(--sr-text-muted);
}
.details dd {
  margin: 0;
  color: var(--sr-text);
}
.related {
  display: flex;
  flex-direction: column;
  gap: var(--sr-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.related-link {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0 calc(var(--sr-space-2) * -1);
  padding: var(--sr-space-2);
  color: var(--sr-text);
  border-radius: var(--sr-radius);
  transition: background-color var(--sr-duration) var(--sr-ease);
}
.related-link:hover {
  color: var(--sr-text);
  text-decoration: none;
  background: var(--sr-gray-50);
}
.related-top {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
}
.related-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--sr-text-sm);
}
.related-meta {
  font-size: var(--sr-text-xs);
  color: var(--sr-text-muted);
}

/* One column below lg: head, dispositions, customer/details, comment, activity. */
@media (max-width: 991.98px) {
  .detail-grid {
    display: flex;
    flex-direction: column;
    gap: var(--sr-space-4);
  }
  .detail-main {
    display: contents;
  }
  .detail-side {
    position: static;
    order: 3;
    width: 100%;
  }
  .d-head {
    order: 1;
  }
  .d-stage {
    order: 2;
  }
  .d-comment {
    order: 4;
  }
  .d-activity {
    order: 5;
  }
  .d-head,
  .d-stage,
  .d-comment,
  .d-activity {
    width: 100%;
  }
}
@media (max-width: 575.98px) {
  .d-title {
    font-size: var(--sr-text-lg);
  }
  .d-share {
    width: 44px;
    padding: 0;
  }
  .d-activity-head {
    flex-wrap: wrap;
  }
}
</style>
