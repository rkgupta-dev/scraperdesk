<template>
  <!-- scraperAI's shell: on the grey canvas, a rail card (areas, theme,
       account) and a page card holding the sidebar and the page. Below 992px
       the rail goes and the sidebar becomes a drawer. -->
  <div class="shell" :class="{ 'nav-open': navOpen, collapsed }">
    <a href="#main" class="sr-skip-link">Skip to content</a>

    <!-- ---- Rail (desktop, sidebar shown): logo, areas, theme, account ---- -->
    <aside v-show="!collapsed" class="rail" aria-label="App">
      <router-link :to="org ? '/dashboard' : '/dashboard/orgs'" class="rail-logo" :aria-label="org ? `${org.name} home` : 'scraperDesk home'">
        <img v-if="org" :src="brand.icon" alt="" />
        <img v-else :src="logoMark" alt="" />
      </router-link>

      <nav class="rail-areas" aria-label="Areas">
        <button
          v-for="a in areas"
          :key="a.id"
          type="button"
          class="rail-item"
          :class="{ active: a.id === routeAreaId }"
          :aria-current="a.id === routeAreaId ? 'true' : null"
          @click="openArea(a)"
        >
          <span class="rail-icon">
            <app-icon :name="a.icon" :size="20"></app-icon>
            <span v-if="a.id === 'desk' && followUps.overdue" class="rail-dot" aria-hidden="true"></span>
          </span>
          <span class="rail-label">{{ a.label }}</span>
        </button>
      </nav>

      <div class="rail-foot">
        <button
          type="button"
          class="round-btn"
          :aria-label="dark ? 'Switch to light theme' : 'Switch to dark theme'"
          :title="dark ? 'Light theme' : 'Dark theme'"
          @click="toggleTheme"
        >
          <app-icon :name="dark ? 'sun' : 'moon'" :size="18"></app-icon>
        </button>

        <b-dropdown dropright no-caret variant="link" class="account" toggle-class="avatar-btn" menu-class="account-menu">
          <template #button-content>
            <span class="avatar" aria-hidden="true">{{ initials(user ? user.name : "") }}<span v-if="user && user.orgId" class="avatar-presence presence-dot" :class="`is-${presence}`"></span></span>
            <span class="sr-visually-hidden">Account menu</span>
          </template>
          <b-dropdown-text>
            <div class="font-weight-500 text-truncate">{{ user && user.name }}</div>
            <div class="sr-meta text-truncate">{{ user && user.employeeId }} · {{ roleLabel }}</div>
          </b-dropdown-text>
          <b-dropdown-divider></b-dropdown-divider>
          <template v-if="user && user.orgId">
            <b-dropdown-header>Status</b-dropdown-header>
            <b-dropdown-item v-for="p in presences" :key="p.value" :active="presence === p.value" @click="setPresence(p.value)">
              <span class="presence-dot" :class="`is-${p.value}`" aria-hidden="true"></span>{{ p.label }}
            </b-dropdown-item>
            <b-dropdown-divider></b-dropdown-divider>
          </template>
          <b-dropdown-item @click="logout"><app-icon name="log-out" :size="16"></app-icon>Log out</b-dropdown-item>
        </b-dropdown>
      </div>
    </aside>

    <transition name="fade">
      <div v-if="navOpen" class="nav-backdrop" aria-hidden="true" @click="closeNav"></div>
    </transition>

    <!-- ---- Page card: sidebar | page ---- -->
    <div class="frame">
      <aside id="app-nav" ref="nav" class="sidebar" @keydown="trapFocus" @click="onNavClick">
        <div class="side-head">
          <div class="side-title text-truncate">{{ shownArea.label }}</div>
          <icon-button
            icon="panel-left"
            label="Hide sidebar"
            class="d-none d-lg-inline-flex"
            :expanded="true"
            controls="app-nav"
            @click="toggleCollapsed"
          ></icon-button>
          <icon-button icon="x" label="Close menu" class="d-lg-none" @click="closeNav"></icon-button>
        </div>

        <!-- Area switcher where there is no rail (phones, tablets) -->
        <div v-if="areas.length > 1" class="side-switch d-lg-none" role="tablist" aria-label="Areas">
          <button
            v-for="a in areas"
            :key="a.id"
            type="button"
            role="tab"
            class="side-switch-btn"
            :class="{ active: a.id === shownArea.id }"
            :aria-selected="String(a.id === shownArea.id)"
            @click="pickedAreaId = a.id"
          >
            {{ a.label }}
          </button>
        </div>

        <!-- The org this session works in (a super admin can switch) -->
        <b-dropdown
          v-if="isSuperAdmin"
          variant="link"
          no-caret
          block
          class="org-switch"
          toggle-class="org-pill"
          menu-class="org-menu"
          @show="loadOrgs"
        >
          <template #button-content>
            <span class="org-dot" :style="{ background: org ? org.brandColor : 'var(--sr-gray-400)' }" aria-hidden="true"></span>
            <span class="org-name">{{ org ? org.name : "Pick an organization" }}</span>
            <app-icon name="chevrons-up-down" :size="16" class="org-chevron"></app-icon>
            <span class="sr-visually-hidden">, switch organization</span>
          </template>
          <b-dropdown-header>Switch organization</b-dropdown-header>
          <b-dropdown-item v-for="o in orgs" :key="o.id" :active="!!org && o.id === org.id" @click="switchOrg(o.id)">
            <span class="org-dot" :style="{ background: o.brandColor }" aria-hidden="true"></span>
            <span class="text-truncate">{{ o.name }}</span>
            <span v-if="!o.active" class="ml-auto sr-meta">Inactive</span>
          </b-dropdown-item>
          <b-dropdown-divider></b-dropdown-divider>
          <b-dropdown-item to="/dashboard/orgs"><app-icon name="building-2" :size="16"></app-icon>Manage organizations</b-dropdown-item>
        </b-dropdown>
        <!-- Someone in several organizations moves between them here -->
        <b-dropdown
          v-else-if="org && accounts.length > 1"
          variant="link"
          no-caret
          block
          class="org-switch"
          toggle-class="org-pill"
          menu-class="org-menu"
          @show="loadAccounts"
        >
          <template #button-content>
            <img v-if="brand.wideLogo" :src="brand.wideLogo" :alt="org.name" class="org-logo" />
            <span v-else class="org-dot" :style="{ background: org.brandColor }" aria-hidden="true"></span>
            <span v-if="!brand.wideLogo" class="org-name">{{ org.name }}</span>
            <app-icon name="chevrons-up-down" :size="16" class="org-chevron"></app-icon>
            <span class="sr-visually-hidden">, switch organization</span>
          </template>
          <b-dropdown-header>Switch organization</b-dropdown-header>
          <b-dropdown-item v-for="a in accounts" :key="a.agentId" :active="a.current" @click="switchAccount(a)">
            <span class="org-dot" :style="{ background: a.brandColor || 'var(--sr-gray-400)' }" aria-hidden="true"></span>
            <span class="text-truncate">{{ a.orgName }}</span>
          </b-dropdown-item>
        </b-dropdown>
        <div v-else-if="org" class="org-line">
          <img v-if="brand.wideLogo" :src="brand.wideLogo" :alt="org.name" class="org-logo" />
          <template v-else>
            <span class="org-dot" :style="{ background: org.brandColor }" aria-hidden="true"></span>
            <span class="org-name">{{ org.name }}</span>
          </template>
        </div>

        <nav class="side-nav" :aria-label="shownArea.label">
          <div v-for="(sec, si) in shownArea.sections" :key="si" class="side-section">
            <div v-if="sec.heading" class="side-heading">{{ sec.heading }}</div>
            <router-link
              v-for="item in sec.items"
              :key="item.key"
              :to="item.to"
              class="nav-link"
              :class="{ active: item.active, 'is-inactive': item.inactive }"
              :aria-current="item.active ? 'page' : null"
            >
              <app-icon :name="item.icon" :size="18" class="nav-icon"></app-icon>
              <span class="nav-label">{{ item.label }}</span>
              <span v-if="item.count" class="nav-count" :class="{ 'is-danger': item.danger }">
                {{ item.count }}<span v-if="item.countHint" class="sr-visually-hidden"> {{ item.countHint }}</span>
              </span>
            </router-link>
          </div>
        </nav>
      </aside>

      <!-- Sidebar hidden (desktop): the area's pages as an icon column -->
      <nav v-if="collapsed" class="mini d-none d-lg-flex" :aria-label="shownArea.label">
        <icon-button
          icon="panel-left"
          label="Show sidebar"
          class="mini-btn"
          :expanded="false"
          controls="app-nav"
          @click="toggleCollapsed"
        ></icon-button>
        <icon-button v-if="org" icon="search" label="Search (/)" class="mini-btn mini-search" @click="searchOpen = true"></icon-button>
        <div v-for="(sec, si) in shownArea.sections" :key="si" class="mini-section">
          <router-link
            v-for="item in sec.items"
            :key="item.key"
            v-b-tooltip.hover.right.viewport="item.count ? `${item.label} · ${item.count}` : item.label"
            :to="item.to"
            class="mini-link"
            :class="{ active: item.active }"
            :aria-label="item.label"
            :aria-current="item.active ? 'page' : null"
          >
            <app-icon :name="item.icon" :size="18"></app-icon>
            <span v-if="item.count" class="mini-dot" :class="{ 'is-danger': item.danger }" aria-hidden="true"></span>
          </router-link>
        </div>

        <!-- The rail is hidden too: theme and account move here -->
        <div class="mini-foot">
          <button
            type="button"
            class="mini-link"
            :aria-label="dark ? 'Switch to light theme' : 'Switch to dark theme'"
            v-b-tooltip.hover.right.viewport="dark ? 'Light theme' : 'Dark theme'"
            @click="toggleTheme"
          >
            <app-icon :name="dark ? 'sun' : 'moon'" :size="18"></app-icon>
          </button>
          <b-dropdown
            dropright
            no-caret
            variant="link"
            class="account"
            toggle-class="avatar-btn"
            menu-class="account-menu"
            boundary="viewport"
            :popper-opts="{ positionFixed: true }"
          >
            <template #button-content>
              <span class="avatar" aria-hidden="true">{{ initials(user ? user.name : "") }}<span v-if="user && user.orgId" class="avatar-presence presence-dot" :class="`is-${presence}`"></span></span>
              <span class="sr-visually-hidden">Account menu</span>
            </template>
            <b-dropdown-text>
              <div class="font-weight-500 text-truncate">{{ user && user.name }}</div>
              <div class="sr-meta text-truncate">{{ user && user.employeeId }} · {{ roleLabel }}</div>
            </b-dropdown-text>
            <b-dropdown-divider></b-dropdown-divider>
            <template v-if="user && user.orgId">
              <b-dropdown-header>Status</b-dropdown-header>
              <b-dropdown-item v-for="p in presences" :key="p.value" :active="presence === p.value" @click="setPresence(p.value)">
                <span class="presence-dot" :class="`is-${p.value}`" aria-hidden="true"></span>{{ p.label }}
              </b-dropdown-item>
              <b-dropdown-divider></b-dropdown-divider>
            </template>
            <b-dropdown-item @click="logout"><app-icon name="log-out" :size="16"></app-icon>Log out</b-dropdown-item>
          </b-dropdown>
        </div>
      </nav>

      <main id="main" ref="scroller" tabindex="-1" class="page" :class="{ scrolled }" @scroll.passive="onScroll">
        <!-- ---- Top bar: where you are, search, New SR ---- -->
        <header class="topbar">
          <icon-button
            ref="menuBtn"
            icon="menu"
            label="Open menu"
            class="d-lg-none"
            controls="app-nav"
            :expanded="navOpen"
            @click="openNav"
          ></icon-button>
          <div class="crumbs">
            <span class="crumbs-area d-none d-sm-inline">{{ routeArea.label }}</span>
            <span class="crumbs-sep d-none d-sm-inline" aria-hidden="true">/</span>
            <span class="crumbs-current">{{ pageTitle }}</span>
          </div>

          <button v-if="org" type="button" class="topbar-search" aria-haspopup="dialog" @click="searchOpen = true">
            <app-icon name="search" :size="16" class="search-icon"></app-icon>
            <span class="search-text">Search SRs and pages…</span>
            <kbd class="sr-kbd search-kbd" aria-hidden="true">/</kbd>
          </button>

          <div class="topbar-actions">
            <icon-button v-if="org" icon="search" label="Search" variant="soft" class="d-md-none" @click="searchOpen = true"></icon-button>
            <notifications-menu v-if="org && user && user.orgId"></notifications-menu>
            <b-button v-if="org" variant="primary" class="new-sr" aria-label="New SR" @click="createOpen = true">
              <app-icon name="plus" :size="18"></app-icon><span class="d-none d-lg-inline">New SR</span>
            </b-button>

            <!-- No rail below 992px: theme and account live here -->
            <button
              type="button"
              class="round-btn d-lg-none"
              :aria-label="dark ? 'Switch to light theme' : 'Switch to dark theme'"
              @click="toggleTheme"
            >
              <app-icon :name="dark ? 'sun' : 'moon'" :size="18"></app-icon>
            </button>
            <b-dropdown right no-caret variant="link" class="account d-lg-none" toggle-class="avatar-btn" menu-class="account-menu">
              <template #button-content>
                <span class="avatar" aria-hidden="true">{{ initials(user ? user.name : "") }}<span v-if="user && user.orgId" class="avatar-presence presence-dot" :class="`is-${presence}`"></span></span>
                <span class="sr-visually-hidden">Account menu</span>
              </template>
              <b-dropdown-text>
                <div class="font-weight-500 text-truncate">{{ user && user.name }}</div>
                <div class="sr-meta text-truncate">{{ user && user.employeeId }} · {{ roleLabel }}</div>
              </b-dropdown-text>
              <b-dropdown-divider></b-dropdown-divider>
              <template v-if="user && user.orgId">
                <b-dropdown-header>Status</b-dropdown-header>
                <b-dropdown-item v-for="p in presences" :key="p.value" :active="presence === p.value" @click="setPresence(p.value)">
                  <span class="presence-dot" :class="`is-${p.value}`" aria-hidden="true"></span>{{ p.label }}
                </b-dropdown-item>
                <b-dropdown-divider></b-dropdown-divider>
              </template>
              <b-dropdown-item @click="logout"><app-icon name="log-out" :size="16"></app-icon>Log out</b-dropdown-item>
            </b-dropdown>
          </div>
        </header>

        <div class="content">
          <div class="content-inner">
            <router-view :key="$route.path" />
          </div>
        </div>
      </main>
    </div>

    <global-search v-if="org" :visible.sync="searchOpen" :pages="searchPages" :prefix="org.codePrefix"></global-search>
    <create-ticket-modal v-if="org" :visible.sync="createOpen" :preset-pipeline-id="currentPipelineId"></create-ticket-modal>
  </div>
