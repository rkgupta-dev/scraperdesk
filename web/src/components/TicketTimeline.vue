<template>
  <!-- Activity log, newest first. A trimmed take on outreach's TicketTimeline. -->
  <ol class="timeline">
    <li v-for="a in ordered" :key="a.id" class="tl-item">
      <span class="tl-icon" :class="`tone-${iconFor(a).tone}`" aria-hidden="true">
        <app-icon :name="iconFor(a).icon" :size="14"></app-icon>
      </span>
      <div class="tl-content">
        <div class="tl-head">
          <strong class="tl-actor">{{ actorName(a) }}</strong>
          <span class="tl-text">{{ meta(a).text }}</span>
          <template v-if="a.type === 'stage_changed' || a.type === 'reopened'">
            <stage-chip :stage="a.fromStage"></stage-chip>
            <app-icon name="arrow-right" :size="14" class="tl-arrow"></app-icon>
            <stage-chip :stage="a.toStage"></stage-chip>
          </template>
          <stage-chip v-else-if="a.type === 'created' && a.toStage" :stage="a.toStage"></stage-chip>
          <time class="tl-time" :datetime="a.createdAt" :title="formatTime(a.createdAt)">{{ formatRelativeTime(a.createdAt) }}</time>
        </div>
        <div v-if="a.body" class="tl-body" :class="{ 'is-comment': ['comment', 'note'].includes(a.type), 'is-reply': a.type === 'reply_sent' || a.type === 'message_in' }">{{ a.body }}</div>
        <div v-if="a.meta && a.meta.reason && a.type === 'reply_sent'" class="tl-note">{{ a.meta.reason }}</div>
      </div>
    </li>
    <li v-if="!ordered.length" class="tl-empty">{{ emptyText }}</li>
  </ol>
</template>

<script>
import StageChip from "./StageChip.vue";
import { formatTime, formatRelativeTime } from "@/services/srTickets";

const TYPE_META = {
  created: { class: "tl-primary", text: "created the SR" },
  stage_changed: { class: "tl-primary", text: "changed the disposition" },
  reopened: { class: "tl-warning", text: "reopened it" },
  comment: { class: "tl-muted", text: "commented" },
  follow_up_set: { class: "tl-info", text: "set a follow-up" },
  follow_up_done: { class: "tl-info", text: "cleared the follow-up" },
  updated: { class: "tl-muted", text: "updated the SR" },
  note: { class: "tl-muted", text: "added an internal note" },
  reply_sent: { class: "tl-primary", text: "replied to the customer" },
  message_in: { class: "tl-info", text: "wrote" },
  reply_elsewhere: { class: "tl-muted", text: "was answered outside scraperDesk" },
  priority_changed: { class: "tl-muted", text: "changed the priority" },
  sla_breached: { class: "tl-danger", text: "missed an SLA" },
  merged: { class: "tl-muted", text: "merged SRs" },
  split: { class: "tl-muted", text: "split off a new SR" },
  csat: { class: "tl-info", text: "rated the help" },
  snoozed: { class: "tl-muted", text: "snoozed it" },
  unsnoozed: { class: "tl-muted", text: "brought it back from snooze" },
  automation: { class: "tl-muted", text: "ran an automation" },
  macro_applied: { class: "tl-muted", text: "applied a macro" },
  ai_classified: { class: "tl-muted", text: "tagged it with AI" },
  follow_up_created: { class: "tl-muted", text: "opened a follow-up SR" },
  faq_suggested: { class: "tl-muted", text: "suggested an FAQ for the bot" },
  action_run: { class: "tl-muted", text: "ran an action" },
};

const TYPE_ICONS = {
  created: { icon: "plus", tone: "blue" },
  stage_changed: { icon: "arrow-right", tone: "purple" },
  reopened: { icon: "rotate-ccw", tone: "orange" },
  comment: { icon: "message-square", tone: "gray" },
  assigned: { icon: "user-plus", tone: "blue" },
  follow_up_set: { icon: "alarm-clock", tone: "blue" },
  follow_up_done: { icon: "check", tone: "green" },
  updated: { icon: "pencil", tone: "gray" },
  note: { icon: "sticky-note", tone: "orange" },
  reply_sent: { icon: "send", tone: "blue" },
  message_in: { icon: "message-circle", tone: "green" },
  reply_elsewhere: { icon: "external-link", tone: "gray" },
  status_changed: { icon: "circle-check", tone: "purple" },
  priority_changed: { icon: "triangle-alert", tone: "orange" },
  sla_breached: { icon: "timer", tone: "orange" },
  merged: { icon: "git-merge", tone: "gray" },
  split: { icon: "scissors", tone: "gray" },
  csat: { icon: "star", tone: "green" },
  snoozed: { icon: "pause", tone: "gray" },
  unsnoozed: { icon: "alarm-clock", tone: "blue" },
  automation: { icon: "zap", tone: "purple" },
  macro_applied: { icon: "zap", tone: "purple" },
  ai_classified: { icon: "sparkles", tone: "purple" },
  follow_up_created: { icon: "external-link", tone: "blue" },
  faq_suggested: { icon: "sparkles", tone: "green" },
  action_run: { icon: "zap", tone: "blue" },
};

const STATUS_TEXT = { new: "New", open: "Open", pending: "Pending", on_hold: "On hold", solved: "Solved", closed: "Closed" };
const PRIORITY_TEXT = { low: "low", normal: "normal", high: "high", urgent: "urgent" };

