<template>
  <!-- Triggers (AU1) and time rules (AU2): when an SR is created/updated, or
       has been in a state for some hours, and the conditions hold, run the actions. -->
  <div>
    <page-header title="Automations" subtitle="Triggers run when an SR is created or updated; time rules run once a minute.">
      <b-button variant="primary" @click="edit(null)"><app-icon name="plus" :size="16"></app-icon>New automation</b-button>
    </page-header>

    <section v-for="group in groups" :key="group.event" class="mb-4" :aria-labelledby="`auto-${group.event}`">
      <h2 :id="`auto-${group.event}`" class="sr-overline">{{ group.label }}</h2>
      <div class="sr-card">
        <p v-if="!group.rules.length" class="sr-card-body sr-meta mb-0">None yet.</p>
        <ul v-else class="rules">
          <li v-for="r in group.rules" :key="r.id" class="rule">
            <b-form-checkbox :checked="r.active" switch :aria-label="`${r.name} on`" @change="toggle(r, $event)"></b-form-checkbox>
            <div class="rule-text">
              <strong :class="{ 'text-muted': !r.active }">{{ r.name }}</strong>
              <div class="sr-meta">{{ describe(r) }}</div>
            </div>
            <b-button size="sm" variant="link" class="p-0 mr-2" @click="edit(r)">Edit</b-button>
            <b-button size="sm" variant="link" class="p-0 text-danger" @click="remove(r)">Delete</b-button>
          </li>
        </ul>
      </div>
    </section>

    <b-modal v-model="formOpen" :title="form.id ? `Edit ${form.name}` : 'New automation'" ok-title="Save" :ok-disabled="!form.name.trim() || !form.actions.length" size="lg" scrollable centered @ok.prevent="save">
      <b-form-group label="Name" label-for="au-name"><b-form-input id="au-name" v-model="form.name"></b-form-input></b-form-group>
      <b-form-row>
        <b-col md="4"><b-form-group label="When" label-for="au-event"><b-form-select id="au-event" v-model="form.event" :options="events"></b-form-select></b-form-group></b-col>
        <template v-if="form.event === 'time'">
          <b-col md="3"><b-form-group label="Hours" label-for="au-hours"><b-form-input id="au-hours" v-model.number="form.hours" type="number" min="1"></b-form-input></b-form-group></b-col>
          <b-col md="5"><b-form-group label="Since" label-for="au-since"><b-form-select id="au-since" v-model="form.since" :options="sinceOptions"></b-form-select></b-form-group></b-col>
        </template>
      </b-form-row>

      <h3 class="sr-overline">If all of these hold</h3>
      <div v-for="(c, i) in form.conditions" :key="`c${i}`" class="row-edit">
        <b-form-select v-model="c.field" :options="fieldOptions" size="sm" aria-label="Field"></b-form-select>
        <b-form-select v-model="c.op" :options="opOptions" size="sm" aria-label="Condition"></b-form-select>
        <b-form-select v-if="valueChoices(c.field)" v-model="c.value" :options="valueChoices(c.field)" size="sm" aria-label="Value"></b-form-select>
        <b-form-input v-else v-model="c.value" size="sm" aria-label="Value"></b-form-input>
        <icon-button icon="x" label="Remove condition" size="sm" @click="form.conditions.splice(i, 1)"></icon-button>
      </div>
      <b-button size="sm" variant="outline-secondary" class="mb-3" @click="form.conditions.push({ field: 'status', op: 'is', value: 'pending' })"><app-icon name="plus" :size="14"></app-icon>Add condition</b-button>

      <h3 class="sr-overline">Then</h3>
      <div v-for="(a, i) in form.actions" :key="`a${i}`" class="row-edit">
        <b-form-select v-model="a.type" :options="actionOptions" size="sm" aria-label="Action"></b-form-select>
        <b-form-select v-if="actionChoices(a.type)" v-model="a.value" :options="actionChoices(a.type)" size="sm" aria-label="Value"></b-form-select>
        <b-form-textarea v-else-if="a.type === 'reply'" v-model="a.value" rows="2" size="sm" :placeholder="replyPlaceholder" aria-label="Reply"></b-form-textarea>
        <b-form-input v-else v-model="a.value" size="sm" aria-label="Value"></b-form-input>
        <b-form-input v-if="a.type === 'notify'" v-model="a.message" size="sm" placeholder="What to say" aria-label="Message"></b-form-input>
        <icon-button icon="x" label="Remove action" size="sm" @click="form.actions.splice(i, 1)"></icon-button>
      </div>
      <b-button size="sm" variant="outline-secondary" @click="form.actions.push({ type: 'tag_add', value: '' })"><app-icon name="plus" :size="14"></app-icon>Add action</b-button>
    </b-modal>
  </div>