</template>

<script>
import { brandState } from "@/services/branding";
import CreateTicketModal from "@/components/CreateTicketModal.vue";
import GlobalSearch from "@/components/GlobalSearch.vue";
import IconButton from "@/components/ui/IconButton.vue";
import NotificationsMenu from "@/components/desk/NotificationsMenu.vue";
import { connectLive, disconnectLive } from "@/services/live";
import { isDark, setThemePref } from "@/services/theme";
import {
  srApi,
  asArray,
  srState,
  loadPipelines,
  findPipeline,
  followUpState,
  loadFollowUpCounts,
  onTicketsChanged,
  deskState,
  loadDesk,
  can,
} from "@/services/srTickets";

const ROLE_LABELS = {
  SUPER_ADMIN: "Super admin",
  ADMIN: "Admin",
  AGENT: "Agent",
};

const REFRESH_MS = 60 * 1000;

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

const TEAM_PATHS = [
  "/dashboard/agents",
  "/dashboard/settings",
  "/dashboard/api-clients",
  "/dashboard/organization",
  "/dashboard/teams",
  "/dashboard/roles",
  "/dashboard/sla",
  "/dashboard/macros",
  "/dashboard/automations",
  "/dashboard/fields",
  "/dashboard/integrations",
  "/dashboard/helpdesk",
  "/dashboard/audit",
];

