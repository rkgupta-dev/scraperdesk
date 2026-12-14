<template>
  <!-- Admin: API keys for other systems, each with its own permissions. -->
  <div>
    <div class="d-flex align-items-center mb-3">
      <h1 class="sr-page-title mb-0">API clients</h1>
      <b-button size="sm" variant="primary" class="ml-auto" @click="openForm(null)">+ New API client</b-button>
    </div>

    <div class="sr-card">
      <b-table
        :items="clients"
        :fields="fields"
        :busy="loading"
        show-empty
        empty-text="No API clients yet."
        small
        hover
        responsive
        class="mb-0"
        tbody-tr-class="align-middle"
      >
        <template #cell(name)="{ item }">
          <span :class="{ 'text-muted': !item.active }">{{ item.name }}</span>
          <b-badge v-if="!item.active" variant="light" class="ml-1">Revoked</b-badge>
          <div class="sr-meta"><code>{{ item.keyPrefix }}…</code></div>
        </template>
        <template #cell(scopes)="{ item }">
          <b-badge v-if="presetOf(item.scopes)" variant="info" class="mr-1">{{ presetOf(item.scopes) }}</b-badge>
          <template v-else>
            <b-badge v-for="s in item.scopes" :key="s" variant="light" class="mr-1" :title="scopeLabel(s)">{{ s }}</b-badge>
          </template>
        </template>
        <template #cell(lastUsedAt)="{ item }">
          <span v-if="item.lastUsedAt" :title="formatTime(item.lastUsedAt)">{{ formatRelativeTime(item.lastUsedAt) }}</span>
          <span v-else class="text-muted">Never</span>
        </template>
        <template #cell(createdAt)="{ item }">
          <span :title="formatTime(item.createdAt)">{{ formatRelativeTime(item.createdAt) }}</span>
          <div v-if="item.createdBy" class="sr-meta">by {{ item.createdBy.name }}</div>
        </template>
        <template #cell(actions)="{ item }">
          <b-button size="sm" variant="link" class="p-0 mr-2" @click="openForm(item)">Edit</b-button>
          <b-button size="sm" variant="link" class="p-0 mr-2" @click="rotate(item)">New key</b-button>
          <b-button
            size="sm"
            variant="link"
            class="p-0 mr-2"
            :class="item.active ? 'text-danger' : 'text-success'"
            @click="toggleActive(item)"
          >{{ item.active ? "Revoke" : "Activate" }}</b-button>
          <b-button size="sm" variant="link" class="p-0 text-danger" @click="remove(item)">Delete</b-button>
        </template>
      </b-table>
    </div>

    <p class="sr-meta mt-3 mb-0">
      Send the key as <code>Authorization: Bearer srk_…</code> (or <code>X-Api-Key</code>) to the same
      <code>{{ apiBase }}/crm/…</code> endpoints the app uses. A key only works for this organization, and only for what its
      permissions allow.
    </p>

    <b-modal
      v-model="formOpen"
      :title="form.id ? `Edit ${form.name}` : 'New API client'"
      centered
      ok-title="Save"
      :ok-disabled="saving || !formValid"
      @ok.prevent="save"
    >
      <b-form @submit.prevent="save">
        <b-form-group label="Name" label-size="sm" description="Who uses it, e.g. &quot;Website chat bot&quot;.">
          <b-form-input v-model.trim="form.name" size="sm"></b-form-input>
        </b-form-group>
        <b-form-group label="Access" label-size="sm">
          <b-form-radio-group v-model="form.preset" :options="presetOptions" size="sm" @change="applyPreset"></b-form-radio-group>
        </b-form-group>
        <b-form-group label="Permissions" label-size="sm">
          <b-form-checkbox-group v-model="form.scopes" stacked size="sm" @change="form.preset = presetKeyOf(form.scopes)">
            <b-form-checkbox v-for="s in scopes" :key="s.key" :value="s.key">
              {{ s.label }} <span class="sr-meta">{{ s.key }}</span>
            </b-form-checkbox>
          </b-form-checkbox-group>
        </b-form-group>
        <button type="submit" class="d-none"></button>
      </b-form>
    </b-modal>

    <b-modal v-model="keyOpen" title="Copy the API key now" centered ok-only ok-title="Done" no-close-on-backdrop>
      <p class="small">This is the only time the key for <b>{{ newKey.name }}</b> is shown. Store it somewhere safe.</p>
      <b-input-group size="sm">
        <b-form-input :value="newKey.key" readonly class="text-monospace" @focus="$event.target.select()"></b-form-input>
        <b-input-group-append>
          <b-button variant="outline-secondary" @click="copy(newKey.key)">Copy</b-button>
        </b-input-group-append>
      </b-input-group>
      <div class="sr-overline mt-3 mb-1">Try it</div>
      <pre class="small bg-light p-2 mb-0 text-wrap">curl -H "Authorization: Bearer {{ newKey.key }}" {{ apiBase }}/crm/tickets</pre>
    </b-modal>
  </div>
