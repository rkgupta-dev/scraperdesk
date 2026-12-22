<template>
  <!-- Teams (R1, R2, R5): members and leads, the funnels and channels they
       take, how new SRs are assigned, their business hours. -->
  <div>
    <page-header title="Teams" subtitle="New SRs go to the team that takes their funnel and channel, and are assigned the team's way.">
      <b-button variant="primary" @click="edit(null)"><app-icon name="plus" :size="16"></app-icon>New team</b-button>
    </page-header>

    <empty-state v-if="!loading && !teams.length" class="sr-card" icon="users" title="No teams yet" description="Group agents into teams to route SRs and measure SLAs per team.">
      <b-button variant="primary" @click="edit(null)">Create a team</b-button>
    </empty-state>
    <div v-else class="team-grid">
      <article v-for="t in teams" :key="t.id" class="sr-card sr-card-body team">
        <header class="team-head">
          <h2 class="team-name">{{ t.name }}</h2>
          <b-badge variant="light">{{ modeText(t.assignmentMode) }}</b-badge>
          <icon-button icon="pencil" :label="`Edit ${t.name}`" size="sm" class="ml-auto" @click="edit(t)"></icon-button>
          <icon-button icon="trash-2" :label="`Delete ${t.name}`" size="sm" @click="remove(t)"></icon-button>
        </header>
        <dl class="team-facts">
          <dt>Members</dt>
          <dd>
            <span v-if="!t.members.length" class="text-muted">None</span>
            <span v-for="m in t.members" :key="m.id" class="member">
              <span class="presence-dot" :class="`is-${m.presence}`" :title="m.presence"></span>{{ m.name }}<b-badge v-if="t.leadIds.includes(m.id)" variant="info" class="ml-1">Lead</b-badge>
            </span>
          </dd>
          <dt>Takes</dt>
          <dd>{{ takesText(t) }}</dd>
          <dt>Hours</dt>
          <dd>{{ hoursName(t.businessHoursId) }}</dd>
          <template v-if="t.reassignIdleMinutes">
            <dt>Idle</dt>
            <dd>Reassign after {{ t.reassignIdleMinutes }} min away or offline</dd>
          </template>
        </dl>
      </article>
    </div>

    <b-modal v-model="formOpen" :title="form.id ? `Edit ${form.name}` : 'New team'" ok-title="Save" :ok-disabled="!form.name.trim() || saving" size="lg" centered @ok.prevent="save">
      <b-form-group label="Name" label-for="team-name"><b-form-input id="team-name" v-model="form.name" maxlength="120"></b-form-input></b-form-group>
      <b-form-group label="Members" label-for="team-members">
        <b-form-checkbox-group id="team-members" v-model="form.memberIds" :options="agentOptions" stacked class="checks"></b-form-checkbox-group>
      </b-form-group>
      <b-form-group label="Team leads" description="Get SLA and low-rating alerts, and breached SRs when the policy escalates to a lead." label-for="team-leads">
        <b-form-checkbox-group id="team-leads" v-model="form.leadIds" :options="agentOptions" stacked class="checks"></b-form-checkbox-group>
      </b-form-group>
      <b-form-row>
        <b-col md="6">
          <b-form-group label="Funnels it takes" label-for="team-funnels">
            <b-form-checkbox-group id="team-funnels" v-model="form.pipelineIds" :options="funnelOptions" stacked></b-form-checkbox-group>
          </b-form-group>
        </b-col>
        <b-col md="6">
          <b-form-group label="Channels it takes" label-for="team-channels">
            <b-form-checkbox-group id="team-channels" v-model="form.channels" :options="channelOptions" stacked></b-form-checkbox-group>
          </b-form-group>
        </b-col>
      </b-form-row>
      <b-form-row>
        <b-col md="6">
          <b-form-group label="Assignment" label-for="team-mode" :description="modeHint">
            <b-form-select id="team-mode" v-model="form.assignmentMode" :options="modes"></b-form-select>
          </b-form-group>
        </b-col>
        <b-col md="6">
          <b-form-group label="Business hours" label-for="team-hours">
            <b-form-select id="team-hours" v-model="form.businessHoursId" :options="hoursOptions"></b-form-select>
          </b-form-group>
        </b-col>
      </b-form-row>
      <b-form-group label="Reassign when the owner is away or offline for (minutes)" label-for="team-idle" description="Empty: never." class="mb-0">
        <b-form-input id="team-idle" v-model.number="form.reassignIdleMinutes" type="number" min="1"></b-form-input>
      </b-form-group>
    </b-modal>
  </div>
</template>

<script>
import toast from "@/toast";
import PageHeader from "@/components/ui/PageHeader.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import IconButton from "@/components/ui/IconButton.vue";
import { confirmDialog } from "@/components/ui/confirm";
import { srApi, asArray, CHANNELS, loadPipelines, srState, loadDesk } from "@/services/srTickets";