// Per-viewer sidebar preference: whether it's hidden (the rail stays).
const NAV_PREFS_KEY = "srNavPrefs";
function readNavPrefs() {
  try {
    return JSON.parse(localStorage.getItem(NAV_PREFS_KEY)) || {};
  } catch (e) {
    return {};
  }
}
function writeNavPrefs(prefs) {
  try {
    localStorage.setItem(NAV_PREFS_KEY, JSON.stringify(prefs));
  } catch (e) {
    // ignore
  }
}

export default {
  name: "MainLayout",
  components: { CreateTicketModal, GlobalSearch, IconButton, NotificationsMenu },
  data() {
    const prefs = readNavPrefs();
    return {
      logoMark: `${process.env.BASE_URL}logo-mark.png`,
      createOpen: false,
      navOpen: false,
      searchOpen: false,
      followUps: followUpState,
      brand: brandState,
      orgs: [],
      // This person's organizations (one agent account in each)
      accounts: [],
      collapsed: prefs.collapsed === true,
      // Drawer only: the area picked in its switcher (else the page's)
      pickedAreaId: null,
      // Page scrolled away from the top (line under the top bar)
      scrolled: false,
      desk: deskState,
      views: [],
      presences: [
        { value: "online", label: "Online" },
        { value: "away", label: "Away" },
        { value: "offline", label: "Offline" },
      ],
    };
  },
  computed: {
    user() {
      return this.$store.getters.getLoggedInUser;
    },
    isAdmin() {
      return this.$store.getters.isAdmin;
    },
    isSuperAdmin() {
      return this.$store.getters.isSuperAdmin;
    },
    org() {
      return this.$store.getters.org;
    },
    dark() {
      return isDark();
    },
    roleLabel() {
      return this.user ? ROLE_LABELS[this.user.role] || this.user.role : "";
    },
    pipelines() {
      return srState.pipelines;
    },
    presence() {
      return this.desk.presence || "offline";
    },
    dueCount() {
      return this.followUps.overdue + this.followUps.dueToday;
    },
    currentPipelineId() {
      const p = this.$route.query.pipeline && findPipeline(this.$route.query.pipeline);
      return p ? p.id : null;
    },

    // The rail's areas, each a list of sections for the sidebar
    areas() {
      const path = this.$route.path;
      const areas = [];
      if (this.org) {
        const funnels = this.pipelines.map((p) => ({
          key: `p-${p.id}`,
          label: p.name,
          icon: "funnel",
          to: { path: "/dashboard/tickets", query: { pipeline: p.slug } },
          active: this.isList({ pipeline: p.slug }),
          inactive: p.active === false,
          count: p.openTickets || 0,
          countHint: "open",
        }));
        areas.push({
          id: "desk",
          label: "Desk",
          icon: "inbox",
          sections: [
            {
              items: [
                { key: "overview", label: "Overview", icon: "house", to: "/dashboard", active: path === "/dashboard" },
                ...(this.user && this.user.orgId ? [{ key: "day", label: "My day", icon: "calendar-days", to: "/dashboard/my-day", active: path === "/dashboard/my-day" }] : []),
                { key: "analytics", label: "Analytics", icon: "trending-up", to: "/dashboard/analytics", active: path === "/dashboard/analytics" },
                ...(this.desk.loaded && can("report:view")
                  ? [
                      { key: "reports", label: "Helpdesk reports", icon: "chart-column", to: "/dashboard/reports", active: path === "/dashboard/reports" },
                      { key: "live", label: "Live", icon: "activity", to: "/dashboard/live", active: path === "/dashboard/live" },
                    ]
                  : []),
              ],
            },
            {
              heading: "Service requests",
              items: [
                {
                  key: "mine",
                  label: "My SRs",
                  icon: "user",
                  to: { path: "/dashboard/tickets", query: { assignee: "me" } },
                  active: this.isList({ assignee: "me" }),
                },
                {
                  key: "due",
                  label: "Follow-ups due",
                  icon: "alarm-clock",
                  to: { path: "/dashboard/tickets", query: { assignee: "me", followUp: "today", sort: "followUp" } },
                  active: this.isList({ assignee: "me", followUp: "today" }),
                  count: this.dueCount,
                  danger: !!this.followUps.overdue,
                  countHint: this.followUps.overdue ? `due, ${this.followUps.overdue} overdue` : "due",
                },
                {
                  key: "unassigned",
                  label: "Unassigned",
                  icon: "user-x",
                  to: { path: "/dashboard/tickets", query: { assignee: "unassigned" } },
                  active: this.isList({ assignee: "unassigned" }),
                },
                { key: "all", label: "All SRs", icon: "ticket", to: { path: "/dashboard/tickets" }, active: this.isList({}) },
              ],
            },
            {
              heading: "Views",
              items: [
                { key: "v-open", label: "All open", icon: "inbox", to: { path: "/dashboard/tickets", query: { status: "active" } }, active: this.isList({ status: "active" }) },
                {
                  key: "v-sla",
                  label: "SLA at risk",
                  icon: "timer",
                  to: { path: "/dashboard/tickets", query: { status: "active", sla: "at_risk", sort: "sla" } },
                  active: this.isList({ status: "active", sla: "at_risk" }),
                },
                { key: "v-pending", label: "Pending", icon: "pause", to: { path: "/dashboard/tickets", query: { status: "pending" } }, active: this.isList({ status: "pending" }) },
                { key: "v-solved", label: "Solved today", icon: "circle-check", to: { path: "/dashboard/tickets", query: { solvedToday: "1", status: "done" } }, active: this.isList({ solvedToday: "1", status: "done" }) },
                ...this.views.map((v) => ({
                  key: `view-${v.id}`,
                  label: v.name,
                  icon: v.shared ? "users" : "list-filter",
                  to: { path: "/dashboard/tickets", query: { ...v.filters, ...(v.sort ? { sort: v.sort } : {}), viewName: v.name } },
                  active: this.$route.query.viewName === v.name && this.isList(v.filters),
                })),
              ],
            },
            ...(funnels.length ? [{ heading: "Funnels", items: funnels }] : []),
          ],
        });
        areas.push(
          this.isAdmin
            ? {
                id: "team",
                label: "Settings",
                icon: "settings",
                sections: [
                  {
                    items: [
                      { key: "agents", label: "Agents", icon: "users", to: "/dashboard/agents", active: path === "/dashboard/agents" },
                      {
                        key: "settings",
                        label: "Funnels & dispositions",
                        icon: "sliders-horizontal",
                        to: "/dashboard/settings",
                        active: path === "/dashboard/settings",
                      },
                      { key: "api", label: "API clients", icon: "key-round", to: "/dashboard/api-clients", active: path === "/dashboard/api-clients" },
                      {
                        key: "org",
                        label: "Organization",
                        icon: "building-2",
                        to: "/dashboard/organization",
                        active: path === "/dashboard/organization",
                      },
                    ],
                  },
                  { heading: "Helpdesk", items: this.helpdeskItems(path) },
                ],
              }
            : {
                id: "team",
                label: "Team",
                icon: "users",
                sections: [
                  { items: [{ key: "agents", label: "Agents", icon: "users", to: "/dashboard/agents", active: path === "/dashboard/agents" }] },
                  { heading: "Helpdesk", items: this.helpdeskItems(path) },
                ],
              },
        );
      }
      if (this.isSuperAdmin) {
        areas.push({
          id: "orgs",
          label: "Orgs",
          icon: "building-2",
          sections: [{ items: [{ key: "orgs", label: "Organizations", icon: "building-2", to: "/dashboard/orgs", active: path === "/dashboard/orgs" }] }],
        });
      }
      return areas;
    },
    // The area the current page belongs to
    routeAreaId() {
      const path = this.$route.path;
      if (path === "/dashboard/orgs") return "orgs";
      if (TEAM_PATHS.includes(path)) return "team";
      return this.org ? "desk" : "orgs";
    },
    routeArea() {
      return this.areas.find((a) => a.id === this.routeAreaId) || this.areas[0] || { id: "", label: "scraperDesk", sections: [] };
    },
    // The area the sidebar shows: the page's, or the one picked in the drawer
    shownArea() {
      return (this.pickedAreaId && this.areas.find((a) => a.id === this.pickedAreaId)) || this.routeArea;
    },
    // Every page in every area, for the search palette
    searchPages() {
      return this.areas.flatMap((a) =>
        a.sections.flatMap((sec) => sec.items.map((i) => ({ key: i.key, label: i.label, icon: i.icon, to: i.to, area: a.label }))),
      );
    },
    pageTitle() {
      for (const sec of this.routeArea.sections) {
        const item = sec.items.find((i) => i.active);
        if (item) return item.label;
      }
      if (this.$route.name === "Ticket") return this.$route.params.code || "Service request";
      if (this.$route.name === "Tickets") return "Service requests";
      return this.routeArea.label;
    },
  },
  watch: {
    $route(to, from) {
      this.navOpen = false;
      this.searchOpen = false;
      this.pickedAreaId = null;
      // Pages scroll inside the card: start a new page at its top
      if (to.path !== from.path && this.$refs.scroller) {
        this.$refs.scroller.scrollTop = 0;
        this.scrolled = false;
      }
    },
    navOpen(open) {
      document.body.style.overflow = open ? "hidden" : "";
    },
  },
  created() {
    this.refresh();
    this.loadAccounts();
    if (this.org) {
      loadDesk().catch(() => {});
      this.loadViews();
      connectLive(this.$store.getters.token);
    }
    window.addEventListener("sr-views-changed", this.loadViews);
    this.stopListening = onTicketsChanged(() => this.refresh());
    this.timer = setInterval(() => this.refresh(), REFRESH_MS);
  },
  mounted() {
    document.addEventListener("keydown", this.onGlobalKeydown);
  },
  beforeDestroy() {
    this.stopListening();
    clearInterval(this.timer);
    disconnectLive();
    window.removeEventListener("sr-views-changed", this.loadViews);
    document.removeEventListener("keydown", this.onGlobalKeydown);
    document.body.style.overflow = "";
  },
  methods: {
    refresh() {
      if (!this.org) return; // super admin with no org picked
      loadPipelines({ force: true }).catch(() => {});
      loadFollowUpCounts().catch(() => {});
    },
    // Highlight a sidebar preset only when the list's filters are exactly it
    // (search text, sort, status and page don't count).
    // The helpdesk settings pages this role may open (macros are everyone's).
    helpdeskItems(path) {
      const item = (key, label, icon, to, perm) => (!perm || can(perm) ? [{ key, label, icon, to, active: path === to }] : []);
      return [
        ...item("teams", "Teams", "users", "/dashboard/teams", "team:manage"),
        ...item("roles", "Roles and seats", "shield-check", "/dashboard/roles", "role:manage"),
        ...item("sla", "SLAs and hours", "timer", "/dashboard/sla", "settings:manage"),
        ...item("macros", "Macros", "zap", "/dashboard/macros"),
        ...item("automations", "Automations", "workflow", "/dashboard/automations", "settings:manage"),
        ...item("fields", "Custom fields", "list-checks", "/dashboard/fields", "settings:manage"),
        ...item("integrations", "Integrations", "plug", "/dashboard/integrations", "settings:manage"),
        ...item("helpdesk", "Helpdesk settings", "sliders-horizontal", "/dashboard/helpdesk", "settings:manage"),
        ...item("audit", "Audit log", "history", "/dashboard/audit", "audit:view"),
      ];
    },
    async loadViews() {
      try {
        const { data } = await srApi.list("views", { suppressErrorToast: true });
        this.views = asArray(data, "views");
      } catch (e) {
        this.views = [];
      }
    },
    async setPresence(presence) {
      try {
        await srApi.setPresence(presence);
        this.desk.presence = presence;
      } catch (e) {
        // toasted
      }
    },
    isList(preset) {
      if (this.$route.path !== "/dashboard/tickets") return false;
      const keys = Object.keys(this.$route.query).filter((k) => !["q", "sort", "outcome", "page", "sr", "viewName"].includes(k));
      const wanted = Object.keys(preset);
      return keys.length === wanted.length && wanted.every((k) => String(this.$route.query[k]) === String(preset[k]));
    },
    // Rail click: open the area's first page
    openArea(area) {
      const first = area.sections[0] && area.sections[0].items[0];
      if (first) this.$router.push(first.to).catch(() => {});
    },
    async loadAccounts() {
      if (this.isSuperAdmin) return; // has its own switcher
      try {
        const { data } = await srApi.accounts();
        this.accounts = asArray(data, "accounts");
      } catch (e) {
        // no switcher, then
      }
    },
    async switchAccount(account) {
      if (account.current) return;
      try {
        await this.$store.dispatch("switchAccount", account.agentId);
        window.location.assign("/dashboard");
      } catch (e) {
        // toasted
      }
    },
    async loadOrgs() {
      try {
        const { data } = await srApi.orgs();
        this.orgs = asArray(data, "orgs").sort((a, b) => a.name.localeCompare(b.name));
      } catch (e) {
        // toasted
      }
    },
    // Reload so nothing cached from the previous org (funnels, counts) survives.
    switchOrg(orgId) {
      this.$store.dispatch("switchOrg", orgId);
      window.location.assign("/dashboard");
    },
    logout() {
      this.$store.dispatch("AUTH_LOGOUT");
      this.$router.replace("/login");
    },
    toggleTheme() {
      setThemePref(this.dark ? "light" : "dark");
    },

    // ---- UI only -------------------------------------------------------
    initials(name) {
      const parts = String(name || "")
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      return ((parts[0] || "")[0] || "").concat((parts[1] || "")[0] || "").toUpperCase() || "?";
    },
    onScroll(e) {
      this.scrolled = e.target.scrollTop > 4;
    },
    toggleCollapsed() {
      this.collapsed = !this.collapsed;
      writeNavPrefs({ collapsed: this.collapsed });
    },
    openNav() {
      this.navOpen = true;
      this.$nextTick(() => {
        const first = this.$refs.nav && this.$refs.nav.querySelector(FOCUSABLE);
        if (first) first.focus();
      });
    },
    closeNav() {
      if (!this.navOpen) return;
      this.navOpen = false;
      this.$nextTick(() => this.$refs.menuBtn && this.$refs.menuBtn.$el.focus());
    },
    // Following a link inside the drawer closes it, even to the current page.
    onNavClick(event) {
      if (this.navOpen && event.target.closest("a")) this.navOpen = false;
    },
    // Keep Tab inside the drawer while it's open.
    trapFocus(event) {
      if (!this.navOpen || event.key !== "Tab") return;
      const items = Array.from(this.$refs.nav.querySelectorAll(FOCUSABLE)).filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        last.focus();
        event.preventDefault();
      } else if (!event.shiftKey && document.activeElement === last) {
        first.focus();
        event.preventDefault();
      }
    },
    // "/" or Ctrl/⌘ K opens search; Esc closes the drawer.
    onGlobalKeydown(event) {
      if (event.key === "Escape" && this.navOpen) {
        this.closeNav();
        return;
      }
      if (!this.org || this.searchOpen) return;
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        this.searchOpen = true;
        return;
      }
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const t = event.target;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (document.querySelector(".modal.show")) return;
      event.preventDefault();
      this.searchOpen = true;
    },
  },
};
</script>

