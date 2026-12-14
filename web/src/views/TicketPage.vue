<template>
  <!-- The full-page SR (/t/:code); the list opens the same view in a dialog. -->
  <div>
    <router-link to="/dashboard/tickets" class="back-link">
      <app-icon name="arrow-left" :size="16"></app-icon>Service requests
    </router-link>
    <ticket-detail :code="code" @open-ticket="openTicket"></ticket-detail>
  </div>
</template>

<script>
import TicketDetail from "@/components/tickets/TicketDetail.vue";
import { navigate, ticketPath } from "@/services/srTickets";

export default {
  name: "TicketPage",
  components: { TicketDetail },
  props: {
    code: { type: String, required: true },
  },
  methods: {
    openTicket(code) {
      navigate(this.$router, ticketPath(code));
    },
  },
};
</script>

<style scoped>
.back-link {
  display: inline-flex;
  align-items: center;
  gap: var(--sr-space-1);
  min-height: 32px;
  margin-bottom: var(--sr-space-3);
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-medium);
  color: var(--sr-text-muted);
}
.back-link:hover {
  color: var(--sr-text);
  text-decoration: none;
}
</style>
