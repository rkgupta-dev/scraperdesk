<template>
  <!-- SLA policies (S2, S3, S6, S7) and business hours (S1). -->
  <div>
    <page-header title="SLAs and business hours" subtitle="The first policy that matches an SR sets its targets. Timers can run in business hours and pause while waiting.">
      <b-button variant="outline-secondary" :disabled="reapplying" @click="reapply"><app-icon name="refresh-cw" :size="16"></app-icon>Apply to open SRs</b-button>
      <b-button variant="primary" @click="editPolicy(null)"><app-icon name="plus" :size="16"></app-icon>New policy</b-button>
    </page-header>

    <section class="mb-5" aria-labelledby="policies-heading">
      <h2 id="policies-heading" class="sr-overline">Policies</h2>
      <empty-state v-if="!loading && !policies.length" class="sr-card" icon="timer" title="No SLA policies" description="Add one to give SRs first-response and resolution targets."></empty-state>
      <div v-else class="sr-card">
        <b-table :items="policies" :fields="policyFields" :busy="loading" responsive small hover class="mb-0">
          <template #cell(order)="{ item }"><span class="sr-num">{{ item.order }}</span></template>
          <template #cell(name)="{ item }">
            <strong :class="{ 'text-muted': !item.active }">{{ item.name }}</strong>
            <b-badge v-if="!item.active" variant="light" class="ml-1">Off</b-badge>
            <div class="sr-meta">{{ conditionsText(item.conditions) }}</div>
          </template>
          <template #cell(targets)="{ item }">
            <div v-for="p in priorities" :key="p.value" class="target-line">
              <span class="target-p">{{ p.text }}</span>
              <span>{{ targetText(item.targets[p.value]) }}</span>
            </div>
          </template>
          <template #cell(clock)="{ item }">
            {{ item.businessHours ? "Business hours" : "24 × 7" }}
            <div class="sr-meta">Pauses: {{ item.pauseStatuses.map(statusText).join(", ") || "never" }}</div>
          </template>
          <template #cell(actions)="{ item }">
            <b-button size="sm" variant="link" class="p-0 mr-2" @click="editPolicy(item)">Edit</b-button>
            <b-button size="sm" variant="link" class="p-0 text-danger" @click="removeIn('sla-policies', item)">Delete</b-button>
          </template>
        </b-table>
      </div>
    </section>

    <section aria-labelledby="hours-heading">
      <div class="d-flex align-items-center mb-2">
        <h2 id="hours-heading" class="sr-overline mb-0">Business hours</h2>
        <b-button size="sm" variant="outline-secondary" class="ml-auto" @click="editHours(null)"><app-icon name="plus" :size="15"></app-icon>New hours</b-button>
      </div>
      <div class="hours-grid">
        <article v-for="h in hours" :key="h.id" class="sr-card sr-card-body">
          <header class="d-flex align-items-center mb-2">
            <strong>{{ h.name }}</strong>
            <b-badge v-if="h.default" variant="info" class="ml-2">Default</b-badge>
            <b-button size="sm" variant="link" class="ml-auto p-0 mr-2" @click="editHours(h)">Edit</b-button>
            <b-button v-if="!h.default" size="sm" variant="link" class="p-0 mr-2" @click="makeDefault(h)">Make default</b-button>
            <b-button v-if="!h.default" size="sm" variant="link" class="p-0 text-danger" @click="removeIn('business-hours', h)">Delete</b-button>
          </header>
          <ul class="week">
            <li v-for="d in days" :key="d.n"><span class="week-day">{{ d.short }}</span>{{ dayText(h.schedule[d.n]) }}</li>
          </ul>
          <p class="sr-meta mb-0">{{ formatUtcOffset(h.utcOffsetMinutes) }}<template v-if="h.holidays.length"> · {{ h.holidays.length }} holidays</template></p>
        </article>
      </div>
    </section>

    <!-- Policy editor -->
    <b-modal v-model="policyOpen" :title="policy.id ? `Edit ${policy.name}` : 'New SLA policy'" ok-title="Save" :ok-disabled="!policy.name.trim()" size="xl" scrollable centered @ok.prevent="savePolicy">
      <b-form-row>
        <b-col md="8"><b-form-group label="Name" label-for="sla-name"><b-form-input id="sla-name" v-model="policy.name"></b-form-input></b-form-group></b-col>
        <b-col md="2"><b-form-group label="Order" label-for="sla-order"><b-form-input id="sla-order" v-model.number="policy.order" type="number"></b-form-input></b-form-group></b-col>
        <b-col md="2" class="d-flex align-items-center"><b-form-checkbox v-model="policy.active" switch>On</b-form-checkbox></b-col>
      </b-form-row>
      <h3 class="sr-overline">Applies to (empty = any)</h3>
      <b-form-row>
        <b-col md="3"><b-form-group label="Priorities"><b-form-checkbox-group v-model="policy.conditions.priorities" :options="priorityOptions" stacked></b-form-checkbox-group></b-form-group></b-col>
        <b-col md="3"><b-form-group label="Funnels"><b-form-checkbox-group v-model="policy.conditions.pipelineIds" :options="funnelOptions" stacked></b-form-checkbox-group></b-form-group></b-col>
        <b-col md="3"><b-form-group label="Channels"><b-form-checkbox-group v-model="policy.conditions.channels" :options="channelOptions" stacked></b-form-checkbox-group></b-form-group></b-col>
        <b-col md="3">
          <b-form-group label="Teams"><b-form-checkbox-group v-model="policy.conditions.teamIds" :options="teamOptions" stacked></b-form-checkbox-group></b-form-group>
          <b-form-group label="Any of these tags" label-for="sla-tags"><b-form-tags input-id="sla-tags" v-model="policy.conditions.tags" separator=" ," remove-on-delete></b-form-tags></b-form-group>
        </b-col>
      </b-form-row>
      <h3 class="sr-overline">Targets (minutes; empty = none)</h3>
      <div class="table-responsive">
        <table class="table table-sm targets">
          <thead><tr><th>Priority</th><th v-for="t in targetKeys" :key="t.key">{{ t.text }}</th></tr></thead>
          <tbody>
            <tr v-for="p in priorities" :key="p.value">
              <th scope="row">{{ p.text }}</th>
              <td v-for="t in targetKeys" :key="t.key">
                <b-form-input v-model.number="policy.targets[p.value][t.key]" type="number" min="1" size="sm" :aria-label="`${p.text} ${t.text} minutes`"></b-form-input>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <b-form-row>
        <b-col md="4">
          <b-form-checkbox v-model="policy.businessHours" switch class="mb-2">Count business hours only</b-form-checkbox>
          <b-form-select v-if="policy.businessHours" v-model="policy.businessHoursId" :options="hoursOptions" aria-label="Which hours"></b-form-select>
        </b-col>
        <b-col md="4">
          <b-form-group label="Pause the clock while"><b-form-checkbox-group v-model="policy.pauseStatuses" :options="pauseOptions" stacked></b-form-checkbox-group></b-form-group>
        </b-col>
        <b-col md="4">
          <b-form-group label="A bot reply counts as first response" label-for="sla-bot">
            <b-form-select id="sla-bot" v-model="policy.botCountsAsFirstResponse" :options="botOptions"></b-form-select>
          </b-form-group>
          <b-form-group label="On breach" class="mb-0">
            <b-form-checkbox v-model="policy.escalation.raisePriority">Raise the priority one step</b-form-checkbox>
            <b-form-checkbox v-model="policy.escalation.reassignToLead">Give it to a team lead</b-form-checkbox>
          </b-form-group>
        </b-col>
      </b-form-row>
    </b-modal>

    <!-- Hours editor -->
    <b-modal v-model="hoursOpen" :title="hoursForm.id ? `Edit ${hoursForm.name}` : 'New business hours'" ok-title="Save" :ok-disabled="!hoursForm.name.trim()" size="lg" scrollable centered @ok.prevent="saveHours">
      <b-form-row>
        <b-col md="7"><b-form-group label="Name" label-for="bh-name"><b-form-input id="bh-name" v-model="hoursForm.name"></b-form-input></b-form-group></b-col>
        <b-col md="5"><b-form-group label="Timezone" label-for="bh-tz"><b-form-select id="bh-tz" v-model="hoursForm.utcOffsetMinutes" :options="timezones"></b-form-select></b-form-group></b-col>
      </b-form-row>
      <div v-for="d in days" :key="d.n" class="day-row">
        <b-form-checkbox :checked="!!hoursForm.schedule[d.n].length" class="day-check" @change="toggleDay(d.n, $event)">{{ d.long }}</b-form-checkbox>
        <template v-if="hoursForm.schedule[d.n].length">
          <input v-model="hoursForm.schedule[d.n][0].start" type="time" class="form-control form-control-sm day-time" :aria-label="`${d.long} opens`" />
          <span>to</span>
          <input v-model="hoursForm.schedule[d.n][0].end" type="time" class="form-control form-control-sm day-time" :aria-label="`${d.long} closes`" />
        </template>
        <span v-else class="sr-meta">Closed</span>
      </div>
      <b-form-group label="Holidays" label-for="bh-holidays" description="Dates the timers don't run (YYYY-MM-DD)." class="mt-3 mb-0">
        <b-form-tags input-id="bh-holidays" v-model="hoursForm.holidays" placeholder="2026-01-26" separator=" ," remove-on-delete :tag-validator="(t) => /^\d{4}-\d{2}-\d{2}$/.test(t)"></b-form-tags>
      </b-form-group>
    </b-modal>
  </div>
