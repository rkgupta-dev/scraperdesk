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
          <div class="d-top">
            <div class="d-meta">
              <span v-if="!inDialog" class="sr-code">{{ ticket.code }}</span>
              <router-link v-if="ticket.pipeline" :to="{ path: '/dashboard/tickets', query: { pipeline: ticket.pipeline.slug } }">{{ ticket.pipeline.name }}</router-link>
              <span class="d-channel"><app-icon :name="channelMeta(ticket.channel).icon" :size="14"></app-icon>{{ channelMeta(ticket.channel).text }}</span>
              <span>Created {{ formatRelativeTime(ticket.createdAt) }}</span>
            </div>
            <div class="d-tools">
              <icon-button icon="link" label="Copy link" size="sm" @click="copyLink"></icon-button>
            <b-dropdown right variant="ghost" size="sm" no-caret toggle-class="d-more" title="More actions">
              <template #button-content><app-icon name="ellipsis" :size="16"></app-icon><span class="sr-visually-hidden">More actions</span></template>
              <b-dropdown-item v-if="can('ticket:merge')" @click="mergeOpen = true"><app-icon name="git-merge" :size="15"></app-icon>Merge into another SR</b-dropdown-item>
              <b-dropdown-item v-if="can('ticket:update') && ticket.active" @click="snoozeOpen = true"><app-icon name="pause" :size="15"></app-icon>Snooze</b-dropdown-item>
              <b-dropdown-item v-if="can('ticket:update')" @click="parentOpen = true"><app-icon name="link" :size="15"></app-icon>{{ ticket.parent ? "Change parent SR" : "Link to a parent SR" }}</b-dropdown-item>
              <b-dropdown-item v-if="can('ticket:update')" @click="classify"><app-icon name="sparkles" :size="15"></app-icon>Tag and prioritise with AI</b-dropdown-item>
              <b-dropdown-item v-if="['solved', 'closed'].includes(ticket.status)" @click="suggestFaq"><app-icon name="bot" :size="15"></app-icon>Suggest as an FAQ for the bot</b-dropdown-item>
              <b-dropdown-item v-if="can('ticket:reply') && ticket.conversationRef" @click="openActions"><app-icon name="zap" :size="15"></app-icon>Run a client action</b-dropdown-item>
              <template v-if="can('ticket:delete')">
                <b-dropdown-divider></b-dropdown-divider>
                <b-dropdown-item variant="danger" @click="remove"><app-icon name="trash-2" :size="15"></app-icon>Delete SR</b-dropdown-item>
              </template>
            </b-dropdown>
            </div>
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

          <!-- Status (T2), disposition, and the one next step -->
          <div class="d-bar">
            <b-dropdown variant="outline-secondary" no-caret class="pick" toggle-class="pick-toggle" menu-class="pick-menu" :disabled="saving || ticket.status === 'closed' || !can('ticket:update')">
              <template #button-content>
                <span class="pick-label">Status</span>
                <status-badge :status="ticket.status"></status-badge>
                <app-icon name="chevron-down" :size="15" class="pick-chevron"></app-icon>
              </template>
              <b-dropdown-item-button v-for="st in statuses" :key="st.value" :active="st.value === ticket.status" @click="pickStatus(st.value)">
                <span class="pick-item">
                  <span class="pick-name">{{ st.text }}</span>
                  <span class="pick-hint">{{ st.hint }}</span>
                </span>
                <app-icon v-if="st.value === ticket.status" name="check" :size="15" class="pick-check"></app-icon>
              </b-dropdown-item-button>
            </b-dropdown>

            <b-dropdown variant="outline-secondary" no-caret class="pick" toggle-class="pick-toggle" menu-class="pick-menu" :disabled="saving || !stageGroups.length">
              <template #button-content>
                <span class="pick-label">Disposition</span>
                <span class="stage-dot" :style="{ background: ticket.stage ? ticket.stage.color : null }" aria-hidden="true"></span>
                <span class="pick-value">{{ ticket.stage ? ticket.stage.name : "None" }}</span>
                <app-icon name="chevron-down" :size="15" class="pick-chevron"></app-icon>
              </template>
              <b-dropdown-group v-for="g in stageGroups" :key="g.key" :header="g.label">
                <b-dropdown-item-button v-for="s in g.stages" :key="s.id" :active="s.id === ticket.stageId" @click="pickStage(s)">
                  <span class="stage-dot" :style="{ background: s.color }" aria-hidden="true"></span>
                  <span class="pick-item">
                    <span class="pick-name">{{ s.name }}</span>
                    <span v-if="stageHint(s)" class="pick-hint">{{ stageHint(s) }}</span>
                  </span>
                  <app-icon v-if="s.id === ticket.stageId" name="check" :size="15" class="pick-check"></app-icon>
                </b-dropdown-item-button>
              </b-dropdown-group>
            </b-dropdown>

            <template v-if="can('ticket:update')">
              <b-button v-if="ticket.active" variant="outline-secondary" class="d-next" :disabled="saving" title="Shortcut: S" @click="setStatus('solved')">
                <app-icon name="circle-check" :size="16"></app-icon>Mark solved
              </b-button>
              <b-button v-else-if="ticket.status !== 'closed'" variant="outline-secondary" class="d-next" :disabled="saving" @click="pickStatus('open')">
                <app-icon name="rotate-ccw" :size="16"></app-icon>Reopen
              </b-button>
            </template>
          </div>

          <p v-if="ticket.mergedInto" class="d-notice">
            <app-icon name="git-merge" :size="15"></app-icon>Merged into
            <a :href="ticketHref(ticket.mergedInto)" @click="openRelated(ticket.mergedInto, $event)">{{ ticket.mergedInto }}</a>
          </p>
          <p v-else-if="ticket.followUpOf" class="d-notice">
            <app-icon name="external-link" :size="15"></app-icon>Follows up on
            <a :href="ticketHref(ticket.followUpOf)" @click="openRelated(ticket.followUpOf, $event)">{{ ticket.followUpOf }}</a>
          </p>
          <p v-if="ticket.snoozedUntil" class="d-notice">
            <app-icon name="pause" :size="15"></app-icon>Snoozed until {{ formatRelativeTime(ticket.snoozedUntil) }}
            <b-button variant="link" size="sm" class="p-0" @click="update({ snoozedUntil: null })">Unsnooze</b-button>
          </p>
          <p v-if="ticket.outcome !== 'open' && ticket.outcomeReason" class="d-notice">
            <app-icon name="info" :size="15"></app-icon>
            <span><strong>Closing reason:</strong> {{ ticket.outcomeReason }}</span>
          </p>
        </section>

        <!-- Conversation, reply and notes (I1–I3) -->
        <conversation-panel
          ref="conversation"
          class="d-comment"
          :ticket="ticket"
          :agents="agents"
          @changed="load"
          @split="splitText = $event"
        ></conversation-panel>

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
                <div v-if="ticket.contactMobile" class="customer-phone">
                  <app-icon name="phone" :size="14"></app-icon>
                  <span class="sr-num">{{ ticket.contactMobile }}</span>
                  <icon-button v-if="!ticket.masked" icon="copy" label="Copy mobile number" size="sm" class="copy-btn" @click="copy(ticket.contactMobile, 'Mobile number copied')"></icon-button>
                </div>
                <div v-if="ticket.contactEmail" class="customer-phone">
                  <app-icon name="mail" :size="14"></app-icon>
                  <span class="text-truncate">{{ ticket.contactEmail }}</span>
                </div>
                <div v-if="ticket.language" class="customer-ref"><span class="text-muted">Language</span> {{ ticket.language }}</div>
                <div v-if="ticket.reference" class="customer-ref"><span class="text-muted">Ref</span> {{ ticket.reference }}</div>
              </div>
              <a v-if="ticket.contactMobile && !ticket.masked" :href="`tel:${ticket.contactMobile}`" class="call-btn" :aria-label="`Call ${ticket.contactName || 'customer'}`">
                <app-icon name="phone" :size="18"></app-icon>
              </a>
            </div>
          </div>

          <div v-if="ticket.slaState" class="side-block">
            <h3 class="sr-overline">SLA · {{ ticket.slaState.policyName }}</h3>
            <ul class="sla-list">
              <li v-for="t in slaRows" :key="t.key" :class="`sla-${t.state}`">
                <span class="sla-name">{{ t.text }}</span>
                <span class="sla-time" :title="`Due ${formatTime(t.dueAt)}`">{{ t.label }}</span>
              </li>
            </ul>
            <p v-if="ticket.slaState.paused" class="sr-meta mb-0">Paused while {{ statusText(ticket.status).toLowerCase() }}.</p>
          </div>

          <div class="side-rows">
            <div class="side-row">
              <label :for="`team-${ticket.code}`">Team</label>
              <b-form-select :id="`team-${ticket.code}`" :value="ticket.teamId" :options="teamOptions" :disabled="saving || !can('ticket:update')" @change="update({ teamId: $event })"></b-form-select>
            </div>
            <div class="side-row">
              <label :for="`assignee-${ticket.code}`">Assignee</label>
              <b-form-select :id="`assignee-${ticket.code}`" :value="ticket.assignedAgentId" :options="assigneeOptions" :disabled="saving" @change="assign"></b-form-select>
              <b-button
                v-if="me && me.orgId && ticket.assignedAgentId !== me.id && ticket.outcome === 'open'"
                variant="link"
                size="sm"
                class="side-row-extra"
                @click="assign(me.id)"
              >Assign to me</b-button>
            </div>
            <div class="side-row">
              <label :for="`priority-${ticket.code}`">Priority</label>
              <b-form-select :id="`priority-${ticket.code}`" :value="ticket.priority" :options="priorityOptions" :disabled="saving" @change="update({ priority: $event })"></b-form-select>
            </div>
          </div>

          <div class="side-block">
            <label :for="`tags-${ticket.code}`" class="sr-overline">Tags</label>
            <b-form-tags
              :input-id="`tags-${ticket.code}`"
              :value="ticket.tags || []"
              separator=" ,"
              placeholder="Add a tag"
              remove-on-delete
              add-on-change
              tag-variant="light"
              :disabled="saving || !can('ticket:update')"
              @input="update({ tags: $event })"
            ></b-form-tags>
          </div>

          <div v-for="f in customFields" :key="f.key" class="side-block">
            <label :for="`cf-${f.key}-${ticket.code}`" class="sr-overline">{{ f.label }}<span v-if="f.requiredOnSolve" class="text-danger"> *</span></label>
            <b-form-checkbox v-if="f.type === 'checkbox'" :id="`cf-${f.key}-${ticket.code}`" :checked="fieldValue(f) === true" :disabled="saving" @change="saveField(f, $event)">Yes</b-form-checkbox>
            <b-form-select v-else-if="f.type === 'dropdown'" :id="`cf-${f.key}-${ticket.code}`" :value="fieldValue(f)" :options="[{ value: null, text: '—' }, ...f.options]" :disabled="saving" @change="saveField(f, $event)"></b-form-select>
            <b-form-input
              v-else
              :id="`cf-${f.key}-${ticket.code}`"
              :value="fieldValue(f)"
              :type="f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'"
              :disabled="saving"
              lazy
              @change="saveField(f, $event)"
            ></b-form-input>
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
              <template v-if="ticket.firstRespondedAt">
                <dt>First reply</dt>
                <dd>{{ formatTime(ticket.firstRespondedAt) }}</dd>
              </template>
              <template v-if="ticket.solvedAt">
                <dt>Solved</dt>
                <dd>{{ formatTime(ticket.solvedAt) }}</dd>
              </template>
              <template v-if="ticket.csat">
                <dt>Rating</dt>
                <dd><app-icon name="star" :size="13"></app-icon> {{ ticket.csat.score }}/5<template v-if="ticket.csat.comment"><br /><span class="text-muted">“{{ ticket.csat.comment }}”</span></template></dd>
              </template>
              <template v-if="ticket.parent">
                <dt>Parent</dt>
                <dd><a :href="ticketHref(ticket.parent.code)" @click="openRelated(ticket.parent.code, $event)">{{ ticket.parent.code }}</a> {{ ticket.parent.title }}</dd>
              </template>
              <template v-if="ticket.children && ticket.children.length">
                <dt>Children</dt>
                <dd>
                  <span v-for="c in ticket.children" :key="c.code" class="d-block">
                    <a :href="ticketHref(c.code)" @click="openRelated(c.code, $event)">{{ c.code }}</a> · {{ statusText(c.status) }}
                  </span>
                </dd>
              </template>
              <template v-if="ticket.closedAt">
                <dt>Closed</dt>
                <dd>{{ formatTime(ticket.closedAt) }}</dd>
              </template>
            </dl>
          </div>
        </section>

        <customer-panel :ticket="ticket" @open-ticket="$emit('open-ticket', $event)"></customer-panel>
      </aside>
    </div>

    <disposition-modal :stage="targetStage" :saving="saving" @close="targetStage = null" @submit="applyDisposition"></disposition-modal>

    <b-modal v-model="mergeOpen" title="Merge into another SR" ok-title="Merge" :ok-disabled="!mergeInto.trim() || saving" centered @ok.prevent="merge">
      <p class="sr-meta">Only SRs of the same customer can be merged. This SR is closed and its tags, fields and files move to the other one.</p>
      <b-form-group label="SR code" label-for="merge-into" class="mb-0">
        <b-form-input id="merge-into" v-model="mergeInto" placeholder="e.g. SR000012" autocomplete="off"></b-form-input>
      </b-form-group>
    </b-modal>
    <b-modal v-model="parentOpen" title="Parent SR" ok-title="Save" centered @ok.prevent="saveParent">
      <p class="sr-meta">For one problem that affects many customers (an outage): solving the parent solves its children.</p>
      <b-form-group label="Parent SR code (empty to unlink)" label-for="parent-code" class="mb-0">
        <b-form-input id="parent-code" v-model="parentCode" autocomplete="off"></b-form-input>
      </b-form-group>
    </b-modal>
    <b-modal v-model="snoozeOpen" title="Snooze until" ok-title="Snooze" :ok-disabled="!snoozeAt" centered @ok.prevent="snooze">
      <p class="sr-meta">It leaves the open lists and comes back to you then (or when the customer writes).</p>
      <input id="snooze-at" v-model="snoozeAt" type="datetime-local" class="form-control" aria-label="Snooze until" />
      <div class="quick-times mt-2" role="group" aria-label="Quick times">
        <button v-for="q in quickTimes" :key="q.key" type="button" class="quick-time" @click="snoozeAt = q.at().format('YYYY-MM-DDTHH:mm')">{{ q.label }}</button>
      </div>
    </b-modal>
    <b-modal :visible="!!splitText" title="New SR from this message" ok-title="Create SR" centered @hidden="splitText = null" @ok.prevent="split">
      <blockquote class="d-quote">{{ splitText }}</blockquote>
      <b-form-group label="Title" label-for="split-title" class="mb-0">
        <b-form-input id="split-title" v-model="splitTitle" maxlength="200" :placeholder="(splitText || '').slice(0, 80)"></b-form-input>
      </b-form-group>
    </b-modal>
    <b-modal v-model="faqOpen" title="Suggest an FAQ for the bot" ok-title="Send to scraperAI" :ok-disabled="!faq.question || !faq.answer" centered @ok.prevent="sendFaq">
      <p class="sr-meta">It goes to scraperAI's knowledge gaps for review before the bot uses it.</p>
      <b-form-group label="Question" label-for="faq-q"><b-form-input id="faq-q" v-model="faq.question"></b-form-input></b-form-group>
      <b-form-group label="Answer" label-for="faq-a" class="mb-0"><b-form-textarea id="faq-a" v-model="faq.answer" rows="4"></b-form-textarea></b-form-group>
    </b-modal>
    <b-modal v-model="actionsOpen" title="Run a client action" hide-footer centered>
      <p v-if="!clientActions.length" class="sr-meta mb-0">No actions available.</p>
      <b-list-group v-else>
        <b-list-group-item v-for="a in clientActions" :key="a.id" button @click="runAction(a)">{{ a.name }}</b-list-group-item>
      </b-list-group>
    </b-modal>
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
import StatusBadge from "@/components/desk/StatusBadge.vue";
import ConversationPanel from "@/components/desk/ConversationPanel.vue";
import CustomerPanel from "@/components/desk/CustomerPanel.vue";
import { confirmDialog } from "@/components/ui/confirm";
import { onLive } from "@/services/live";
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
  STATUSES,
  SLA_TARGETS,
  statusMeta,
  channelMeta,
  slaText,
  can,
  deskState,
  loadDesk,
  navigate,
} from "@/services/srTickets";