<style scoped>
.presence-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: var(--sr-space-2);
  border-radius: 50%;
  background: var(--sr-gray-400);
}
.presence-dot.is-online {
  background: var(--sr-success);
}
.presence-dot.is-away {
  background: var(--sr-warning);
}
.avatar {
  position: relative;
}
.avatar-presence {
  position: absolute;
  right: -1px;
  bottom: -1px;
  margin: 0;
  box-shadow: 0 0 0 2px var(--sr-surface);
}
/* ---- Shell: two cards on the grey canvas (desktop). They fill the window
   and never move; only the page inside the page card scrolls. ---- */
.shell {
  display: flex;
  align-items: stretch;
  gap: 2px;
  height: 100vh;
  padding: var(--sr-frame-gap);
  overflow: hidden;
  background: var(--sr-bg);
}

/* ---- Rail ---- */
.rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  flex-shrink: 0;
  width: var(--sr-rail-w);
  padding: 14px 4px 12px;
  /* Visible, so the account menu (opening to the right) isn't cut off */
  position: relative;
  z-index: 1030;
  overflow: visible;
  background: var(--sr-surface);
  border: 1px solid var(--sr-border);
  border-radius: var(--sr-radius-lg);
}
.rail-logo {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  margin-bottom: 22px;
  overflow: hidden;
  background: var(--sr-surface);
  border: 1px solid var(--sr-border);
  border-radius: var(--sr-radius);
}
.rail-logo img {
  width: 30px;
  height: 30px;
  border-radius: calc(var(--sr-logo-corner, 0) * 30px);
  object-fit: contain;
}
.rail-areas {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: 100%;
}
.rail-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  width: 100%;
  padding: 0;
  color: var(--sr-text-secondary);
  background: none;
  border: 0;
}
.rail-icon {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 40px;
  border-radius: var(--sr-radius);
  transition: background-color var(--sr-duration) var(--sr-ease), color var(--sr-duration) var(--sr-ease);
}
.rail-dot {
  position: absolute;
  top: 7px;
  right: 9px;
  width: 7px;
  height: 7px;
  background: var(--sr-danger);
  border-radius: 50%;
  box-shadow: 0 0 0 2px var(--sr-surface);
}
.rail-label {
  max-width: 100%;
  overflow: hidden;
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-medium);
  line-height: 16px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rail-item:hover {
  color: var(--sr-text);
}
.rail-item:hover .rail-icon {
  background: var(--sr-hover);
}
.rail-item.active {
  color: var(--sr-primary);
}
.rail-item.active .rail-icon {
  background: var(--sr-primary-soft);
}
.rail-item:focus-visible {
  outline: none;
}
.rail-item:focus-visible .rail-icon,
.rail-logo:focus-visible {
  outline: 2px solid var(--sr-primary);
  outline-offset: 2px;
}
.rail-foot {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  margin-top: auto;
  padding-top: 12px;
}

