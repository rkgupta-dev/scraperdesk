<template>
  <!-- Custom fields (T5) shown on every SR; "required to solve" blocks solving until filled. -->
  <div>
    <page-header title="Custom fields" subtitle="Extra details your team records on every SR.">
      <b-button variant="primary" @click="edit(null)"><app-icon name="plus" :size="16"></app-icon>New field</b-button>
    </page-header>
    <empty-state v-if="!loading && !fields.length" class="sr-card" icon="list-checks" title="No custom fields" description="Add fields like an order number or root cause."></empty-state>
    <div v-else class="sr-card">
      <b-table :items="fields" :fields="columns" :busy="loading" responsive small hover class="mb-0">
        <template #cell(label)="{ item }">
          <strong :class="{ 'text-muted': !item.active }">{{ item.label }}</strong>
          <b-badge v-if="!item.active" variant="light" class="ml-1">Hidden</b-badge>
          <div class="sr-meta"><code>{{ item.key }}</code></div>
        </template>
        <template #cell(type)="{ item }">
          {{ typeText(item.type) }}
          <div v-if="item.type === 'dropdown'" class="sr-meta">{{ item.options.join(", ") }}</div>
        </template>
        <template #cell(requiredOnSolve)="{ item }">{{ item.requiredOnSolve ? "Yes" : "No" }}</template>
        <template #cell(actions)="{ item }">
          <b-button size="sm" variant="link" class="p-0 mr-2" @click="edit(item)">Edit</b-button>
          <b-button size="sm" variant="link" class="p-0 text-danger" @click="remove(item)">Delete</b-button>
        </template>
      </b-table>
    </div>

    <b-modal v-model="formOpen" :title="form.id ? `Edit ${form.label}` : 'New field'" ok-title="Save" :ok-disabled="!form.label.trim()" centered @ok.prevent="save">
      <b-form-group label="Label" label-for="cf-label"><b-form-input id="cf-label" v-model="form.label" maxlength="80"></b-form-input></b-form-group>
      <b-form-group label="Type" label-for="cf-type"><b-form-select id="cf-type" v-model="form.type" :options="types" :disabled="!!form.id"></b-form-select></b-form-group>
      <b-form-group v-if="form.type === 'dropdown'" label="Options" label-for="cf-options">
        <b-form-tags input-id="cf-options" v-model="form.options" separator="," remove-on-delete placeholder="Add an option"></b-form-tags>
      </b-form-group>
      <b-form-checkbox v-model="form.requiredOnSolve">Required to solve an SR</b-form-checkbox>
      <b-form-checkbox v-model="form.active">Shown on SRs</b-form-checkbox>
    </b-modal>
  </div>
</template>

<script>
import toast from "@/toast";
import PageHeader from "@/components/ui/PageHeader.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import { confirmDialog } from "@/components/ui/confirm";
import { srApi, asArray } from "@/services/srTickets";

const TYPES = [
  { value: "text", text: "Text" },
  { value: "number", text: "Number" },
  { value: "date", text: "Date" },
  { value: "dropdown", text: "Dropdown" },
  { value: "checkbox", text: "Checkbox" },
];

export default {
  name: "CustomFieldsPage",
  components: { PageHeader, EmptyState },
  data() {
    return {
      fields: [],
      loading: false,
      formOpen: false,
      form: { id: null, label: "", type: "text", options: [], requiredOnSolve: false, active: true },
      types: TYPES,
      columns: [
        { key: "label", label: "Field" },
        { key: "type", label: "Type" },
        { key: "requiredOnSolve", label: "Required to solve" },
        { key: "actions", label: "", class: "text-right text-nowrap" },
      ],
    };
  },
  created() {
    this.load();
  },
  methods: {
    typeText(t) {
      return (TYPES.find((x) => x.value === t) || {}).text || t;
    },
    async load() {
      this.loading = true;
      try {
        const { data } = await srApi.list("custom-fields");
        this.fields = asArray(data, "customFields");
      } catch (e) {
        // toasted
      } finally {
        this.loading = false;
      }
    },
    edit(f) {
      this.form = f ? { ...f, options: f.options.slice() } : { id: null, label: "", type: "text", options: [], requiredOnSolve: false, active: true };
      this.formOpen = true;
    },
    async save() {
      const { id, label, type, options, requiredOnSolve, active } = this.form;
      try {
        if (id) await srApi.updateIn("custom-fields", id, { label, options, requiredOnSolve, active });
        else await srApi.createIn("custom-fields", { label, type, options, requiredOnSolve, active });
        toast.success("Field saved");
        this.formOpen = false;
        this.load();
      } catch (e) {
        // toasted
      }
    },
    async remove(f) {
      if (!(await confirmDialog(this, { title: `Delete ${f.label}?`, message: "Values already on SRs are no longer shown or exported. Hide it instead to keep them.", okTitle: "Delete", danger: true }))) return;
      try {
        await srApi.deleteIn("custom-fields", f.id);
        this.load();
      } catch (e) {
        // toasted
      }
    },
  },
};
</script>
