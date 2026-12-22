<template>
  <div>
    <div class="d-flex align-items-center mb-3">
      <h1 class="sr-page-title mb-0">Agents</h1>
      <span v-if="seats" class="sr-meta ml-3 sr-num">
        {{ seats.usedSeats }}{{ seats.seats === null ? "" : ` of ${seats.seats}` }} seats<template v-if="seats.usedLightSeats"> · {{ seats.usedLightSeats }} light</template>
      </span>
      <b-button v-if="canManage" size="sm" variant="primary" class="ml-auto" @click="openForm(null)">+ Add agent</b-button>
    </div>

    <div class="sr-card">
      <b-table :items="agents" :fields="fields" :busy="loading" small hover responsive class="mb-0" tbody-tr-class="align-middle">
        <template #cell(name)="{ item }">
          <span v-if="item.status === 1" class="presence-dot" :class="`is-${item.presence}`" :title="item.presence"></span>
          <span :class="{ 'text-muted': item.status !== 1 }">{{ item.name }}</span>
          <b-badge v-if="roleName(item)" :variant="item.role === 'ADMIN' ? 'info' : 'light'" class="ml-1">{{ roleName(item) }}</b-badge>
          <b-badge v-if="item.seatType === 'light'" variant="light" class="ml-1">Light seat</b-badge>
          <b-badge v-if="item.scraperaiLinked" variant="light" class="ml-1" title="Signs in through scraperAI">scraperAI</b-badge>
          <b-badge v-if="item.status !== 1" variant="light" class="ml-1">Inactive</b-badge>
          <div v-if="teamNames(item) || (item.skills && item.skills.length)" class="sr-meta">
            {{ teamNames(item) }}<template v-if="item.skills && item.skills.length"> · {{ item.skills.join(", ") }}</template>
          </div>
        </template>
        <template #cell(openTickets)="{ item }">
          <router-link :to="{ path: '/dashboard/tickets', query: { assignee: String(item.id) } }">{{ item.openTickets }}</router-link>
          <span v-if="item.capacity" class="text-muted"> / {{ item.capacity }}</span>
        </template>
        <template #cell(actions)="{ item }">
          <template v-if="canManage">
            <b-button size="sm" variant="link" class="p-0 mr-2" @click="openForm(item)">Edit</b-button>
            <b-button
              v-if="item.id !== me.id"
              size="sm"
              variant="link"
              class="p-0"
              :class="item.status === 1 ? 'text-danger' : 'text-success'"
              @click="toggleActive(item)"
            >{{ item.status === 1 ? "Deactivate" : "Activate" }}</b-button>
          </template>
        </template>
      </b-table>
    </div>

    <b-modal
      v-model="formOpen"
      :title="form.id ? `Edit ${form.name}` : 'Add agent'"
      centered
      ok-title="Save"
      :ok-disabled="saving || !formValid"
      @ok.prevent="save"
    >
      <b-form @submit.prevent="save">
        <b-form-group label="Name" label-size="sm">
          <b-form-input v-model.trim="form.name" size="sm"></b-form-input>
        </b-form-group>
        <b-form-group
          label="Email or username"
          label-size="sm"
          :description="form.id ? 'What they sign in with. It can\'t be changed.' : 'What they sign in with. Their work email is easiest; it can\'t be changed later.'"
        >
          <b-form-input
            v-model.trim="form.employeeId"
            size="sm"
            placeholder="name@company.com"
            :disabled="!!form.id"
            autocapitalize="none"
            autocorrect="off"
            spellcheck="false"
          ></b-form-input>
        </b-form-group>
        <b-form-row>
          <b-col sm="6">
            <b-form-group label="Email" label-size="sm">
              <b-form-input v-model.trim="form.email" size="sm" type="email"></b-form-input>
            </b-form-group>
          </b-col>
          <b-col sm="6">
            <b-form-group label="Mobile" label-size="sm">
              <b-form-input v-model.trim="form.mobile" size="sm"></b-form-input>
            </b-form-group>
          </b-col>
        </b-form-row>
        <b-form-row>
          <b-col sm="6">
            <b-form-group label="Role" label-size="sm">
              <b-form-select v-model="form.roleId" size="sm" :options="roleOptions" :disabled="form.id === me.id"></b-form-select>
            </b-form-group>
          </b-col>
          <b-col sm="6">
            <b-form-group label="Seat" label-size="sm" description="Light: view and note, can't reply.">
              <b-form-select v-model="form.seatType" size="sm" :options="seatOptions"></b-form-select>
            </b-form-group>
          </b-col>
        </b-form-row>
        <b-form-row>
          <b-col sm="6">
            <b-form-group label="Max open SRs" label-size="sm" description="Auto-assign stops at this. Empty: no limit.">
              <b-form-input v-model.number="form.capacity" size="sm" type="number" min="1"></b-form-input>
            </b-form-group>
          </b-col>
          <b-col sm="6">
            <b-form-group label="Skills" label-size="sm" description="Languages, products. Routing prefers a match.">
              <b-form-tags v-model="form.skills" size="sm" separator=" ," remove-on-delete placeholder="hindi, refunds"></b-form-tags>
            </b-form-group>
          </b-col>
        </b-form-row>
        <b-form-group v-if="teams.length" label="Teams" label-size="sm">
          <b-form-checkbox-group v-model="form.teamIds" :options="teams.map((t) => ({ value: t.id, text: t.name }))"></b-form-checkbox-group>
        </b-form-group>
        <b-form-group :label="form.id ? 'New password (leave blank to keep)' : 'Password'" label-size="sm" :description="canSkipPassword ? 'At least 6 characters, or leave blank: they sign in with Google.' : 'At least 6 characters.'">
          <b-form-input v-model="form.password" size="sm" type="password" autocomplete="new-password"></b-form-input>
        </b-form-group>
        <button type="submit" class="d-none"></button>
      </b-form>
    </b-modal>
  </div>