/* Round soft buttons (theme) and the avatar */
.round-btn {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  color: var(--sr-text-secondary);
  background: var(--sr-surface-2);
  border: 0;
  border-radius: 50%;
  transition: background-color var(--sr-duration) var(--sr-ease), color var(--sr-duration) var(--sr-ease);
}
.round-btn:hover {
  color: var(--sr-text);
  background: var(--sr-gray-200);
}
.account ::v-deep .avatar-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  min-height: 40px;
  padding: 0;
  border-radius: 50%;
}
.avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-semibold);
  color: var(--sr-primary);
  background: var(--sr-primary-soft);
  border-radius: 50%;
}
.account ::v-deep .account-menu {
  min-width: 240px;
}
/* From the rail: open clear of its edge */
.rail-foot .account ::v-deep .account-menu,
.mini-foot .account ::v-deep .account-menu {
  margin-left: 14px !important;
}

/* ---- Page card: sidebar | page ---- */
.frame {
  display: flex;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  background: var(--sr-surface);
  border: 1px solid var(--sr-border);
  border-radius: var(--sr-radius-lg);
}

.sidebar {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: var(--sr-sidebar-w);
  padding: 0 20px 14px;
  overflow: hidden;
  background: var(--sr-surface);
  border-right: 1px solid var(--sr-border);
  transition: width 220ms var(--sr-ease), padding 220ms var(--sr-ease), opacity 160ms var(--sr-ease);
}
.collapsed .sidebar {
  width: 0;
  padding: 0;
  border-right-width: 0;
  opacity: 0;
}
.side-head {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
  padding: 20px 0 12px 14px;
}
/* Area name: a display line (Montserrat 400, navy) */
.side-title {
  flex: 1;
  min-width: 0;
  font-family: var(--sr-font-display);
  font-size: 26px;
  font-weight: 400;
  line-height: 34px;
  letter-spacing: -0.01em;
  color: var(--sr-heading);
}
.side-switch {
  display: flex;
  gap: 2px;
  margin: 0 2px 10px;
  padding: 3px;
  background: var(--sr-surface-2);
  border-radius: var(--sr-radius-pill);
}
.side-switch-btn {
  flex: 1;
  min-height: 36px;
  font-size: var(--sr-text-base);
  font-weight: var(--sr-weight-medium);
  color: var(--sr-text-muted);
  background: none;
  border: 0;
  border-radius: var(--sr-radius-pill);
}
.side-switch-btn.active {
  color: var(--sr-text);
  background: var(--sr-surface);
  box-shadow: var(--sr-shadow-sm);
}