export default {
  name: "TicketDetail",
  components: { StageChip, TicketTimeline, DispositionModal, EmptyState, IconButton, SegmentedControl, StatusBadge, ConversationPanel, CustomerPanel },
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
      targetStage: null,
      editingTitle: false,
      titleDraft: "",
      editingFollowUp: false,
      followUpDraft: "",
      followUpNoteDraft: "",
      quickTimes: FOLLOW_UP_QUICK,
      activityFilter: "all",
      activityOptions: [
        { value: "all", label: "All" },
        { value: "comments", label: "Notes" },
        { value: "updates", label: "Updates" },
      ],
      statuses: STATUSES,
      customFields: [],
      mergeOpen: false,
      mergeInto: "",
      parentOpen: false,
      parentCode: "",
      snoozeOpen: false,
      snoozeAt: "",
      splitText: null,
      splitTitle: "",
      faqOpen: false,
      faq: { question: "", answer: "" },
      actionsOpen: false,
      clientActions: [],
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
        { key: "open", label: closing ? "Reopen as" : "Move to", stages: all.filter((s) => s.outcome === "open") },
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
      const notes = ["comment", "note"];
      if (this.activityFilter === "comments") return all.filter((a) => notes.includes(a.type));
      if (this.activityFilter === "updates") return all.filter((a) => !notes.includes(a.type));
      return all;
    },
    activityEmpty() {
      return this.activityFilter === "comments" ? "No notes yet." : "No activity yet.";
    },
    teamOptions() {
      return [{ value: null, text: "No team" }, ...deskState.teams.map((t) => ({ value: t.id, text: t.name }))];
    },
    slaRows() {
      const targets = (this.ticket.slaState && this.ticket.slaState.targets) || {};
      return SLA_TARGETS.filter((t) => targets[t.key]).map((t) => ({ ...t, ...targets[t.key], label: slaText(targets[t.key]) }));
    },
  },
  watch: {
    parentOpen(open) {
      if (open) this.parentCode = this.ticket.parent ? this.ticket.parent.code : "";
    },
    snoozeOpen(open) {
      if (open) this.snoozeAt = FOLLOW_UP_QUICK[3].at().format("YYYY-MM-DDTHH:mm");
    },
    mergeOpen(open) {
      if (open) this.mergeInto = "";
    },
    // The dialog reuses this component when moving to a related SR.
    code() {
      this.ticket = null;
      this.editingTitle = false;
      this.editingFollowUp = false;
      this.activityFilter = "all";
      this.load();
    },
  },
  created() {
    loadPipelines().catch(() => {});
    loadDesk().catch(() => {});
    srApi
      .list("custom-fields", { suppressErrorToast: true })
      .then(({ data }) => (this.customFields = asArray(data, "customFields").filter((f) => f.active !== false)))
      .catch(() => {});
    // Someone else changed this SR: reload (not while this view is writing).
    this.offLive = onLive("ticket.updated", (d) => {
      if (!this.ticket || d.code !== this.ticket.code || this.saving) return;
      clearTimeout(this.liveTimer);
      this.liveTimer = setTimeout(() => this.load(), 500);
    });
    srApi
      .agents()
      .then(({ data }) => (this.agents = asArray(data, "agents")))
      .catch(() => {});
    this.load();
  },
  mounted() {
    document.addEventListener("keydown", this.onShortcut);
  },
  beforeDestroy() {
    if (this.offLive) this.offLive();
    clearTimeout(this.liveTimer);
    document.removeEventListener("keydown", this.onShortcut);
  },
  methods: {
    outcomeMeta,
    formatTime,
    formatRelativeTime,
    isPast,
    channelMeta,
    can,
    statusText(s) {
      return statusMeta(s).text;
    },
    async load() {
      this.loading = true;
      try {
        const { data } = await srApi.ticket(this.code, { suppressErrorToast: true });
        this.ticket = data;
        this.notFound = false;
      } catch (error) {
        if (error.response && error.response.status === 404) this.notFound = true;
        else toast.error("Couldn't load the SR.");
      } finally {
        this.loading = false;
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
    setStatus(status) {
      return this.run(() => srApi.setStatus(this.ticket.code, status), `Status: ${statusMeta(status).text}`);
    },
    // A closing disposition holds the SR closed whatever its status, so working
    // it again needs an open disposition (which also reopens the status).
    pickStatus(status) {
      const firstOpen = this.ticket.outcome !== "open" && !["solved", "closed"].includes(status) && this.stageGroups.find((g) => g.key === "open");
      if (firstOpen) this.targetStage = firstOpen.stages[0];
      else if (status !== this.ticket.status) this.setStatus(status);
    },
    pickStage(stage) {
      if (stage.id !== this.ticket.stageId) this.targetStage = stage;
    },
    fieldValue(f) {
      const v = (this.ticket.customFields || {})[f.key];
      return v === undefined ? null : v;
    },
    saveField(f, value) {
      return this.update({ customFields: { [f.key]: value === "" ? null : value } });
    },
    async merge() {
      const into = this.mergeInto.trim().toUpperCase();
      if (await this.run(() => srApi.merge(this.ticket.code, into), `Merged into ${into}`)) {
        this.mergeOpen = false;
        this.$emit("open-ticket", into);
      }
    },
    async saveParent() {
      if (await this.update({ parentCode: this.parentCode.trim().toUpperCase() || null })) this.parentOpen = false;
    },
    async snooze() {
      if (await this.run(() => srApi.update(this.ticket.code, { snoozedUntil: new Date(this.snoozeAt).toISOString() }), "Snoozed")) this.snoozeOpen = false;
    },
    async split() {
      let code = null;
      const ok = await this.run(async () => {
        const { data } = await srApi.split(this.ticket.code, this.splitText, this.splitTitle.trim() || null);
        code = data.code;
      });
      if (ok) {
        this.splitText = null;
        this.splitTitle = "";
        toast.success(`${code} created`);
      }
    },
    classify() {
      return this.run(() => srApi.ai(this.ticket.code, "classify", { apply: true }), "Tagged with AI");
    },
    async suggestFaq() {
      try {
        const { data } = await srApi.ai(this.ticket.code, "faq");
        this.faq = { ...data.faq };
      } catch (e) {
        this.faq = { question: this.ticket.title, answer: "" };
      }
      this.faqOpen = true;
    },
    async sendFaq() {
      if (await this.run(() => srApi.ai(this.ticket.code, "faq", { ...this.faq, send: true }), "Sent to scraperAI")) this.faqOpen = false;
    },
    async openActions() {
      try {
        const { data } = await srApi.clientActions();
        this.clientActions = asArray(data, "actions");
        this.actionsOpen = true;
      } catch (e) {
        // toasted
      }
    },
    async runAction(a) {
      if (await this.run(() => srApi.runClientAction(this.ticket.code, a.id, { name: a.name }), `${a.name} done`)) this.actionsOpen = false;
    },
    async remove() {
      const ok = await confirmDialog(this, { title: `Delete ${this.ticket.code}?`, message: "The SR and its activity are deleted for good.", okTitle: "Delete", danger: true });
      if (!ok) return;
      if (await this.run(() => srApi.deleteTicket(this.ticket.code), "SR deleted")) navigate(this.$router, "/dashboard/tickets");
    },
    // I8: r reply, n note, a assign to me, s solve, ] next SR. Not while typing or with a dialog open.
    onShortcut(e) {
      if (!this.ticket || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target;
      if (t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName))) return;
      if (document.querySelector(".modal.show") && !this.inDialog) return;
      const key = e.key.toLowerCase();
      const panel = this.$refs.conversation;
      if (key === "r" && panel) panel.focusReply("reply");
      else if (key === "n" && panel) panel.focusReply("note");
      else if (key === "a" && this.me && this.me.orgId && this.ticket.assignedAgentId !== this.me.id) this.assign(this.me.id);
      else if (key === "s" && this.ticket.status !== "solved" && this.ticket.status !== "closed" && can("ticket:update")) this.setStatus("solved");
      else if (key === "]") this.$emit("next");
      else return;
      e.preventDefault();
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
      const text = rules.join(" and ");
      return text ? text.charAt(0).toUpperCase() + text.slice(1) : null;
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
.d-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--sr-space-3);
  margin-bottom: var(--sr-space-1);
}
.d-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sr-space-1) var(--sr-space-3);
  min-width: 0;
  min-height: var(--sr-control-h-sm);
  font-size: var(--sr-text-sm);
  color: var(--sr-text-muted);
}
.d-meta .sr-code {
  font-size: var(--sr-text-base);
}
.d-meta a {
  font-weight: var(--sr-weight-medium);
  color: var(--sr-text-secondary);
}
.d-channel {
  display: inline-flex;
  align-items: center;
  gap: var(--sr-space-1);
}
.d-tools {
  display: flex;
  flex-shrink: 0;
  gap: var(--sr-space-1);
}
.d-tools ::v-deep .d-more {
  width: var(--sr-control-h-sm);
  padding: 0;
}

