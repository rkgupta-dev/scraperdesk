<template>
  <!-- Macros (P1a, P1b): saved replies with placeholders and actions, shared
       (settings:manage) or personal. Used from the reply box with "/". -->
  <div>
    <page-header title="Macros" subtitle="Type / in the reply box to use one. Placeholders fill in the customer, SR and your name.">
      <b-button variant="primary" @click="edit(null)"><app-icon name="plus" :size="16"></app-icon>New macro</b-button>
    </page-header>

    <div class="toolbar mb-3">
      <b-form-input v-model="q" type="search" placeholder="Search macros" aria-label="Search macros" class="search"></b-form-input>
    </div>

    <empty-state v-if="!loading && !shown.length" class="sr-card" icon="zap" title="No macros yet" description="Save the replies you send often."></empty-state>
    <div v-else class="sr-card">
      <b-table :items="shown" :fields="fields" :busy="loading" responsive small hover class="mb-0">
        <template #cell(name)="{ item }">
          <strong>{{ item.name }}</strong>
          <b-badge :variant="item.shared ? 'info' : 'light'" class="ml-1">{{ item.shared ? "Shared" : "Mine" }}</b-badge>
          <div class="macro-body">{{ item.body }}</div>
        </template>
        <template #cell(actions)="{ item }">
          <span v-for="(a, i) in item.actions" :key="i" class="chip">{{ actionText(a) }}</span>
          <span v-if="!item.actions.length" class="text-muted">—</span>
        </template>
        <template #cell(usageCount)="{ item }"><span class="sr-num">{{ item.usageCount || 0 }}</span></template>
        <template #cell(edit)="{ item }">
          <template v-if="!item.shared || canShare">
            <b-button size="sm" variant="link" class="p-0 mr-2" @click="edit(item)">Edit</b-button>
            <b-button size="sm" variant="link" class="p-0 text-danger" @click="remove(item)">Delete</b-button>
          </template>
        </template>
      </b-table>
    </div>

    <b-modal v-model="formOpen" :title="form.id ? `Edit ${form.name}` : 'New macro'" ok-title="Save" :ok-disabled="!form.name.trim()" size="lg" centered @ok.prevent="save">
      <b-form-group label="Name" label-for="m-name"><b-form-input id="m-name" v-model="form.name" maxlength="80"></b-form-input></b-form-group>
      <b-form-group label="Reply" label-for="m-body">
        <b-form-textarea id="m-body" v-model="form.body" rows="5"></b-form-textarea>
        <template #description>
          Placeholders:
          <button v-for="p in placeholders" :key="p" type="button" class="ph" @click="form.body += p">{{ p }}</button>
        </template>
      </b-form-group>
      <b-form-group label="Then">
        <div v-for="(a, i) in form.actions" :key="i" class="action-row">
          <b-form-select v-model="a.type" :options="actionTypes" size="sm" aria-label="Action"></b-form-select>
          <b-form-select v-if="a.type === 'status'" v-model="a.value" :options="statusOptions" size="sm" aria-label="Status"></b-form-select>
          <b-form-select v-else-if="a.type === 'priority'" v-model="a.value" :options="priorityOptions" size="sm" aria-label="Priority"></b-form-select>
          <b-form-select v-else-if="a.type === 'assign'" v-model="a.value" :options="agentOptions" size="sm" aria-label="Agent"></b-form-select>
          <b-form-select v-else-if="a.type === 'team'" v-model="a.value" :options="teamOptions" size="sm" aria-label="Team"></b-form-select>
          <b-form-input v-else v-model="a.value" size="sm" placeholder="tag" aria-label="Tag"></b-form-input>
          <icon-button icon="x" label="Remove action" size="sm" @click="form.actions.splice(i, 1)"></icon-button>
        </div>
        <b-button size="sm" variant="outline-secondary" @click="form.actions.push({ type: 'status', value: 'pending' })"><app-icon name="plus" :size="14"></app-icon>Add action</b-button>
      </b-form-group>
      <b-form-checkbox v-if="!form.id && canShare" v-model="form.shared">Shared with the team</b-form-checkbox>
    </b-modal>
  </div>
</template>

<script>
import toast from "@/toast";
import PageHeader from "@/components/ui/PageHeader.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import IconButton from "@/components/ui/IconButton.vue";
import { confirmDialog } from "@/components/ui/confirm";
import { srApi, asArray, can, STATUSES, PRIORITIES, activeAgents, deskState, loadDesk } from "@/services/srTickets";

const ACTION_TYPES = [
  { value: "status", text: "Set status (when sent)" },
  { value: "priority", text: "Set priority" },
  { value: "tag_add", text: "Add tag" },
  { value: "tag_remove", text: "Remove tag" },
  { value: "assign", text: "Assign to" },
  { value: "team", text: "Move to team" },
];