/* Org: a pill (switcher for a super admin) or a plain line */
.org-switch {
  margin: 0 0 8px;
}
.org-switch ::v-deep .org-pill {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
  width: 100%;
  min-height: 40px;
  padding: 0 12px 0 14px;
  color: var(--sr-text);
  text-align: left;
  text-decoration: none;
  background: var(--sr-surface-2);
  border: 1px solid transparent;
  border-radius: var(--sr-radius-pill);
}
.org-switch ::v-deep .org-pill:hover {
  border-color: var(--sr-border-strong);
}
.org-switch ::v-deep .org-menu {
  min-width: 248px;
  max-height: 60vh;
  overflow-y: auto;
}
.org-line {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
  min-height: 28px;
  margin: 0 0 8px;
  padding: 0 14px;
  font-size: var(--sr-text-sm);
  color: var(--sr-text-muted);
}
.org-dot {
  flex-shrink: 0;
  width: 10px;
  height: 10px;
  border-radius: 3px;
}
.org-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--sr-text-base);
  font-weight: var(--sr-weight-medium);
}
.org-logo {
  width: auto;
  max-width: 180px;
  height: 28px;
  object-fit: contain;
  object-position: left center;
  border-radius: calc(var(--sr-logo-corner, 0) * 28px);
}
.org-pill .org-logo {
  height: 24px;
}
/* Logos are made for white paper: keep one behind them in dark mode */
:root[data-theme="dark"] .org-logo {
  padding: 3px 6px;
  background: #ffffff;
}
.org-line .org-name {
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-regular);
}
.org-chevron {
  flex-shrink: 0;
  color: var(--sr-text-muted);
}

