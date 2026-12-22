<template>
  <!-- Roles (A2) and seats (A3, A5). Built-in roles: Admin (everything),
       Team lead, Agent, Light; custom roles pick permissions. -->
  <div>
    <page-header title="Roles and seats" subtitle="What each role can do, enforced by the API. Give agents a role on the Agents page.">
      <b-button variant="primary" @click="edit(null)"><app-icon name="plus" :size="16"></app-icon>New role</b-button>
    </page-header>

    <section class="sr-card sr-card-body seats" aria-labelledby="seats-heading">
      <h2 id="seats-heading" class="sr-overline">Seats</h2>
      <div class="seat-row">
        <div class="seat">
          <div class="seat-num sr-num">{{ seats.usedSeats }}<span class="text-muted"> / {{ seats.seats === null ? "∞" : seats.seats }}</span></div>
          <div class="sr-meta">Full seats: reply, work SRs</div>
          <b-progress v-if="seats.seats" :value="seats.usedSeats" :max="seats.seats" height="6px" class="mt-2" :variant="seats.usedSeats >= seats.seats ? 'danger' : 'primary'"></b-progress>
        </div>
        <div class="seat">
          <div class="seat-num sr-num">{{ seats.usedLightSeats }}<span class="text-muted"> / {{ seats.lightSeats === null ? "∞" : seats.lightSeats }}</span></div>
          <div class="sr-meta">Light seats: view SRs and add notes, can't reply</div>
          <b-progress v-if="seats.lightSeats" :value="seats.usedLightSeats" :max="seats.lightSeats" height="6px" class="mt-2"></b-progress>
        </div>
        <b-form v-if="isSuperAdmin" class="seat-plan" @submit.prevent="savePlan">
          <b-form-group label="Plan: full seats" label-for="plan-seats" class="mb-2"><b-form-input id="plan-seats" v-model="plan.seats" type="number" min="0" placeholder="Unlimited"></b-form-input></b-form-group>
          <b-form-group label="Light seats" label-for="plan-light" class="mb-2"><b-form-input id="plan-light" v-model="plan.lightSeats" type="number" min="0" placeholder="Unlimited"></b-form-input></b-form-group>
          <b-button type="submit" size="sm" variant="outline-primary">Save plan</b-button>
        </b-form>
      </div>
      <p class="sr-meta mb-0 mt-3">Removing an agent frees their seat and hands their open SRs back to their team.</p>
    </section>

    <div class="sr-card">
      <b-table :items="roles" :fields="fields" :busy="loading" responsive small hover class="mb-0">
        <template #cell(name)="{ item }">
          <strong>{{ item.name }}</strong>
          <b-badge v-if="item.system" variant="light" class="ml-1">Built-in</b-badge>
        </template>
        <template #cell(permissions)="{ item }">
          <span v-if="item.permissions.includes('*')">Everything</span>
          <span v-else class="perm-list">{{ item.permissions.map(label).join(", ") || "Nothing" }}</span>
        </template>
        <template #cell(actions)="{ item }">
          <b-button v-if="item.system !== 'admin'" size="sm" variant="link" class="p-0 mr-2" @click="edit(item)">Edit</b-button>
          <b-button v-if="!item.system" size="sm" variant="link" class="p-0 text-danger" @click="remove(item)">Delete</b-button>
        </template>
      </b-table>
    </div>

    <b-modal v-model="formOpen" :title="form.id ? `Edit ${form.name}` : 'New role'" ok-title="Save" :ok-disabled="!form.name.trim()" size="lg" scrollable centered @ok.prevent="save">
      <b-form-group label="Name" label-for="role-name"><b-form-input id="role-name" v-model="form.name" maxlength="60"></b-form-input></b-form-group>
      <fieldset v-for="g in groups" :key="g.key" class="perm-group">
        <legend class="sr-overline">{{ g.label }}</legend>
        <b-form-checkbox v-for="p in g.permissions" :key="p.key" v-model="form.permissions" :value="p.key" class="mb-1">
          {{ p.label }} <code class="perm-key">{{ p.key }}</code>
        </b-form-checkbox>
      </fieldset>
    </b-modal>
  </div>