</template>

<script>
import toast from "@/toast";
import { srApi, asArray, emitTicketsChanged, can, loadDesk } from "@/services/srTickets";

export default {
  name: "AgentsPage",
  data() {
    return {
      agents: [],
      loading: false,
      saving: false,
      formOpen: false,
      form: {},
      google: false,
      roles: [],
      teams: [],
      seats: null,
      seatOptions: [
        { value: "full", text: "Full seat" },
        { value: "light", text: "Light seat" },
      ],
      fields: [
        { key: "name", label: "Name" },
        { key: "employeeId", label: "Login" },
        { key: "email", label: "Email" },
        { key: "mobile", label: "Mobile" },
        { key: "openTickets", label: "Open SRs" },
        { key: "actions", label: "" },
      ],
    };
  },
  computed: {
    me() {
      return this.$store.getters.getLoggedInUser || {};
    },
    isAdmin() {
      return this.$store.getters.isAdmin;
    },
    canManage() {
      return this.isAdmin || can("user:manage");
    },
    roleOptions() {
      return this.roles.filter((r) => r.system !== "light").map((r) => ({ value: r.id, text: r.name }));
    },
    // A new agent whose login is an email can sign in with Google alone.
    canSkipPassword() {
      return this.google && !this.form.id && (this.form.employeeId || "").includes("@");
    },
    formValid() {
      const f = this.form;
      if (!f.name || !f.employeeId) return false;
      if (!f.id && !this.canSkipPassword) return (f.password || "").length >= 6;
      return !f.password || f.password.length >= 6;
    },
  },
  created() {
    this.load();
    srApi.authConfig().then(({ data }) => (this.google = !!data.googleClientId)).catch(() => {});
    loadDesk()
      .then(() => {
        if (!this.canManage && !can("role:manage")) return;
        return Promise.all([srApi.list("roles", { suppressErrorToast: true }), srApi.list("teams", { suppressErrorToast: true })]).then(([r, t]) => {
          this.roles = asArray(r.data, "roles");
          this.teams = asArray(t.data, "teams");
        });
      })
      .catch(() => {});
  },
  methods: {
    async load() {
      this.loading = true;
      try {
        const { data } = await srApi.agents();
        this.agents = asArray(data, "agents").sort((a, b) => b.status - a.status || a.name.localeCompare(b.name));
        this.seats = data.seats || null;
      } catch (e) {
        // toasted
      } finally {
        this.loading = false;
      }
    },
    // The agent's role: its own, else the built-in one its glacier role maps to.
    roleOf(agent) {
      return this.roles.find((r) => r.id === agent.roleId) || this.roles.find((r) => r.system === (agent.role === "ADMIN" ? "admin" : "agent")) || null;
    },
    roleName(agent) {
      if (agent.role === "ADMIN" && !agent.roleId) return "Admin";
      const r = this.roleOf(agent);
      return r && r.system !== "agent" ? r.name : "";
    },
    teamNames(agent) {
      return (agent.teamIds || []).map((id) => (this.teams.find((t) => t.id === id) || {}).name).filter(Boolean).join(", ");
    },
    openForm(agent) {
      const base = { email: "", mobile: "", password: "", seatType: "full", capacity: null, skills: [], teamIds: [] };
      const role = agent ? this.roleOf(agent) : this.roles.find((r) => r.system === "agent");
      this.form = agent
        ? { ...base, id: agent.id, name: agent.name, employeeId: agent.employeeId, email: agent.email || "", mobile: agent.mobile || "", seatType: agent.seatType || "full", capacity: agent.capacity, skills: (agent.skills || []).slice(), teamIds: (agent.teamIds || []).slice(), roleId: role ? role.id : null }
        : { ...base, id: null, name: "", employeeId: "", roleId: role ? role.id : null };
      this.formOpen = true;
    },
    async save() {
      if (!this.formValid || this.saving) return;
      const { id, employeeId, password, ...rest } = this.form;
      const body = { ...rest, email: rest.email || null, mobile: rest.mobile || null, capacity: rest.capacity || null };
      if (!this.roles.length || id === this.me.id) delete body.roleId;
      if (!this.teams.length) delete body.teamIds;
      if (password) body.password = password;
      this.saving = true;
      try {
        if (id) await srApi.updateAgent(id, body);
        // A login that is an email is also their contact email, unless one was given.
        else await srApi.createAgent({ ...body, employeeId, email: body.email || (employeeId.includes("@") ? employeeId : "") });
        toast.success(id ? "Agent updated" : "Agent added");
        this.formOpen = false;
        this.load();
      } catch (e) {
        // toasted
      } finally {
        this.saving = false;
      }
    },
    async toggleActive(agent) {
      try {
        await srApi.updateAgent(agent.id, { status: agent.status === 1 ? 0 : 1 });
        this.load();
        emitTicketsChanged();
      } catch (e) {
        // toasted
      }
    },
  },
};
</script>

<style scoped>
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
</style>