.side-nav {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: none;
}
.side-nav::-webkit-scrollbar {
  display: none;
}
.side-section + .side-section {
  margin-top: 14px;
}
.side-heading {
  padding: 8px 14px 6px;
  font-size: 15px;
  color: var(--sr-text-muted);
}
/* Sidebar rows: 40px pills, the current page tinted */
.nav-link {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 40px;
  margin-bottom: 2px;
  padding: 0 14px;
  font-size: 15px;
  color: var(--sr-text);
  text-decoration: none;
  border-radius: var(--sr-radius-pill);
  transition: background-color var(--sr-duration) var(--sr-ease), color var(--sr-duration) var(--sr-ease);
}
.nav-link:hover {
  color: var(--sr-text);
  background: var(--sr-hover);
  text-decoration: none;
}
.nav-link.active,
.nav-link.active:hover {
  color: var(--sr-primary);
  font-weight: var(--sr-weight-medium);
  background: var(--sr-primary-soft);
}
.nav-link.is-inactive {
  color: var(--sr-text-disabled);
}
.nav-link:focus-visible {
  outline: 2px solid var(--sr-primary);
  outline-offset: -2px;
}
.nav-icon {
  flex-shrink: 0;
}
.nav-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nav-count {
  flex-shrink: 0;
  min-width: 22px;
  height: 20px;
  padding: 0 7px;
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-medium);
  line-height: 20px;
  text-align: center;
  color: var(--sr-text-secondary);
  background: var(--sr-surface-2);
  border-radius: var(--sr-radius-pill);
  font-variant-numeric: tabular-nums;
}
.nav-link.active .nav-count {
  color: var(--sr-primary);
  background: var(--sr-surface);
}
.nav-count.is-danger {
  color: var(--sr-danger);
  background: var(--sr-danger-bg);
}

