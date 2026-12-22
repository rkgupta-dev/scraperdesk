<template>
  <!-- Audit log (A6): who changed roles, seats, SLA rules and settings, and what was deleted. -->
  <div>
    <page-header title="Audit log" subtitle="Admin changes in this organization, newest first."></page-header>
    <div class="sr-card">
      <b-table :items="entries" :fields="fields" :busy="loading" small responsive show-empty empty-text="Nothing logged yet." class="mb-0">
        <template #cell(createdAt)="{ item }"><span :title="formatTime(item.createdAt)">{{ formatRelativeTime(item.createdAt) }}</span></template>
        <template #cell(agent)="{ item }">{{ item.agent ? item.agent.name : item.apiClientId ? "API client" : "System" }}</template>
        <template #cell(action)="{ item }"><code>{{ item.action }}</code></template>
        <template #cell(detail)="{ item }"><span class="detail">{{ detailText(item.detail) }}</span></template>
      </b-table>
    </div>
  </div>
</template>

<script>
import PageHeader from "@/components/ui/PageHeader.vue";
import { srApi, formatTime, formatRelativeTime } from "@/services/srTickets";

export default {
  name: "AuditPage",
  components: { PageHeader },
  data() {
    return {
      entries: [],
      loading: false,
      fields: [
        { key: "createdAt", label: "When" },
        { key: "agent", label: "Who" },
        { key: "action", label: "What" },
        { key: "target", label: "On" },
        { key: "detail", label: "Details" },
      ],
    };
  },
  async created() {
    this.loading = true;
    try {
      const { data } = await srApi.audit();
      this.entries = data.entries;
    } catch (e) {
      // toasted
    } finally {
      this.loading = false;
    }
  },
  methods: {
    formatTime,
    formatRelativeTime,
    detailText(d) {
      if (!d) return "";
      return Object.entries(d)
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : typeof v === "object" && v !== null ? JSON.stringify(v) : v}`)
        .join(" · ");
    },
  },
};
</script>

<style scoped>
.detail {
  font-size: var(--sr-text-sm);
  color: var(--sr-text-secondary);
}
</style>