/* Status and disposition pickers */
.d-bar {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sr-space-2);
  margin-top: var(--sr-space-4);
}
.pick ::v-deep .pick-toggle {
  display: inline-flex;
  align-items: center;
  gap: var(--sr-space-2);
  max-width: 100%;
  padding: 0 var(--sr-space-3);
}
.pick-label {
  font-weight: var(--sr-weight-regular);
  color: var(--sr-text-muted);
}
.pick-value {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pick-chevron {
  flex-shrink: 0;
  margin-left: auto;
  color: var(--sr-text-muted);
}
.pick ::v-deep .pick-menu {
  min-width: 280px;
  /* Fits under the button on a short screen, so it never slides up over it */
  max-height: clamp(200px, calc(100vh - 360px), 440px);
  overflow-y: auto;
}
.pick-item {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  line-height: 1.35;
}
.pick-hint {
  font-size: var(--sr-text-xs);
  color: var(--sr-text-muted);
}
.pick-check {
  flex-shrink: 0;
}
.d-title-row {
  display: flex;
  align-items: flex-start;
  gap: var(--sr-space-2);
}
.d-title {
  flex: 0 1 auto;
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

.d-notice {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sr-space-2);
  margin: var(--sr-space-3) 0 0;
  padding: var(--sr-space-2) var(--sr-space-3);
  font-size: var(--sr-text-sm);
  color: var(--sr-text-secondary);
  background: var(--sr-gray-50);
  border-radius: var(--sr-radius);
}
.d-quote {
  margin: 0 0 var(--sr-space-3);
  padding: var(--sr-space-2) var(--sr-space-3);
  font-size: var(--sr-text-sm);
  white-space: pre-wrap;
  background: var(--sr-gray-50);
  border-left: 3px solid var(--sr-border-strong);
}
.sla-list {
  display: flex;
  flex-direction: column;
  gap: var(--sr-space-1);
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--sr-text-sm);
}
.sla-list li {
  display: flex;
  justify-content: space-between;
  gap: var(--sr-space-3);
  padding: var(--sr-space-1) var(--sr-space-2);
  border-radius: var(--sr-radius);
  background: var(--sr-gray-50);
}
.sla-time {
  font-weight: var(--sr-weight-medium);
}
.sla-at_risk {
  color: var(--sr-warning);
  background: var(--sr-warning-bg) !important;
}
.sla-breached {
  color: var(--sr-danger);
  background: var(--sr-danger-bg) !important;
}
.sla-paused {
  color: var(--sr-text-muted);
}
.stage-dot {
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: var(--sr-radius-pill);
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
.side-rows {
  display: flex;
  flex-direction: column;
  gap: var(--sr-space-2);
}
.side-row {
  display: grid;
  grid-template-columns: 84px minmax(0, 1fr);
  align-items: center;
}
.side-row label {
  margin: 0;
  font-size: var(--sr-text-sm);
  color: var(--sr-text-muted);
}
.side-row-extra {
  grid-column: 2;
  justify-self: start;
  padding: 0;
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

/* The page shares the window with the sidebar, so it goes to one column sooner than the dialog. */
@media (min-width: 992px) and (max-width: 1199.98px) {
  .ticket-detail:not(.in-dialog) .detail-grid {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: var(--sr-space-5);
  }
  .ticket-detail:not(.in-dialog) .detail-main {
    display: contents;
  }
  .ticket-detail:not(.in-dialog) .detail-side {
    position: static;
    order: 3;
  }
  .ticket-detail:not(.in-dialog) .d-comment {
    order: 4;
  }
  .ticket-detail:not(.in-dialog) .d-activity {
    order: 5;
  }
}

/* One column below lg: head, customer/details, comment, activity. */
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
  .d-comment {
    order: 4;
  }
  .d-activity {
    order: 5;
  }
  .d-head,
  .d-comment,
  .d-activity {
    width: 100%;
  }
}
@media (max-width: 575.98px) {
  .d-title {
    font-size: var(--sr-text-lg);
  }
  .d-bar > * {
    flex: 1 1 100%;
  }
  .pick ::v-deep .pick-toggle {
    width: 100%;
  }
  .d-activity-head {
    flex-wrap: wrap;
  }
}
</style>
