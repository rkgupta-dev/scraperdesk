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
        <div v-if="a.body" class="tl-body" :class="{ 'is-comment': a.type === 'comment' }">{{ a.body }}</div>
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
};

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
      return TYPE_META[a.type] || { class: "tl-muted", text: a.type };
    },
  },
};
</script>

<style scoped>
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