export default {
  name: "MacrosPage",
  components: { PageHeader, EmptyState, IconButton },
  data() {
    return {
      macros: [],
      agents: [],
      q: "",
      loading: false,
      formOpen: false,
      form: { id: null, name: "", body: "", actions: [], shared: false },
      actionTypes: ACTION_TYPES,
      placeholders: ["{{customer.name}}", "{{ticket.code}}", "{{ticket.title}}", "{{agent.name}}", "{{org.name}}"],
      fields: [
        { key: "name", label: "Macro" },
        { key: "actions", label: "Actions" },
        { key: "usageCount", label: "Used", class: "text-nowrap" },
        { key: "edit", label: "", class: "text-right text-nowrap" },
      ],
    };
  },
  computed: {
    canShare() {
      return can("settings:manage");
    },
    shown() {
      const q = this.q.trim().toLowerCase();
      return q ? this.macros.filter((m) => m.name.toLowerCase().includes(q) || m.body.toLowerCase().includes(q)) : this.macros;
    },
    statusOptions() {
      return STATUSES.map((s) => ({ value: s.value, text: s.text }));
    },
    priorityOptions() {
      return PRIORITIES.map((p) => ({ value: p.value, text: p.text }));
    },
    agentOptions() {
      return [{ value: "auto", text: "The team's next agent" }, ...this.agents.map((a) => ({ value: a.id, text: a.name }))];
    },
    teamOptions() {
      return deskState.teams.map((t) => ({ value: t.id, text: t.name }));
    },
  },
  created() {
    this.load();
    activeAgents().then((a) => (this.agents = a)).catch(() => {});
    loadDesk().catch(() => {});
  },
  methods: {
    async load() {
      this.loading = true;
      try {
        const { data } = await srApi.list("macros");
        this.macros = asArray(data, "macros");
      } catch (e) {
        // toasted
      } finally {
        this.loading = false;
      }
    },
    actionText(a) {
      const type = (ACTION_TYPES.find((t) => t.value === a.type) || {}).text || a.type;
      let value = a.value;
      if (a.type === "status") value = (STATUSES.find((s) => s.value === a.value) || {}).text;
      if (a.type === "assign") value = a.value === "auto" ? "next agent" : (this.agents.find((x) => x.id === Number(a.value)) || {}).name;
      if (a.type === "team") value = (deskState.teams.find((t) => t.id === Number(a.value)) || {}).name;
      return `${type.replace(/ \(.*\)/, "")}: ${value || a.value}`;
    },
    edit(m) {
      this.form = m ? { id: m.id, name: m.name, body: m.body, actions: JSON.parse(JSON.stringify(m.actions)), shared: m.shared } : { id: null, name: "", body: "", actions: [], shared: this.canShare };
      this.formOpen = true;
    },
    async save() {
      const body = { name: this.form.name.trim(), body: this.form.body, actions: this.form.actions.filter((a) => a.value !== null && a.value !== "") };
      try {
        if (this.form.id) await srApi.updateIn("macros", this.form.id, body);
        else await srApi.createIn("macros", { ...body, personal: !this.form.shared });
        toast.success("Macro saved");
        this.formOpen = false;
        this.load();
      } catch (e) {
        // toasted
      }
    },
    async remove(m) {
      if (!(await confirmDialog(this, { title: `Delete ${m.name}?`, message: "This can't be undone.", okTitle: "Delete", danger: true }))) return;
      try {
        await srApi.deleteIn("macros", m.id);
        this.load();
      } catch (e) {
        // toasted
      }
    },
  },
};
</script>

<style scoped>
.search {
  max-width: 320px;
}
.macro-body {
  max-width: 560px;
  margin-top: 2px;
  overflow: hidden;
  font-size: var(--sr-text-sm);
  color: var(--sr-text-secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chip {
  display: inline-block;
  margin: 0 var(--sr-space-1) var(--sr-space-1) 0;
  padding: 1px var(--sr-space-2);
  font-size: var(--sr-text-xs);
  background: var(--sr-gray-100);
  border-radius: var(--sr-radius-pill);
}
.ph {
  margin: 2px 4px 0 0;
  padding: 0 6px;
  font-family: var(--sr-font-mono, monospace);
  font-size: var(--sr-text-xs);
  color: var(--sr-primary);
  background: var(--sr-primary-soft);
  border: 0;
  border-radius: var(--sr-radius-sm, 4px);
}
.action-row {
  display: flex;
  gap: var(--sr-space-2);
  margin-bottom: var(--sr-space-2);
}
.action-row .custom-select,
.action-row .form-control {
  max-width: 240px;
}
</style>
