<template>
  <!-- In-app notifications (S5, I3, Q2): SLA at risk or breached, mentions,
       assignments, customer replies, low ratings. Arrive live. -->
  <b-dropdown right no-caret variant="link" class="notif" toggle-class="notif-btn" menu-class="notif-menu" @show="load" @shown="markShown">
    <template #button-content>
      <app-icon name="bell" :size="18"></app-icon>
      <span v-if="unread" class="notif-count sr-num">{{ unread > 9 ? "9+" : unread }}</span>
      <span class="sr-visually-hidden">Notifications{{ unread ? `, ${unread} unread` : "" }}</span>
    </template>
    <b-dropdown-header class="notif-head">
      Notifications
      <b-button v-if="unread" variant="link" size="sm" class="p-0 ml-auto" @click.stop="readAll">Mark all read</b-button>
    </b-dropdown-header>
    <b-dropdown-text v-if="!items.length" class="sr-meta">Nothing yet.</b-dropdown-text>
    <b-dropdown-item v-for="n in items" :key="n.id" :class="{ 'is-unread': !n.read }" @click="open(n)">
      <span class="notif-item">
        <app-icon :name="iconFor(n.type)" :size="15" :class="`notif-icon tone-${toneFor(n.type)}`"></app-icon>
        <span class="notif-text">
          <span class="notif-title">{{ n.title }}</span>
          <span v-if="n.body" class="notif-body">{{ n.body }}</span>
          <span class="notif-time">{{ formatRelativeTime(n.createdAt) }}</span>
        </span>
      </span>
    </b-dropdown-item>
  </b-dropdown>
</template>

<script>
import toast from "@/toast";
import { srApi, formatRelativeTime, ticketPath, navigate } from "@/services/srTickets";
import { onLive } from "@/services/live";

const ICONS = { sla_breached: "timer", sla_at_risk: "timer", mention: "at-sign", assigned: "user-plus", customer_reply: "message-circle", csat_low: "star", snooze: "alarm-clock", automation: "zap" };
const TONES = { sla_breached: "danger", sla_at_risk: "warning", csat_low: "danger" };

export default {
  name: "NotificationsMenu",
  data() {
    return { items: [], unread: 0 };
  },
  created() {
    this.load();
    this.off = onLive("notification", (n) => {
      this.items = [n, ...this.items].slice(0, 50);
      this.unread++;
      // Breaches and mentions also pop up.
      if (["sla_breached", "mention", "csat_low"].includes(n.type)) toast.error(n.body || "", n.title);
    });
  },
  beforeDestroy() {
    this.off();
  },
  methods: {
    formatRelativeTime,
    async load() {
      try {
        const { data } = await srApi.notifications({ suppressErrorToast: true });
        this.items = data.notifications || [];
        this.unread = data.unread || 0;
      } catch (e) {
        // the bell stays as it was
      }
    },
    markShown() {
      // Seen counts as read for the badge; each item stays highlighted until the next open.
      if (!this.unread) return;
      this.unread = 0;
      srApi.readNotifications();
    },
    readAll() {
      this.items = this.items.map((n) => ({ ...n, read: true }));
      this.unread = 0;
      srApi.readNotifications();
    },
    open(n) {
      if (n.ticketCode) navigate(this.$router, ticketPath(n.ticketCode));
    },
    iconFor(type) {
      return ICONS[type] || "bell";
    },
    toneFor(type) {
      return TONES[type] || "quiet";
    },
  },
};
</script>

<style scoped>
.notif ::v-deep .notif-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--sr-control-h);
  height: var(--sr-control-h);
  padding: 0;
  color: var(--sr-text-secondary);
  border-radius: var(--sr-radius-pill);
}
.notif ::v-deep .notif-btn:hover {
  background: var(--sr-gray-100);
}
.notif-count {
  position: absolute;
  top: 2px;
  right: 0;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  font-size: 10px;
  font-weight: var(--sr-weight-semibold);
  line-height: 17px;
  color: #fff;
  background: var(--sr-danger);
  border-radius: var(--sr-radius-pill);
}
.notif ::v-deep .notif-menu {
  width: 360px;
  max-width: calc(100vw - 32px);
  max-height: 70vh;
  overflow-y: auto;
}
.notif-head ::v-deep .dropdown-header {
  display: flex;
  align-items: center;
}
.notif-item {
  display: flex;
  gap: var(--sr-space-2);
  white-space: normal;
}
.notif-icon {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--sr-text-muted);
}
.tone-danger {
  color: var(--sr-danger);
}
.tone-warning {
  color: var(--sr-warning);
}
.notif-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.notif-title {
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-medium);
}
.notif-body {
  overflow: hidden;
  font-size: var(--sr-text-xs);
  color: var(--sr-text-secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.notif-time {
  font-size: 11px;
  color: var(--sr-text-muted);
}
.is-unread ::v-deep .dropdown-item {
  background: var(--sr-primary-soft);
}
</style>
