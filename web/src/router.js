import Vue from "vue";
import VueRouter from "vue-router";
import store from "@/store";

Vue.use(VueRouter);

const MainLayout = () => import("@/views/MainLayout.vue");
const LandingPage = () => import("@/views/LandingPage.vue");
// "/" is the public landing page when signed out and the app when signed in.
const Home = {
  name: "Home",
  render(h) {
    return h(store.getters.token ? MainLayout : LandingPage);
  },
};

const router = new VueRouter({
  mode: "history",
  routes: [
    { path: "/login", name: "Login", component: () => import("@/views/LoginView.vue") },
    {
      path: "/",
      component: Home,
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
        // Super admin: every client org. The only page usable before picking an org.
        { path: "orgs", name: "Orgs", component: () => import("@/views/OrgsPage.vue"), meta: { superAdmin: true, noOrg: true } },
      ],
    },
    { path: "*", redirect: "/" },
  ],
});

router.beforeEach((to, from, next) => {
  const authed = !!store.getters.token;
  // Signed out, "/" shows the landing page (see Home); every other app route needs a login.
  if (to.matched.some((r) => r.meta.requiresAuth) && !authed && to.path !== "/") {
    return next({ path: "/login", query: { redirect: to.fullPath } });
  }
  if (to.path === "/login" && authed) return next("/");
  if (to.matched.some((r) => r.meta.admin) && !store.getters.isAdmin) return next("/");
  if (to.matched.some((r) => r.meta.superAdmin) && !store.getters.isSuperAdmin) return next("/");
  // A super admin works inside one org at a time; until one is picked, only the org list.
  if (authed && store.getters.isSuperAdmin && !store.getters.org && to.path !== "/login" && !to.matched.some((r) => r.meta.noOrg)) {
    return next("/orgs");
  }
  next();
});

export default router;