</template>

<script>
import toast from "@/toast";
import PageHeader from "@/components/ui/PageHeader.vue";
import IconButton from "@/components/ui/IconButton.vue";
import { confirmDialog } from "@/components/ui/confirm";
import { srApi, asArray, STATUSES, PRIORITIES, CHANNELS, activeAgents, deskState, loadDesk, loadPipelines, srState } from "@/services/srTickets";

const FIELD_TEXT = { status: "Status", priority: "Priority", channel: "Channel", pipelineId: "Funnel", teamId: "Team", stageId: "Disposition", tags: "Tags", title: "Title", assigned: "Has an assignee", language: "Language" };
const OP_TEXT = { is: "is", is_not: "is not", contains: "contains", includes: "includes", not_includes: "doesn't include" };
const ACTION_TEXT = { assign: "Assign to", team: "Move to team", priority: "Set priority", status: "Set status", tag_add: "Add tag", tag_remove: "Remove tag", notify: "Notify", reply: "Reply to the customer" };
const SINCE_TEXT = { statusChangedAt: "the status last changed", createdAt: "it was created", lastAgentReplyAt: "our last reply", lastCustomerMessageAt: "the customer's last message", updatedAt: "it was last updated" };

const blank = () => ({ id: null, name: "", event: "created", hours: 48, since: "statusChangedAt", conditions: [], actions: [{ type: "tag_add", value: "" }], active: true });