</template>

<script>
import toast from "@/toast";
import PageHeader from "@/components/ui/PageHeader.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import { confirmDialog } from "@/components/ui/confirm";
import { srApi, asArray, PRIORITIES, CHANNELS, STATUSES, SLA_TARGETS, TIMEZONE_OPTIONS, formatUtcOffset, statusMeta, formatDuration, loadPipelines, srState } from "@/services/srTickets";

const DAYS = [1, 2, 3, 4, 5, 6, 0].map((n) => ({ n, short: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][n], long: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][n] }));

function blankTargets() {
  return Object.fromEntries(PRIORITIES.map((p) => [p.value, { firstResponse: null, nextResponse: null, resolution: null }]));
}

function blankPolicy(order) {
  return {
    id: null,
    name: "",
    order,
    active: true,
    conditions: { priorities: [], pipelineIds: [], channels: [], teamIds: [], tags: [] },
    targets: blankTargets(),
    businessHours: true,
    businessHoursId: null,
    pauseStatuses: ["pending", "on_hold"],
    botCountsAsFirstResponse: null,
    escalation: { raisePriority: false, reassignToLead: false },
  };
}

export default {
  name: "SlaPage",
  components: { PageHeader, EmptyState },
  data() {
    return {
      policies: [],
      hours: [],
      teams: [],
      loading: false,
      reapplying: false,
      policyOpen: false,
      policy: blankPolicy(1),
      hoursOpen: false,
      hoursForm: { id: null, name: "", utcOffsetMinutes: 330, schedule: {}, holidays: [] },
      days: DAYS,
      priorities: PRIORITIES.slice().reverse(),
      targetKeys: SLA_TARGETS,
      timezones: TIMEZONE_OPTIONS,
      policyFields: [
        { key: "order", label: "#" },
        { key: "name", label: "Policy" },
        { key: "targets", label: "First · next · resolution" },
        { key: "clock", label: "Clock" },
        { key: "actions", label: "", class: "text-right text-nowrap" },
      ],
    };
  },
  computed: {
    priorityOptions() {
      return PRIORITIES.map((p) => ({ value: p.value, text: p.text }));
    },
    funnelOptions() {
      return srState.pipelines.map((p) => ({ value: p.id, text: p.name }));
    },
    channelOptions() {
      return CHANNELS.map((c) => ({ value: c.value, text: c.text }));
    },
    teamOptions() {
      return this.teams.map((t) => ({ value: t.id, text: t.name }));
    },
    hoursOptions() {
      return [{ value: null, text: "The team's, else the organization's" }, ...this.hours.map((h) => ({ value: h.id, text: h.name }))];
    },
    pauseOptions() {
      return STATUSES.filter((s) => ["pending", "on_hold"].includes(s.value)).map((s) => ({ value: s.value, text: s.text }));
    },
    botOptions() {
      return [
        { value: null, text: "As the organization's setting" },
        { value: true, text: "Yes" },
        { value: false, text: "No" },
      ];
    },
  },
  created() {
    loadPipelines().catch(() => {});
    this.load();
  },
  methods: {
    formatUtcOffset,
    statusText(s) {
      return statusMeta(s).text;
    },
    async load() {
      this.loading = true;
      try {
        const [p, h, t] = await Promise.all([srApi.list("sla-policies"), srApi.list("business-hours"), srApi.list("teams")]);
        this.policies = asArray(p.data, "slaPolicies");
        this.hours = asArray(h.data, "businessHours");
        this.teams = asArray(t.data, "teams");
      } catch (e) {
        // toasted
      } finally {
        this.loading = false;
      }
    },
    conditionsText(c) {
      const parts = [];
      if (c.priorities.length) parts.push(c.priorities.join("/"));
      if (c.pipelineIds.length) parts.push(c.pipelineIds.map((id) => (srState.pipelines.find((p) => p.id === id) || {}).name).filter(Boolean).join(", "));
      if (c.channels.length) parts.push(c.channels.map((ch) => (CHANNELS.find((x) => x.value === ch) || {}).text).join(", "));
      if (c.teamIds.length) parts.push(c.teamIds.map((id) => (this.teams.find((t) => t.id === id) || {}).name).filter(Boolean).join(", "));
      if (c.tags.length) parts.push(`tags ${c.tags.join(", ")}`);
      return parts.length ? `For ${parts.join(" · ")}` : "For every SR";
    },
    targetText(t) {
      if (!t) return "—";
      return SLA_TARGETS.map((k) => (t[k.key] ? formatDuration(t[k.key] * 60000) : "—")).join(" · ");
    },
    dayText(ranges) {
      return ranges && ranges.length ? ranges.map((r) => `${r.start}–${r.end}`).join(", ") : "Closed";
    },
    editPolicy(p) {
      this.policy = p ? JSON.parse(JSON.stringify({ ...blankPolicy(p.order), ...p, targets: { ...blankTargets(), ...p.targets } })) : blankPolicy(this.policies.length + 1);
      this.policyOpen = true;
    },
    async savePolicy() {
      const { id, name, order, active, conditions, targets, businessHours, businessHoursId, pauseStatuses, botCountsAsFirstResponse, escalation } = this.policy;
      const clean = JSON.parse(JSON.stringify(targets, (k, v) => (v === "" ? null : v)));
      const body = { name, order, active, conditions, targets: clean, businessHours, businessHoursId, pauseStatuses, botCountsAsFirstResponse, escalation };
      try {
        if (id) await srApi.updateIn("sla-policies", id, body);
        else await srApi.createIn("sla-policies", body);
        toast.success("Policy saved", "Use “Apply to open SRs” to retime the SRs already open.");
        this.policyOpen = false;
        this.load();
      } catch (e) {
        // toasted
      }
    },
    async reapply() {
      this.reapplying = true;
      try {
        const { data } = await srApi.reapplySla();
        toast.success(`${data.updated} open SRs retimed`);
      } catch (e) {
        // toasted
      } finally {
        this.reapplying = false;
      }
    },
    editHours(h) {
      const schedule = {};
      DAYS.forEach((d) => (schedule[d.n] = h ? JSON.parse(JSON.stringify(h.schedule[d.n] || [])) : d.n === 0 || d.n === 6 ? [] : [{ start: "09:00", end: "18:00" }]));
      this.hoursForm = h ? { id: h.id, name: h.name, utcOffsetMinutes: h.utcOffsetMinutes, schedule, holidays: h.holidays.slice() } : { id: null, name: "", utcOffsetMinutes: this.$store.getters.org.utcOffsetMinutes, schedule, holidays: [] };
      this.hoursOpen = true;
    },
    toggleDay(n, on) {
      this.$set(this.hoursForm.schedule, n, on ? [{ start: "09:00", end: "18:00" }] : []);
    },
    async saveHours() {
      const { id, name, utcOffsetMinutes, schedule, holidays } = this.hoursForm;
      try {
        if (id) await srApi.updateIn("business-hours", id, { name, utcOffsetMinutes, schedule, holidays });
        else await srApi.createIn("business-hours", { name, utcOffsetMinutes, schedule, holidays });
        toast.success("Hours saved");
        this.hoursOpen = false;
        this.load();
      } catch (e) {
        // toasted
      }
    },
    async makeDefault(h) {
      try {
        await srApi.updateDeskSettings({ businessHoursId: h.id });
        this.load();
      } catch (e) {
        // toasted
      }
    },
    async removeIn(collection, row) {
      if (!(await confirmDialog(this, { title: `Delete ${row.name}?`, message: "This can't be undone.", okTitle: "Delete", danger: true }))) return;
      try {
        await srApi.deleteIn(collection, row.id);
        this.load();
      } catch (e) {
        // toasted
      }
    },
  },
};
</script>

<style scoped>
.target-line {
  display: flex;
  gap: var(--sr-space-2);
  font-size: var(--sr-text-sm);
}
.target-p {
  width: 56px;
  color: var(--sr-text-muted);
}
.targets th,
.targets td {
  vertical-align: middle;
}
.hours-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: var(--sr-space-4);
}
.week {
  margin: 0 0 var(--sr-space-2);
  padding: 0;
  list-style: none;
  font-size: var(--sr-text-sm);
}
.week-day {
  display: inline-block;
  width: 40px;
  color: var(--sr-text-muted);
}
.day-row {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
  min-height: 40px;
}
.day-check {
  width: 130px;
}
.day-time {
  width: 120px;
}
</style>
