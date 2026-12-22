<template>
  <!-- The agent's day (P1d): follow-ups due, SLAs at risk, customers waiting
       on a reply, and snoozed SRs coming back today. -->
  <div>
    <page-header title="My day" :subtitle="subtitle"></page-header>
    <div v-if="loading && !day" class="sr-card sr-card-body"><b-skeleton width="50%"></b-skeleton></div>
    <div v-else-if="day" class="day-grid">
      <section v-for="block in blocks" :key="block.key" class="sr-card day-block" :aria-labelledby="`day-${block.key}`">
        <header class="day-head">
          <app-icon :name="block.icon" :size="16" :class="`tone-${block.tone}`"></app-icon>
          <h2 :id="`day-${block.key}`" class="day-title">{{ block.title }}</h2>
          <span class="day-count sr-num">{{ block.items.length }}</span>
        </header>
        <p v-if="!block.items.length" class="day-empty">{{ block.empty }}</p>
        <ul v-else class="day-list">
          <li v-for="t in block.items" :key="t.id">
            <router-link :to="ticketPath(t.code)" class="day-link">
              <span class="day-top">
                <span class="sr-code">{{ t.code }}</span>
                <status-badge :status="t.status"></status-badge>
                <span class="day-when" :class="{ 'is-danger': block.when(t).danger }">{{ block.when(t).text }}</span>
              </span>
              <span class="day-text">{{ t.title }}</span>
              <span class="sr-meta">{{ t.contactName || "Unknown" }}<template v-if="block.key === 'followUps' && t.followUpNote"> · {{ t.followUpNote }}</template></span>
            </router-link>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<script>
import PageHeader from "@/components/ui/PageHeader.vue";
import StatusBadge from "@/components/desk/StatusBadge.vue";
import { srApi, ticketPath, formatRelativeTime, isPast, slaText } from "@/services/srTickets";
import { onLive } from "@/services/live";

export default {
  name: "MyDayPage",
  components: { PageHeader, StatusBadge },
  data() {
    return { day: null, loading: false };
  },
  computed: {
    subtitle() {
      if (!this.day) return "";
      return `${this.day.stats.active} open SRs with you · ${this.day.stats.solvedToday} solved today`;
    },
    blocks() {
      const d = this.day;
      const worst = (t) => {
        const targets = Object.values((t.slaState && t.slaState.targets) || {}).sort((a, b) => a.remainingMs - b.remainingMs);
        return targets[0] ? { text: slaText(targets[0]), danger: targets[0].state === "breached" } : { text: "", danger: false };
      };
      return [
        { key: "slaRisk", title: "SLA at risk", icon: "timer", tone: "danger", items: d.slaRisk, empty: "Nothing close to its SLA.", when: worst },
        { key: "waiting", title: "Waiting on your reply", icon: "message-circle", tone: "primary", items: d.waiting, empty: "Every customer has an answer.", when: (t) => ({ text: formatRelativeTime(t.lastCustomerMessageAt), danger: false }) },
        { key: "followUps", title: "Follow-ups today", icon: "alarm-clock", tone: "warning", items: d.followUps, empty: "No follow-ups due today.", when: (t) => ({ text: formatRelativeTime(t.nextFollowUpAt), danger: isPast(t.nextFollowUpAt) }) },
        { key: "snoozes", title: "Back from snooze today", icon: "pause", tone: "quiet", items: d.snoozes, empty: "Nothing snoozed until today.", when: (t) => ({ text: formatRelativeTime(t.snoozedUntil), danger: false }) },
      ];
    },
  },
  created() {
    this.load();
    this.off = onLive("ticket", () => {
      clearTimeout(this.t);
      this.t = setTimeout(this.load, 1000);
    });
  },
  beforeDestroy() {
    this.off();
    clearTimeout(this.t);
  },
  methods: {
    ticketPath,
    async load() {
      this.loading = true;
      try {
        const { data } = await srApi.myDay();
        this.day = data;
      } catch (e) {
        // toasted
      } finally {
        this.loading = false;
      }
    },
  },
};
</script>

<style scoped>
.day-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: var(--sr-space-4);
}
.day-head {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
  padding: var(--sr-space-3) var(--sr-space-4);
  border-bottom: 1px solid var(--sr-border);
}
.day-title {
  margin: 0;
  font-size: var(--sr-text-base);
  font-weight: var(--sr-weight-semibold);
}
.day-count {
  margin-left: auto;
  font-weight: var(--sr-weight-semibold);
  color: var(--sr-text-muted);
}
.tone-danger {
  color: var(--sr-danger);
}
.tone-warning {
  color: var(--sr-warning);
}
.tone-primary {
  color: var(--sr-primary);
}
.tone-quiet {
  color: var(--sr-text-muted);
}
.day-empty {
  margin: 0;
  padding: var(--sr-space-4);
  font-size: var(--sr-text-sm);
  color: var(--sr-text-muted);
}
.day-list {
  margin: 0;
  padding: var(--sr-space-2);
  list-style: none;
}
.day-link {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: var(--sr-space-2);
  color: var(--sr-text);
  border-radius: var(--sr-radius);
}
.day-link:hover {
  color: var(--sr-text);
  text-decoration: none;
  background: var(--sr-gray-50);
}
.day-top {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
}
.day-when {
  margin-left: auto;
  font-size: var(--sr-text-xs);
  color: var(--sr-text-muted);
}
.day-when.is-danger {
  color: var(--sr-danger);
}
.day-text {
  overflow: hidden;
  font-size: var(--sr-text-sm);
  text-overflow: ellipsis;
  white-space: nowrap;
}
@media (max-width: 575.98px) {
  .day-grid {
    grid-template-columns: 1fr;
  }
}
</style>