</template>

<script>
import toast from "@/toast";
import { baseUrl } from "@/services/axios";
import { srApi, formatTime, formatRelativeTime } from "@/services/srTickets";

const VIEW_ONLY = ["tickets:read", "agents:read", "analytics:read"];
const MANAGE_TICKETS = [
  "tickets:read",
  "tickets:create",
  "tickets:comment",
  "tickets:update",
  "tickets:disposition",
  "tickets:assign",
  "agents:read",
];
const PRESETS = { view: VIEW_ONLY, manage: MANAGE_TICKETS };
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

export default {
  name: "ApiClientsPage",
  data() {
    return {
      clients: [],
      scopes: [],
      loading: false,
      saving: false,
      formOpen: false,
      form: { scopes: [] },
      keyOpen: false,
      newKey: {},
      apiBase: /^https?:/.test(baseUrl) ? baseUrl : window.location.origin + baseUrl,
      presetOptions: [
        { value: "view", text: "View only" },
        { value: "manage", text: "Manage tickets" },
        { value: "custom", text: "Custom" },
      ],
      fields: [
        { key: "name", label: "Name" },
        { key: "scopes", label: "Permissions" },
        { key: "lastUsedAt", label: "Last used" },
        { key: "createdAt", label: "Created" },
        { key: "actions", label: "" },
      ],
    };
  },
  computed: {
    formValid() {
      return !!this.form.name && this.form.scopes.length > 0;
    },
  },
  created() {
    this.load();
  },
  methods: {
    formatTime,
    formatRelativeTime,
    async load() {
      this.loading = true;
      try {
        const { data } = await srApi.apiClients();
        this.clients = data.apiClients || [];
        this.scopes = data.scopes || [];
      } catch (e) {
        // toasted
      } finally {
        this.loading = false;
      }
    },
    scopeLabel(key) {
      const s = this.scopes.find((x) => x.key === key);
      return s ? s.label : key;
    },
    presetKeyOf(scopes) {
      return Object.keys(PRESETS).find((k) => sameSet(PRESETS[k], scopes)) || "custom";
    },
    presetOf(scopes) {
      const key = this.presetKeyOf(scopes);
      return key === "custom" ? null : this.presetOptions.find((o) => o.value === key).text;
    },
    applyPreset(preset) {
      if (PRESETS[preset]) this.form.scopes = PRESETS[preset].slice();
    },
    openForm(client) {
      const scopes = client ? client.scopes.slice() : VIEW_ONLY.slice();
      this.form = { id: client ? client.id : null, name: client ? client.name : "", scopes, preset: this.presetKeyOf(scopes) };
      this.formOpen = true;
    },
    async save() {
      if (!this.formValid || this.saving) return;
      const { id, name, scopes } = this.form;
      this.saving = true;
      try {
        if (id) {
          await srApi.updateApiClient(id, { name, scopes });
          toast.success("API client updated");
        } else {
          const { data } = await srApi.createApiClient({ name, scopes });
          this.showKey(data);
        }
        this.formOpen = false;
        this.load();
      } catch (e) {
        // toasted
      } finally {
        this.saving = false;
      }
    },
    showKey(data) {
      this.newKey = { name: data.apiClient.name, key: data.key };
      this.keyOpen = true;
    },
    async confirm(message, okTitle) {
      return this.$bvModal.msgBoxConfirm(message, { centered: true, size: "sm", okTitle, okVariant: "danger" });
    },
    async rotate(client) {
      if (!(await this.confirm(`Issue a new key for ${client.name}? The current key stops working immediately.`, "New key"))) return;
      try {
        const { data } = await srApi.rotateApiClient(client.id);
        this.showKey(data);
        this.load();
      } catch (e) {
        // toasted
      }
    },
    async toggleActive(client) {
      if (client.active && !(await this.confirm(`Revoke ${client.name}? Its key stops working until you activate it again.`, "Revoke"))) return;
      try {
        await srApi.updateApiClient(client.id, { active: !client.active });
        this.load();
      } catch (e) {
        // toasted
      }
    },
    async remove(client) {
      if (!(await this.confirm(`Delete ${client.name}? This can't be undone.`, "Delete"))) return;
      try {
        await srApi.deleteApiClient(client.id);
        toast.success("API client deleted");
        this.load();
      } catch (e) {
        // toasted
      }
    },
    async copy(text) {
      try {
        await navigator.clipboard.writeText(text);
        toast.success("Copied");
      } catch (e) {
        toast.error("Couldn't copy; select the key and copy it manually.");
      }
    },
  },
};
</script>