export default {
  name: "AutomationsPage",
  components: { PageHeader, IconButton },
  data() {
    return {
      rules: [],
      agents: [],
      options: { fields: [], ops: [], actions: [], since: [] },
      formOpen: false,
      form: blank(),
      // Bound, not literal: Vue would read {{ }} in an attribute as interpolation.
      replyPlaceholder: "Hi {{customer.name}}, …",
      events: [
        { value: "created", text: "An SR is created" },
        { value: "updated", text: "An SR is updated" },
        { value: "time", text: "Time passes" },
      ],
    };
  },
  computed: {
    groups() {
      return this.events.map((e) => ({ event: e.value, label: e.text, rules: this.rules.filter((r) => r.event === e.value) }));
    },
    fieldOptions() {
      return this.options.fields.map((f) => ({ value: f, text: FIELD_TEXT[f] || f }));
    },
    opOptions() {
      return this.options.ops.map((o) => ({ value: o, text: OP_TEXT[o] || o }));
    },
    actionOptions() {
      return this.options.actions.map((a) => ({ value: a, text: ACTION_TEXT[a] || a }));
    },
    sinceOptions() {
      return this.options.since.map((s) => ({ value: s, text: SINCE_TEXT[s] || s }));
    },
  },
  created() {
    this.load();
    loadPipelines().catch(() => {});
    loadDesk().catch(() => {});
    activeAgents().then((a) => (this.agents = a)).catch(() => {});
    srApi.automationOptions().then(({ data }) => (this.options = data)).catch(() => {});
  },
  methods: {
    async load() {
      try {
        const { data } = await srApi.list("triggers");
        this.rules = asArray(data, "triggers");
      } catch (e) {
        // toasted
      }
    },
    valueChoices(field) {
      if (field === "status") return STATUSES.map((s) => ({ value: s.value, text: s.text }));
      if (field === "priority") return PRIORITIES.map((p) => ({ value: p.value, text: p.text }));
      if (field === "channel") return CHANNELS.map((c) => ({ value: c.value, text: c.text }));
      if (field === "pipelineId") return srState.pipelines.map((p) => ({ value: p.id, text: p.name }));
      if (field === "teamId") return deskState.teams.map((t) => ({ value: t.id, text: t.name }));
      if (field === "assigned") return [{ value: true, text: "Yes" }, { value: false, text: "No" }];
      return null;
    },
    actionChoices(type) {
      if (type === "status") return STATUSES.map((s) => ({ value: s.value, text: s.text }));
      if (type === "priority") return PRIORITIES.map((p) => ({ value: p.value, text: p.text }));
      if (type === "team") return deskState.teams.map((t) => ({ value: t.id, text: t.name }));
      if (type === "assign") return [{ value: "auto", text: "The team's next agent" }, ...this.agents.map((a) => ({ value: a.id, text: a.name }))];
      if (type === "notify") return [{ value: "assignee", text: "The assignee" }, { value: "team_leads", text: "The team leads" }, ...this.agents.map((a) => ({ value: a.id, text: a.name }))];
      return null;
    },
    describe(r) {
      const when = r.event === "time" ? `${r.hours} h after ${SINCE_TEXT[r.since] || r.since}` : r.event === "created" ? "On create" : "On update";
      const cond = r.conditions.map((c) => `${FIELD_TEXT[c.field] || c.field} ${OP_TEXT[c.op] || c.op} ${this.valueText(c.field, c.value)}`).join(" and ");
      const acts = r.actions.map((a) => `${(ACTION_TEXT[a.type] || a.type).toLowerCase()}${a.type === "reply" ? "" : ` ${this.actionValueText(a)}`}`).join(", ");
      return `${when}${cond ? `, if ${cond}` : ""}: ${acts}`;
    },
    valueText(field, value) {
      const choice = (this.valueChoices(field) || []).find((o) => String(o.value) === String(value));
      return choice ? choice.text : value;
    },
    actionValueText(a) {
      const choice = (this.actionChoices(a.type) || []).find((o) => String(o.value) === String(a.value));
      return choice ? choice.text : a.value;
    },
    edit(r) {
      this.form = r ? { ...blank(), ...JSON.parse(JSON.stringify(r)) } : blank();
      this.formOpen = true;
    },
    async save() {
      const { id, name, event, hours, since, conditions, actions, active } = this.form;
      const body = { name, event, conditions, actions, active, ...(event === "time" ? { hours, since } : { hours: null, since: null }) };
      try {
        if (id) await srApi.updateIn("triggers", id, body);
        else await srApi.createIn("triggers", body);
        toast.success("Automation saved");
        this.formOpen = false;
        this.load();
      } catch (e) {
        // toasted
      }
    },
    async toggle(r, active) {
      try {
        await srApi.updateIn("triggers", r.id, { active });
        r.active = active;
      } catch (e) {
        // toasted
      }
    },
    async remove(r) {
      if (!(await confirmDialog(this, { title: `Delete ${r.name}?`, message: "This can't be undone.", okTitle: "Delete", danger: true }))) return;
      try {
        await srApi.deleteIn("triggers", r.id);
        this.load();
      } catch (e) {
        // toasted
      }
    },
  },
};
</script>

<style scoped>
.rules {
  margin: 0;
  padding: 0;
  list-style: none;
}
.rule {
  display: flex;
  align-items: center;
  gap: var(--sr-space-3);
  padding: var(--sr-space-3) var(--sr-space-4);
}
.rule + .rule {
  border-top: 1px solid var(--sr-border);
}
.rule-text {
  flex: 1;
  min-width: 0;
}
.row-edit {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: var(--sr-space-2);
  margin-bottom: var(--sr-space-2);
}
.row-edit .custom-select,
.row-edit .form-control {
  flex: 1 1 160px;
}
</style>
