<template>
  <!-- Super admin: every client org. Open one to work inside it. -->
  <div>
    <div class="d-flex align-items-center mb-3">
      <h1 class="h5 mb-0">Organizations</h1>
      <b-button size="sm" variant="primary" class="ml-auto" @click="openForm(null)">+ New organization</b-button>
    </div>

    <div class="sr-card">
      <b-table :items="orgs" :fields="fields" :busy="loading" small hover responsive class="mb-0" tbody-tr-class="align-middle" show-empty empty-text="No organizations yet.">
        <template #cell(name)="{ item }">
          <span class="brand-dot mr-2" :style="{ background: item.brandColor }"></span>
          <span :class="{ 'text-muted': !item.active }">{{ item.name }}</span>
          <b-badge v-if="!item.active" variant="light" class="ml-1">Inactive</b-badge>
          <b-badge v-if="org && org.id === item.id" variant="info" class="ml-1">Current</b-badge>
        </template>
        <template #cell(slug)="{ item }">
          <code>{{ item.slug }}</code>
        </template>
        <template #cell(utcOffsetMinutes)="{ item }">{{ formatUtcOffset(item.utcOffsetMinutes) }}</template>
        <template #cell(actions)="{ item }">
          <b-button size="sm" variant="link" class="p-0 mr-2" @click="open(item)">Open</b-button>
          <b-button size="sm" variant="link" class="p-0" @click="openForm(item)">Edit</b-button>
        </template>
      </b-table>
    </div>

    <b-modal v-model="formOpen" :title="form.id ? `Edit ${form.name}` : 'New organization'" size="lg" centered ok-title="Save" :ok-disabled="saving || !formValid" @ok.prevent="save">
      <b-form @submit.prevent="save">
        <org-form v-model="form" super-admin :show-active="!!form.id"></org-form>
        <template v-if="!form.id">
          <div class="sr-overline mt-3 mb-2">First admin</div>
          <b-form-row>
            <b-col md="4">
              <b-form-group label="Name" label-size="sm">
                <b-form-input v-model.trim="admin.name" size="sm"></b-form-input>
              </b-form-group>
            </b-col>
            <b-col md="4">
              <b-form-group label="Admin's email or username" label-size="sm">
                <b-form-input
                  v-model.trim="admin.employeeId"
                  size="sm"
                  placeholder="admin@company.com"
                  autocapitalize="none"
                  autocorrect="off"
                  spellcheck="false"
                ></b-form-input>
              </b-form-group>
            </b-col>
            <b-col md="4">
              <b-form-group label="Password" label-size="sm" :description="canSkipPassword ? 'At least 6 characters, or blank for Google sign-in.' : 'At least 6 characters.'">
                <b-form-input v-model="admin.password" size="sm" type="password" autocomplete="new-password"></b-form-input>
              </b-form-group>
            </b-col>
          </b-form-row>
          <p class="small text-muted mb-0">The org starts with a “General” funnel. The admin can add agents and funnels after signing in.</p>
        </template>
        <button type="submit" class="d-none"></button>
      </b-form>
    </b-modal>
  </div>
</template>

<script>
import toast from "@/toast";
import OrgForm from "@/components/OrgForm.vue";
import { srApi, asArray, formatUtcOffset } from "@/services/srTickets";

const EDITABLE = ["name", "slug", "codePrefix", "utcOffsetMinutes", "brandColor", "logoUrl", "iconUrl", "logoShape", "active"];

export default {
  name: "OrgsPage",
  components: { OrgForm },
  data() {
    return {
      orgs: [],
      loading: false,
      saving: false,
      formOpen: false,
      form: {},
      admin: {},
      google: false,
      fields: [
        { key: "name", label: "Organization" },
        { key: "slug", label: "Login code" },
        { key: "codePrefix", label: "SR prefix" },
        { key: "utcOffsetMinutes", label: "Timezone" },
        { key: "agents", label: "Agents" },
        { key: "funnels", label: "Funnels" },
        { key: "openTickets", label: "Open SRs" },
        { key: "actions", label: "" },
      ],
    };
  },
  computed: {
    org() {
      return this.$store.getters.org;
    },
    canSkipPassword() {
      return this.google && (this.admin.employeeId || "").includes("@");
    },
    formValid() {
      if (!this.form.name || !this.form.codePrefix) return false;
      if (this.form.id) return true;
      return !!this.admin.name && !!this.admin.employeeId && ((this.admin.password || "").length >= 6 || (this.canSkipPassword && !this.admin.password));
    },
  },
  created() {
    this.load();
    srApi.authConfig().then(({ data }) => (this.google = !!data.googleClientId)).catch(() => {});
  },
  methods: {
    formatUtcOffset,
    async load() {
      this.loading = true;
      try {
        const { data } = await srApi.orgs();
        this.orgs = asArray(data, "orgs").sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
      } catch (e) {
        // toasted
      } finally {
        this.loading = false;
      }
    },
    openForm(org) {
      this.form = org
        ? EDITABLE.reduce((f, k) => ({ ...f, [k]: org[k] }), { id: org.id })
        : { id: null, name: "", slug: "", codePrefix: "SR", utcOffsetMinutes: 330, brandColor: "#4176e6", logoUrl: "", iconUrl: "", logoShape: "rounded", active: true };
      this.admin = { name: "", employeeId: "", password: "" };
      this.formOpen = true;
    },
    async save() {
      if (!this.formValid || this.saving) return;
      const { id, ...fields } = this.form;
      const body = { ...fields, logoUrl: fields.logoUrl || null, iconUrl: fields.iconUrl || null };
      if (!body.slug) delete body.slug; // the API makes one from the name
      this.saving = true;
      try {
        if (id) await srApi.updateOrg(id, body);
        else {
          const login = this.admin.employeeId;
          await srApi.createOrg({ ...body, admin: { ...this.admin, email: login.includes("@") ? login : null } });
        }
        toast.success(id ? "Organization saved" : "Organization created");
        this.formOpen = false;
        // Editing the org you're in changes its branding/timezone: reload it.
        if (id && this.org && this.org.id === id) window.location.reload();
        else this.load();
      } catch (e) {
        // toasted
      } finally {
        this.saving = false;
      }
    },
    // Work inside this org; reload so nothing from the previous one stays cached.
    open(org) {
      this.$store.dispatch("switchOrg", org.id);
      window.location.assign("/dashboard");
    },
  },
};
</script>

<style scoped>
.brand-dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  vertical-align: middle;
}
</style>