export default {
  name: "TicketTimeline",
  components: { StageChip },
  props: {
    activities: { type: Array, default: () => [] },
    // id → name, for "assigned" rows
    agentsById: { type: Object, default: () => ({}) },
    emptyText: { type: String, default: "No activity yet." },
  },
  computed: {
    ordered() {
      return this.activities.slice().reverse();
    },
  },
  methods: {
    formatTime,
    formatRelativeTime,
    actorName(a) {
      if (a.agent) return a.agent.name;
      if (a.apiClient) return `${a.apiClient.name} (API)`;
      return a.apiClientId ? "Deleted API client" : "System";
    },
    iconFor(a) {
      return TYPE_ICONS[a.type] || { icon: "info", tone: "gray" };
    },
    meta(a) {
      if (a.type === "assigned") {
        const to = a.meta && a.meta.to;
        const name = to ? this.agentsById[to] || `agent #${to}` : null;
        return { class: "tl-info", text: name ? `assigned it to ${name}` : "unassigned it" };
      }
      if (a.type === "follow_up_set" && a.meta && a.meta.at) {
        return { ...TYPE_META.follow_up_set, text: `set a follow-up for ${formatRelativeTime(a.meta.at)}` };
      }
      if (a.type === "updated" && a.meta && a.meta.fields) {
        return { ...TYPE_META.updated, text: `updated ${a.meta.fields.join(", ")}` };
      }
      if (a.type === "status_changed" && a.meta) {
        return { class: "tl-primary", text: `set the status to ${STATUS_TEXT[a.meta.to] || a.meta.to}` };
      }
      if (a.type === "priority_changed" && a.meta) {
        return { ...TYPE_META.priority_changed, text: `changed the priority to ${PRIORITY_TEXT[a.meta.to] || a.meta.to}` };
      }
      if (a.type === "reply_sent" && a.meta && a.meta.delivery && a.meta.delivery !== "sent") {
        const how = { not_sent: "(not sent: no channel)", queued: "(queued, retrying)", failed: "(failed to send)", sending: "(sending)" }[a.meta.delivery] || "";
        return { ...TYPE_META.reply_sent, text: `replied to the customer ${how}` };
      }
      if (a.type === "csat" && a.meta) return { ...TYPE_META.csat, text: `rated the help ${a.meta.score}/5` };
      if (a.type === "merged" && a.meta) {
        return { ...TYPE_META.merged, text: a.meta.into ? `merged it into ${a.meta.into}` : `merged ${a.meta.from} into this SR` };
      }
      if (a.type === "split" && a.meta) return { ...TYPE_META.split, text: `split off ${a.meta.into}` };
      if (a.type === "follow_up_created" && a.meta) return { ...TYPE_META.follow_up_created, text: `opened follow-up SR ${a.meta.code}` };
      if (a.type === "snoozed" && a.meta && a.meta.until) return { ...TYPE_META.snoozed, text: `snoozed it until ${formatRelativeTime(a.meta.until)}` };
      return TYPE_META[a.type] || { class: "tl-muted", text: a.type };
    },
  },
};
</script>

<style scoped>
.tl-body.is-reply {
  border-left: 3px solid var(--sr-primary-soft-hover);
}
.tl-note {
  margin-top: var(--sr-space-1);
  font-size: var(--sr-text-xs);
  color: var(--sr-text-muted);
}
.timeline {
  margin: 0;
  padding: 0;
  list-style: none;
}
.tl-item {
  position: relative;
  display: flex;
  gap: var(--sr-space-3);
  padding-bottom: var(--sr-space-5);
}
.tl-item:not(:last-child)::before {
  content: "";
  position: absolute;
  top: 30px;
  bottom: 2px;
  left: 13px;
  width: 1px;
  background: var(--sr-border);
}
.tl-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border-radius: var(--sr-radius-pill);
}
.tone-blue {
  color: var(--sr-tone-blue);
  background: var(--sr-tone-blue-bg);
}
.tone-purple {
  color: var(--sr-tone-purple);
  background: var(--sr-tone-purple-bg);
}
.tone-orange {
  color: #b54708;
  background: var(--sr-tone-orange-bg);
}
.tone-green {
  color: var(--sr-tone-green);
  background: var(--sr-tone-green-bg);
}
.tone-gray {
  color: var(--sr-gray-600);
  background: var(--sr-gray-100);
}
.tl-content {
  flex: 1;
  min-width: 0;
  padding-top: 3px;
}
.tl-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sr-space-1) var(--sr-space-2);
  font-size: var(--sr-text-sm);
  line-height: 22px;
}
.tl-actor {
  font-weight: var(--sr-weight-semibold);
  color: var(--sr-text);
}
.tl-text {
  color: var(--sr-text-secondary);
}
.tl-arrow {
  color: var(--sr-text-muted);
}
.tl-time {
  margin-left: auto;
  font-size: var(--sr-text-xs);
  color: var(--sr-text-muted);
  white-space: nowrap;
}
.tl-body {
  margin-top: var(--sr-space-2);
  padding: var(--sr-space-2) var(--sr-space-3);
  font-size: var(--sr-text-sm);
  color: var(--sr-text-secondary);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  background: var(--sr-gray-50);
  border: 1px solid var(--sr-border);
  border-radius: var(--sr-radius);
}
.tl-body.is-comment {
  color: var(--sr-text);
  background: var(--sr-surface);
}
.tl-empty {
  padding: var(--sr-space-6) 0;
  font-size: var(--sr-text-sm);
  text-align: center;
  color: var(--sr-text-muted);
}
</style>
