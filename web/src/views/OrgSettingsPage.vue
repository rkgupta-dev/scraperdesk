<template>
  <!-- Admin: this org's name, branding, timezone, SR codes and default dispositions. -->
  <div>
    <h1 class="h5 mb-3">Organization</h1>

    <div v-if="loading" class="text-center py-5"><b-spinner small></b-spinner></div>
    <template v-else-if="settings">
      <div class="sr-card p-3 mb-3">
        <div class="d-flex align-items-baseline mb-2">
          <div class="sr-overline">Settings</div>
          <div class="sr-meta ml-2">Login code: <b>{{ settings.slug }}</b></div>
        </div>
        <b-form @submit.prevent="save">
          <org-form v-model="form"></org-form>
          <b-button type="submit" size="sm" variant="primary" :disabled="saving || !dirty || !form.name">Save</b-button>
        </b-form>
      </div>

      <div class="sr-card p-3">
        <div class="d-flex align-items-baseline mb-2">
          <div class="sr-overline">Default dispositions</div>
          <div class="sr-meta ml-2">New funnels start with these. Set them from a funnel in Funnels &amp; dispositions.</div>
        </div>
        <div class="d-flex flex-wrap mb-2">
          <stage-chip v-for="(d, i) in settings.defaultDispositions" :key="i" :stage="d" class="mr-1 mb-1"></stage-chip>
        </div>
        <b-button size="sm" variant="outline-secondary" :disabled="saving" @click="resetDispositions">Reset to the built-in defaults</b-button>
      </div>
    </template>
  </div>
</template>

<script>
import toast from "@/toast";
import OrgForm from "@/components/OrgForm.vue";
import StageChip from "@/components/StageChip.vue";
import { srApi } from "@/services/srTickets";

const FIELDS = ["name", "codePrefix", "utcOffsetMinutes", "brandColor", "logoUrl", "iconUrl", "logoShape"];

export default {
  name: "OrgSettingsPage",
  components: { OrgForm, StageChip },
  data() {
    return { settings: null, form: {}, loading: false, saving: false };
  },
  computed: {
    dirty() {
      return !!this.settings && FIELDS.some((k) => (this.form[k] || null) !== (this.settings[k] || null));
    },
  },
  created() {
    this.load();
  },
  methods: {
    show(settings) {
      this.settings = settings;
      this.form = FIELDS.reduce((f, k) => ({ ...f, [k]: settings[k] }), {});
      this.$store.commit("UPDATE_ORG", settings);
    },
    async load() {
      this.loading = true;
      try {
        const { data } = await srApi.currentOrg();
        this.show(data);
      } catch (e) {
        // toasted
      } finally {
        this.loading = false;
      }
    },
    async update(body, message) {
      this.saving = true;
      try {
        const { data } = await srApi.updateCurrentOrg(body);
        this.show(data);
        toast.success(message);
      } catch (e) {
        // toasted
      } finally {
        this.saving = false;
      }
    },
    save() {
      return this.update({ ...this.form, logoUrl: this.form.logoUrl || null, iconUrl: this.form.iconUrl || null }, "Organization saved");
    },
    async resetDispositions() {
      const ok = await this.$bvModal.msgBoxConfirm("New funnels will start with the built-in dispositions. Existing funnels don't change.", {
        okTitle: "Reset",
        centered: true,
        size: "sm",
      });
      if (ok) this.update({ defaultDispositions: null }, "Default dispositions reset");
    },
  },
};
</script>