/* ---- Icon column (sidebar hidden) ---- */
.mini {
  flex-direction: column;
  align-items: center;
  flex-shrink: 0;
  width: 84px;
  padding: 16px 0 12px;
  overflow-y: auto;
  scrollbar-width: none;
  border-right: 1px solid var(--sr-border);
}
.mini::-webkit-scrollbar {
  display: none;
}
.mini-btn {
  flex-shrink: 0;
  width: 44px !important;
  min-height: 44px !important;
  color: var(--sr-text);
  border-radius: var(--sr-radius-pill);
}
.mini-search {
  margin-top: 6px;
}
.mini-section:first-of-type {
  margin-top: 14px;
}
.mini-foot {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  width: 100%;
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--sr-border);
}
.mini-foot .mini-link {
  padding: 0;
  background: none;
  border: 0;
}
.mini-foot .mini-link:hover {
  background: var(--sr-hover);
}
.mini-section {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  width: 100%;
}
/* Sections split by a short line */
.mini-section + .mini-section {
  width: 44px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--sr-border);
}
.mini-link {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  color: var(--sr-text-secondary);
  border-radius: var(--sr-radius-pill);
  transition: background-color var(--sr-duration) var(--sr-ease), color var(--sr-duration) var(--sr-ease);
}
.mini-link:hover {
  color: var(--sr-text);
  background: var(--sr-hover);
}
.mini-link.active,
.mini-link.active:hover {
  color: var(--sr-primary);
  background: var(--sr-primary-soft);
}
.mini-link:focus-visible {
  outline: 2px solid var(--sr-primary);
  outline-offset: -2px;
}
.mini-dot {
  position: absolute;
  top: 9px;
  right: 9px;
  width: 7px;
  height: 7px;
  background: var(--sr-primary);
  border-radius: 50%;
  box-shadow: 0 0 0 2px var(--sr-surface);
}
.mini-dot.is-danger {
  background: var(--sr-danger);
}

/* ---- Page (scrolls inside the card) ---- */
.page {
  --page-gutter: max(32px, calc((100% - 1136px) / 2));
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  height: 100%;
  overflow-y: auto;
  overscroll-behavior-y: contain;
}
.page:focus {
  outline: none;
}
.topbar {
  position: sticky;
  top: 0;
  z-index: 1020;
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--sr-space-2);
  height: var(--sr-topbar-h);
  padding: 0 var(--page-gutter);
  background: var(--sr-surface);
  border-bottom: 1px solid transparent;
  transition: border-color var(--sr-duration) var(--sr-ease);
}
.page.scrolled .topbar {
  border-bottom-color: var(--sr-border);
}
.crumbs {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  overflow: hidden;
  font-size: 15px;
  white-space: nowrap;
}
.crumbs-area {
  color: var(--sr-text-muted);
}
.crumbs-sep {
  color: var(--sr-border-strong);
}
.crumbs-current {
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: var(--sr-weight-medium);
  color: var(--sr-text);
}

.topbar-search {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 0 1 420px;
  min-width: 0;
  height: 40px;
  margin-left: auto;
  padding: 0 12px 0 15px;
  text-align: left;
  color: var(--sr-text-disabled);
  background: var(--sr-surface-2);
  border: 1px solid transparent;
  border-radius: var(--sr-radius-pill);
  transition: border-color var(--sr-duration) var(--sr-ease);
}
.topbar-search:hover {
  border-color: var(--sr-border-strong);
}
.search-icon {
  flex-shrink: 0;
  color: var(--sr-text-muted);
}
.search-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--sr-text-base);
}
.search-kbd {
  flex-shrink: 0;
  background: var(--sr-surface);
}
.topbar-actions {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--sr-space-2);
  margin-left: var(--sr-space-2);
}
.new-sr {
  min-height: 40px;
  padding: 0 18px;
}

.content {
  flex-shrink: 0;
  padding: 24px var(--page-gutter) 56px;
}
.content-inner {
  min-width: 0;
}

/* ---- Drawer backdrop ---- */
.nav-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1035;
  background: var(--sr-backdrop);
}
.fade-enter-active,
.fade-leave-active {
  transition: opacity var(--sr-duration) var(--sr-ease);
}
.fade-enter,
.fade-leave-to {
  opacity: 0;
}

/* ---- Below 992px (Bootstrap's lg, as the d-lg-* classes above): no rail, no cards; the sidebar is a drawer and the
   window scrolls as usual ---- */
@media (max-width: 991.98px) {
  .shell {
    display: block;
    height: auto;
    min-height: 100vh;
    padding: 0;
    overflow: visible;
    background: var(--sr-surface);
  }
  .rail {
    display: none;
  }
  .frame {
    display: block;
    overflow: visible;
    border: 0;
    border-radius: 0;
  }
  .page {
    --page-gutter: 24px;
    height: auto;
    overflow: visible;
  }
  .topbar {
    padding: 0 12px 0 8px;
    border-bottom-color: var(--sr-border);
  }
  .sidebar,
  .collapsed .sidebar {
    position: fixed;
    top: 0;
    left: 0;
    bottom: 0;
    z-index: 1040;
    width: min(300px, 86vw);
    padding: 0 14px 14px;
    opacity: 1;
    border-right: 1px solid var(--sr-border);
    box-shadow: var(--sr-shadow-lg);
    transform: translateX(-100%);
    visibility: hidden;
    transition: transform 200ms var(--sr-ease), visibility 0s linear 200ms;
  }
  .nav-open .sidebar {
    transform: none;
    visibility: visible;
    transition: transform 200ms var(--sr-ease);
  }
  .side-head {
    padding-top: 12px;
  }
  .side-title {
    font-size: 22px;
  }
  .nav-link {
    min-height: 44px;
  }
}

/* ---- Phones: compact top bar, search opens over it ---- */
@media (max-width: 767.98px) {
  .page {
    --page-gutter: 16px;
  }
  .topbar {
    height: 56px;
    gap: var(--sr-space-1);
  }
  .topbar-actions {
    gap: var(--sr-space-1);
    margin-left: auto;
  }
  .new-sr {
    width: 40px;
    padding: 0;
  }
  .topbar-search {
    display: none;
  }
  .content {
    padding: 16px var(--page-gutter) 40px;
  }
}
</style>
