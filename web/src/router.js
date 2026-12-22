import Vue from "vue";
import VueRouter from "vue-router";
import store from "@/store";
import { setInApp } from "@/services/theme";
import { loadDesk, can } from "@/services/srTickets";

Vue.use(VueRouter);

const MainLayout = () => import("@/views/MainLayout.vue");

// "/" is the public landing page; the app lives under /dashboard.
const router = new VueRouter({
  mode: "history",
  routes: [
    { path: "/", name: "Landing", component: () => import("@/views/LandingPage.vue") },
    { path: "/login", name: "Login", component: () => import("@/views/LoginView.vue") },
    // The customer's rating link (Q1): no login.
    { path: "/rate/:token", name: "Rate", component: () => import("@/views/RatePage.vue"), props: true },
    {
      path: "/dashboard",
      component: MainLayout,
      meta: { requiresAuth: true },
      children: [
        { path: "", name: "Overview", component: () => import("@/views/OverviewPage.vue") },
        // Period, funnel and custom dates live in the query string.
        { path: "analytics", name: "Analytics", component: () => import("@/views/AnalyticsPage.vue") },
        // One list; the sidebar's "My SRs", "Follow-ups due", funnels etc. are query presets.
        { path: "tickets", name: "Tickets", component: () => import("@/views/TicketsPage.vue") },
        { path: "t/:code", name: "Ticket", component: () => import("@/views/TicketPage.vue"), props: true },
        { path: "agents", name: "Agents", component: () => import("@/views/AgentsPage.vue") },
        { path: "settings", name: "Settings", component: () => import("@/views/SettingsPage.vue"), meta: { admin: true } },
        { path: "api-clients", name: "ApiClients", component: () => import("@/views/ApiClientsPage.vue"), meta: { admin: true } },
        { path: "organization", name: "Organization", component: () => import("@/views/OrgSettingsPage.vue"), meta: { admin: true } },
        // Helpdesk: the agent's day, reports, and settings guarded by permission (meta.perm).
        { path: "my-day", name: "MyDay", component: () => import("@/views/MyDayPage.vue") },
        { path: "reports", name: "Reports", component: () => import("@/views/HelpdeskReportsPage.vue"), meta: { perm: "report:view" } },
        { path: "live", name: "Live", component: () => import("@/views/LivePage.vue"), meta: { perm: "report:view" } },
        { path: "teams", name: "Teams", component: () => import("@/views/desk/TeamsPage.vue"), meta: { perm: "team:manage" } },
        { path: "roles", name: "Roles", component: () => import("@/views/desk/RolesPage.vue"), meta: { perm: "role:manage" } },
        { path: "sla", name: "Sla", component: () => import("@/views/desk/SlaPage.vue"), meta: { perm: "settings:manage" } },
        { path: "macros", name: "Macros", component: () => import("@/views/desk/MacrosPage.vue") },
        { path: "automations", name: "Automations", component: () => import("@/views/desk/AutomationsPage.vue"), meta: { perm: "settings:manage" } },
        { path: "fields", name: "Fields", component: () => import("@/views/desk/CustomFieldsPage.vue"), meta: { perm: "settings:manage" } },
        { path: "integrations", name: "Integrations", component: () => import("@/views/desk/IntegrationsPage.vue"), meta: { perm: "settings:manage" } },
        { path: "helpdesk", name: "Helpdesk", component: () => import("@/views/desk/HelpdeskSettingsPage.vue"), meta: { perm: "settings:manage" } },
        { path: "audit", name: "Audit", component: () => import("@/views/desk/AuditPage.vue"), meta: { perm: "audit:view" } },
        // Super admin: every client org. The only page usable before picking an org.
        { path: "orgs", name: "Orgs", component: () => import("@/views/OrgsPage.vue"), meta: { superAdmin: true, noOrg: true } },
      ],
    },
    // The app's pages before they moved under /dashboard (bookmarks, old links)
    ...["analytics", "tickets", "agents", "settings", "api-clients", "organization", "orgs"].map((page) => ({
      path: `/${page}`,
      redirect: (to) => ({ path: `/dashboard/${page}`, query: to.query }),
    })),
    { path: "/t/:code", redirect: (to) => `/dashboard/t/${to.params.code}` },
    { path: "*", redirect: "/" },
  ],
});

router.beforeEach(async (to, from, next) => {
  const authed = !!store.getters.token;
  // Every app route needs a login; the landing page and sign-in don't.
  if (to.matched.some((r) => r.meta.requiresAuth) && !authed) {
    return next({ path: "/login", query: { redirect: to.fullPath } });
  }
  if (to.path === "/login" && authed) return next("/dashboard");
  if (to.matched.some((r) => r.meta.admin) && !store.getters.isAdmin) return next("/dashboard");
  if (to.matched.some((r) => r.meta.superAdmin) && !store.getters.isSuperAdmin) return next("/dashboard");
  const perm = to.matched.map((r) => r.meta.perm).find(Boolean);
  if (perm && authed && store.getters.org) {
    try {
      await loadDesk();
    } catch (e) {
      return next("/dashboard");
    }
    if (!can(perm)) return next("/dashboard");
  }
  // A super admin works inside one org at a time; until one is picked, only the org list.
  if (authed && store.getters.isSuperAdmin && !store.getters.org && to.matched.some((r) => r.meta.requiresAuth) && !to.matched.some((r) => r.meta.noOrg)) {
    return next("/dashboard/orgs");
  }
  next();
});

// Dark mode is for the app (/dashboard); the landing page and sign-in stay light.
// Set before the page renders, so it does not flash.
router.beforeResolve((to, from, next) => {
  setInApp(!!store.getters.token && to.path.startsWith("/dashboard"));
  next();
});

export default router;
