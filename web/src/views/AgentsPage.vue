<template>
  <div>
    <div class="d-flex align-items-center mb-3">
      <h1 class="sr-page-title mb-0">Agents</h1>
      <b-button v-if="isAdmin" size="sm" variant="primary" class="ml-auto" @click="openForm(null)">+ Add agent</b-button>
    </div>

    <div class="sr-card">
      <b-table :items="agents" :fields="fields" :busy="loading" small hover responsive class="mb-0" tbody-tr-class="align-middle">
        <template #cell(name)="{ item }">
          <span :class="{ 'text-muted': item.status !== 1 }">{{ item.name }}</span>
          <b-badge v-if="item.role === 'ADMIN'" variant="info" class="ml-1">Admin</b-badge>
          <b-badge v-if="item.status !== 1" variant="light" class="ml-1">Inactive</b-badge>
        </template>
        <template #cell(openTickets)="{ item }">
          <router-link :to="{ path: '/dashboard/tickets', query: { assignee: String(item.id) } }">{{ item.openTickets }}</router-link>
        </template>
        <template #cell(actions)="{ item }">
          <template v-if="isAdmin">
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
        <b-form-group label="Role" label-size="sm">
          <b-form-select v-model="form.role" size="sm" :options="roleOptions" :disabled="form.id === me.id"></b-form-select>
        </b-form-group>
        <b-form-group :label="form.id ? 'New password (leave blank to keep)' : 'Password'" label-size="sm" description="At least 6 characters.">
          <b-form-input v-model="form.password" size="sm" type="password" autocomplete="new-password"></b-form-input>
        </b-form-group>
        <button type="submit" class="d-none"></button>
      </b-form>
    </b-modal>
  </div>
</template>

<script>
import toast from "@/toast";
import { srApi, asArray, emitTicketsChanged } from "@/services/srTickets";

export default {
  name: "AgentsPage",
  data() {
    return {
      agents: [],
      loading: false,
      saving: false,
      formOpen: false,
      form: {},
      roleOptions: [
        { value: "AGENT", text: "Agent" },
        { value: "ADMIN", text: "Admin" },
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
    formValid() {
      const f = this.form;
      if (!f.name || !f.employeeId) return false;
      if (!f.id) return (f.password || "").length >= 6;
      return !f.password || f.password.length >= 6;
    },
  },
  created() {
    this.load();
  },
  methods: {
    async load() {
      this.loading = true;
      try {
        const { data } = await srApi.agents();
        this.agents = asArray(data, "agents").sort((a, b) => b.status - a.status || a.name.localeCompare(b.name));
      } catch (e) {
        // toasted
      } finally {
        this.loading = false;
      }
    },
    openForm(agent) {
      this.form = agent
        ? { id: agent.id, name: agent.name, employeeId: agent.employeeId, email: agent.email || "", mobile: agent.mobile || "", role: agent.role, password: "" }
        : { id: null, name: "", employeeId: "", email: "", mobile: "", role: "AGENT", password: "" };
      this.formOpen = true;
    },
    async save() {
      if (!this.formValid || this.saving) return;
      const { id, employeeId, password, ...rest } = this.form;
      const body = { ...rest, email: rest.email || null, mobile: rest.mobile || null };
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