const MODES = [
  { value: "manual", text: "Manual", hint: "Nobody is picked; agents take SRs themselves." },
  { value: "round_robin", text: "Round robin", hint: "Each new SR goes to the next online member, in turn." },
  { value: "least_loaded", text: "Least loaded", hint: "Each new SR goes to the online member with the fewest open SRs." },
];
const blank = () => ({ id: null, name: "", memberIds: [], leadIds: [], pipelineIds: [], channels: [], assignmentMode: "round_robin", businessHoursId: null, reassignIdleMinutes: null });

export default {
  name: "TeamsPage",
  components: { PageHeader, EmptyState, IconButton },
  data() {
    return { teams: [], agents: [], hours: [], loading: false, saving: false, formOpen: false, form: blank(), modes: MODES };
  },
  computed: {
    agentOptions() {
      return this.agents.filter((a) => a.status === 1).map((a) => ({ value: a.id, text: a.seatType === "light" ? `${a.name} (light seat)` : a.name, disabled: a.seatType === "light" }));
    },
    funnelOptions() {
      return srState.pipelines.map((p) => ({ value: p.id, text: p.name }));
    },
    channelOptions() {
      return CHANNELS.map((c) => ({ value: c.value, text: c.text }));
    },
    hoursOptions() {
      return [{ value: null, text: "The organization's hours" }, ...this.hours.map((h) => ({ value: h.id, text: h.name }))];
    },
    modeHint() {
      return (MODES.find((m) => m.value === this.form.assignmentMode) || {}).hint;
    },
  },
  created() {
    loadPipelines().catch(() => {});
    this.load();
  },
  methods: {
    async load() {
      this.loading = true;
      try {
        const [teams, agents, hours] = await Promise.all([srApi.list("teams"), srApi.agents(), srApi.list("business-hours")]);
        this.teams = asArray(teams.data, "teams");
        this.agents = asArray(agents.data, "agents");
        this.hours = asArray(hours.data, "businessHours");
      } catch (e) {
        // toasted
      } finally {
        this.loading = false;
      }
    },
    modeText(mode) {
      return (MODES.find((m) => m.value === mode) || MODES[0]).text;
    },
    takesText(t) {
      const funnels = t.pipelineIds.map((id) => (srState.pipelines.find((p) => p.id === id) || {}).name).filter(Boolean);
      const channels = t.channels.map((c) => (CHANNELS.find((x) => x.value === c) || {}).text);
      const parts = [funnels.length ? funnels.join(", ") : null, channels.length ? channels.join(", ") : null].filter(Boolean);
      return parts.length ? parts.join(" · ") : "Only SRs given to it by hand";
    },
    hoursName(id) {
      return (this.hours.find((h) => h.id === id) || { name: "The organization's" }).name;
    },
    edit(t) {
      this.form = t ? { ...blank(), ...JSON.parse(JSON.stringify(t)) } : blank();
      this.formOpen = true;
    },
    async save() {
      this.saving = true;
      const { id, name, memberIds, leadIds, pipelineIds, channels, assignmentMode, businessHoursId, reassignIdleMinutes } = this.form;
      const body = { name, memberIds, leadIds, pipelineIds, channels, assignmentMode, businessHoursId, reassignIdleMinutes: reassignIdleMinutes || null };
      try {
        if (id) await srApi.updateIn("teams", id, body);
        else await srApi.createIn("teams", body);
        toast.success("Team saved");
        this.formOpen = false;
        this.load();
        loadDesk({ force: true }).catch(() => {});
      } catch (e) {
        // toasted
      } finally {
        this.saving = false;
      }
    },
    async remove(t) {
      if (!(await confirmDialog(this, { title: `Delete ${t.name}?`, message: "Its SRs keep their assignee but no longer belong to a team.", okTitle: "Delete", danger: true }))) return;
      try {
        await srApi.deleteIn("teams", t.id);
        this.load();
      } catch (e) {
        // toasted
      }
    },
  },
};
</script>

<style scoped>
.team-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: var(--sr-space-4);
}
.team-head {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
  margin-bottom: var(--sr-space-3);
}
.team-name {
  margin: 0;
  font-size: var(--sr-text-md);
  font-weight: var(--sr-weight-semibold);
}
.team-facts {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: var(--sr-space-2) var(--sr-space-4);
  margin: 0;
  font-size: var(--sr-text-sm);
}
.team-facts dt {
  font-weight: var(--sr-weight-regular);
  color: var(--sr-text-muted);
}
.team-facts dd {
  margin: 0;
}
.member {
  display: inline-flex;
  align-items: center;
  margin: 0 var(--sr-space-3) var(--sr-space-1) 0;
}
.presence-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 6px;
  border-radius: 50%;
  background: var(--sr-gray-400);
}
.presence-dot.is-online {
  background: var(--sr-success);
}
.presence-dot.is-away {
  background: var(--sr-warning);
}
.checks {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
}
@media (max-width: 575.98px) {
  .team-grid {
    grid-template-columns: 1fr;
  }
}
</style>