</template>

<script>
import toast from "@/toast";
import PageHeader from "@/components/ui/PageHeader.vue";
import { confirmDialog } from "@/components/ui/confirm";
import { srApi, asArray } from "@/services/srTickets";

export default {
  name: "RolesPage",
  components: { PageHeader },
  data() {
    return {
      roles: [],
      groups: [],
      seats: { seats: null, lightSeats: null, usedSeats: 0, usedLightSeats: 0 },
      plan: { seats: "", lightSeats: "" },
      loading: false,
      formOpen: false,
      form: { id: null, name: "", permissions: [] },
      fields: [
        { key: "name", label: "Role" },
        { key: "permissions", label: "Can" },
        { key: "agents", label: "Agents", class: "text-nowrap" },
        { key: "actions", label: "", class: "text-right text-nowrap" },
      ],
    };
  },
  computed: {
    isSuperAdmin() {
      return this.$store.getters.isSuperAdmin;
    },
  },
  created() {
    this.load();
  },
  methods: {
    async load() {
      this.loading = true;
      try {
        const [roles, perms, seats] = await Promise.all([srApi.list("roles"), srApi.permissions(), srApi.seats()]);
        this.roles = asArray(roles.data, "roles");
        this.groups = perms.data.groups;
        this.seats = seats.data;
        this.plan = { seats: seats.data.seats === null ? "" : seats.data.seats, lightSeats: seats.data.lightSeats === null ? "" : seats.data.lightSeats };
      } catch (e) {
        // toasted
      } finally {
        this.loading = false;
      }
    },
    label(key) {
      for (const g of this.groups) {
        const p = g.permissions.find((x) => x.key === key);
        if (p) return p.label.replace(/ \(.*\)$/, "");
      }
      return key;
    },
    edit(role) {
      this.form = role ? { id: role.id, name: role.name, permissions: role.permissions.slice() } : { id: null, name: "", permissions: ["ticket:read_all", "ticket:reply", "ticket:note", "ticket:update"] };
      this.formOpen = true;
    },
    async save() {
      const body = { name: this.form.name.trim(), permissions: this.form.permissions };
      try {
        if (this.form.id) await srApi.updateIn("roles", this.form.id, body);
        else await srApi.createIn("roles", body);
        toast.success("Role saved");
        this.formOpen = false;
        this.load();
      } catch (e) {
        // toasted
      }
    },
    async remove(role) {
      if (!(await confirmDialog(this, { title: `Delete ${role.name}?`, message: "Agents can't be left without a role, so give them another one first.", okTitle: "Delete", danger: true }))) return;
      try {
        await srApi.deleteIn("roles", role.id);
        this.load();
      } catch (e) {
        // toasted
      }
    },
    async savePlan() {
      try {
        const { data } = await srApi.setPlan({ seats: this.plan.seats === "" ? null : Number(this.plan.seats), lightSeats: this.plan.lightSeats === "" ? null : Number(this.plan.lightSeats) });
        this.seats = data;
        toast.success("Plan saved");
      } catch (e) {
        // toasted
      }
    },
  },
};
</script>

<style scoped>
.seats {
  margin-bottom: var(--sr-space-5);
}
.seat-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sr-space-6);
}
.seat {
  min-width: 220px;
}
.seat-num {
  font-size: var(--sr-text-xl);
  font-weight: var(--sr-weight-semibold);
}
.seat-plan {
  margin-left: auto;
  min-width: 200px;
}
.perm-list {
  font-size: var(--sr-text-sm);
  color: var(--sr-text-secondary);
}
.perm-group {
  margin-bottom: var(--sr-space-4);
}
.perm-key {
  margin-left: var(--sr-space-1);
  font-size: var(--sr-text-xs);
  color: var(--sr-text-muted);
}
</style>
