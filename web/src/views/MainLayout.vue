<template>
  <div class="shell" :class="{ 'nav-open': navOpen, collapsed }">
    <a href="#main" class="sr-skip-link">Skip to content</a>

    <!-- ---- Top bar ---- -->
    <header class="topbar">
      <div class="topbar-left">
        <icon-button
          ref="menuBtn"
          icon="menu"
          label="Open menu"
          class="d-md-none"
          controls="app-nav"
          :expanded="navOpen"
          @click="openNav"
        ></icon-button>

        <b-dropdown
          v-if="isSuperAdmin"
          variant="link"
          no-caret
          class="brand-dropdown"
          toggle-class="brand"
          menu-class="org-menu"
          @show="loadOrgs"
        >
          <template #button-content>
            <template v-if="org && org.logoUrl">
              <span class="brand-mark" aria-hidden="true"
                ><img :src="org.logoUrl" alt=""
              /></span>
              <span class="brand-name">{{ org.name }}</span>
            </template>
            <template v-else>
              <img :src="logo" alt="" class="brand-logo" />
              <span class="sr-visually-hidden">{{
                org ? org.name : "scraperDesk"
              }}</span>
            </template>
            <app-icon
              name="chevrons-up-down"
              :size="16"
              class="brand-chevron"
            ></app-icon>
            <span class="sr-visually-hidden">, switch organization</span>
          </template>
          <b-dropdown-header>Switch organization</b-dropdown-header>
          <b-dropdown-item
            v-for="o in orgs"
            :key="o.id"
            :active="!!org && o.id === org.id"
            @click="switchOrg(o.id)"
          >
            <span
              class="org-dot"
              :style="{ background: o.brandColor }"
              aria-hidden="true"
            ></span>
            <span class="text-truncate">{{ o.name }}</span>
            <span v-if="!o.active" class="ml-auto sr-meta">Inactive</span>
          </b-dropdown-item>
          <b-dropdown-divider></b-dropdown-divider>
          <b-dropdown-item to="/orgs"
            ><app-icon name="building-2" :size="16"></app-icon>Manage
            organizations</b-dropdown-item
          >
        </b-dropdown>
        <router-link v-else :to="org ? '/' : '/orgs'" class="brand">
          <template v-if="org && org.logoUrl">
            <span class="brand-mark" aria-hidden="true"
              ><img :src="org.logoUrl" alt=""
            /></span>
            <span class="brand-name">{{ org.name }}</span>
          </template>
          <template v-else>
            <img :src="logo" alt="" class="brand-logo" />
            <span class="sr-visually-hidden">{{
              org ? org.name : "scraperDesk"
            }}</span>
          </template>
        </router-link>
      </div>

      <b-form
        v-if="org"
        class="topbar-search"
        :class="{ open: searchOpen }"
        role="search"
        @submit.prevent="search"
      >
        <label for="global-search" class="sr-visually-hidden">Search SRs</label>
        <app-icon name="search" :size="18" class="search-icon"></app-icon>
        <b-form-input
          id="global-search"
          ref="searchInput"
          v-model="q"
          type="search"
          autocomplete="off"
          :placeholder="`Search SRs — ${org.codePrefix}12, title, mobile`"
          @keydown.esc="closeSearch"
        ></b-form-input>
        <kbd class="sr-kbd search-kbd" aria-hidden="true">/</kbd>
        <b-button variant="ghost" class="search-cancel" @click="closeSearch"
          >Cancel</b-button
        >
      </b-form>

      <div class="topbar-actions">
        <icon-button
          v-if="org"
          icon="search"
          label="Search"
          variant="soft"
          class="d-md-none"
          @click="openSearch"
        ></icon-button>
        <b-button
          v-if="org"
          variant="primary"
          class="new-sr"
          aria-label="New SR"
          @click="createOpen = true"
        >
          <app-icon name="plus" :size="18"></app-icon
          ><span class="d-none d-lg-inline">New SR</span>
        </b-button>

        <b-dropdown
          variant="link"
          right
          no-caret
          class="user-dropdown"
          toggle-class="user-toggle"
        >
          <template #button-content>
            <span class="avatar" aria-hidden="true">{{
              initials(user ? user.name : "")
            }}</span>
            <span class="user-text d-none d-md-flex">
              <span class="user-name">{{ user ? user.name : "" }}</span>
              <span class="user-role">{{ roleLabel }}</span>
            </span>
            <app-icon
              name="chevron-down"
              :size="16"
              class="user-chevron d-none d-md-block"
            ></app-icon>
            <span class="sr-visually-hidden">Account menu</span>
          </template>
          <b-dropdown-text>
            <div class="font-weight-500">{{ user && user.name }}</div>
            <div class="sr-meta">
              {{ user && user.employeeId }} · {{ roleLabel }}
            </div>
          </b-dropdown-text>
          <b-dropdown-divider></b-dropdown-divider>
          <b-dropdown-item @click="logout"
            ><app-icon name="log-out" :size="16"></app-icon>Log
            out</b-dropdown-item
          >
        </b-dropdown>
      </div>
    </header>

    <transition name="fade">
      <div
        v-if="navOpen"
        class="nav-backdrop"
        aria-hidden="true"
        @click="closeNav"
      ></div>
    </transition>

    <div class="body">
      <!-- ---- Sidebar: static from md up (collapsible), a drawer below ---- -->
      <aside
        id="app-nav"
        ref="nav"
        class="sidebar"
        @keydown="trapFocus"
        @click="onNavClick"
      >
        <div class="drawer-head d-md-none">
          <span class="brand-name">{{ org ? org.name : "scraperDesk" }}</span>
          <icon-button
            icon="x"
            label="Close menu"
            class="ml-auto"
            @click="closeNav"
          ></icon-button>
        </div>

        <nav class="sidebar-nav" aria-label="Main">
          <router-link
            v-if="isSuperAdmin"
            to="/orgs"
            class="nav-item"
            :title="tip('Organizations')"
          >
            <app-icon name="building-2" :size="18" class="nav-icon"></app-icon>
            <span class="nav-label">Organizations</span>
          </router-link>

          <template v-if="org">
            <router-link to="/" exact class="nav-item" :title="tip('Overview')">
              <app-icon name="house" :size="18" class="nav-icon"></app-icon>
              <span class="nav-label">Overview</span>
            </router-link>
            <router-link to="/analytics" class="nav-item" :title="tip('Analytics')">
              <app-icon name="trending-up" :size="18" class="nav-icon"></app-icon>
              <span class="nav-label">Analytics</span>
            </router-link>

            <!-- Service requests -->
            <button
              type="button"
              class="nav-item nav-group"
              :class="{ 'has-active': $route.path === '/tickets' }"
              :aria-expanded="String(isOpen('sr'))"
              aria-controls="nav-sr"
              :title="tip('Service requests')"
              @click="toggleGroup('sr')"
            >
              <app-icon name="ticket" :size="18" class="nav-icon"></app-icon>
              <span class="nav-label">Service requests</span>
              <app-icon
                :name="isOpen('sr') ? 'chevron-up' : 'chevron-down'"
                :size="16"
                class="nav-chevron"
              ></app-icon>
            </button>
            <div v-show="isOpen('sr')" id="nav-sr" class="nav-children">
              <router-link
                :to="{ path: '/tickets', query: { assignee: 'me' } }"
                class="nav-sub"
                :class="{ active: isList({ assignee: 'me' }) }"
              >
                <span class="nav-label">My SRs</span>
              </router-link>
              <router-link
                :to="{
                  path: '/tickets',
                  query: {
                    assignee: 'me',
                    followUp: 'today',
                    sort: 'followUp',
                  },
                }"
                class="nav-sub"
                :class="{
                  active: isList({ assignee: 'me', followUp: 'today' }),
                }"
              >
                <span class="nav-label">Follow-ups due</span>
                <span
                  v-if="dueCount"
                  class="nav-count"
                  :class="{ 'is-danger': followUps.overdue }"
                >
                  {{ dueCount
                  }}<span class="sr-visually-hidden">
                    due{{
                      followUps.overdue ? `, ${followUps.overdue} overdue` : ""
                    }}</span
                  >
                </span>
              </router-link>
              <router-link
                :to="{ path: '/tickets', query: { assignee: 'unassigned' } }"
                class="nav-sub"
                :class="{ active: isList({ assignee: 'unassigned' }) }"
              >
                <span class="nav-label">Unassigned</span>
              </router-link>
              <router-link
                :to="{ path: '/tickets' }"
                class="nav-sub"
                :class="{ active: isList({}) }"
              >
                <span class="nav-label">All SRs</span>
              </router-link>

              <template v-if="pipelines.length">
                <div class="nav-subheading">Funnels</div>
                <router-link
                  v-for="p in pipelines"
                  :key="p.id"
                  :to="{ path: '/tickets', query: { pipeline: p.slug } }"
                  class="nav-sub"
                  :class="{
                    active: isList({ pipeline: p.slug }),
                    'is-inactive': p.active === false,
                  }"
                >
                  <span class="nav-label">{{ p.name }}</span>
                  <span v-if="p.openTickets" class="nav-count"
                    >{{ p.openTickets
                    }}<span class="sr-visually-hidden"> open</span></span
                  >
                </router-link>
              </template>
            </div>

            <!-- Team & settings -->
            <template v-if="isAdmin">
              <button
                type="button"
                class="nav-item nav-group"
                :class="{ 'has-active': inTeamSection }"
                :aria-expanded="String(isOpen('team'))"
                aria-controls="nav-team"
                :title="tip('Team & settings')"
                @click="toggleGroup('team')"
              >
                <app-icon
                  name="settings"
                  :size="18"
                  class="nav-icon"
                ></app-icon>
                <span class="nav-label">Team &amp; settings</span>
                <app-icon
                  :name="isOpen('team') ? 'chevron-up' : 'chevron-down'"
                  :size="16"
                  class="nav-chevron"
                ></app-icon>
              </button>
              <div v-show="isOpen('team')" id="nav-team" class="nav-children">
                <router-link to="/agents" class="nav-sub"
                  ><span class="nav-label">Agents</span></router-link
                >
                <router-link to="/settings" class="nav-sub"
                  ><span class="nav-label"
                    >Funnels &amp; dispositions</span
                  ></router-link
                >
                <router-link to="/api-clients" class="nav-sub"
                  ><span class="nav-label">API clients</span></router-link
                >
                <router-link to="/organization" class="nav-sub"
                  ><span class="nav-label">Organization</span></router-link
                >
              </div>
            </template>
            <router-link
              v-else
              to="/agents"
              class="nav-item"
              :title="tip('Agents')"
            >
              <app-icon name="users" :size="18" class="nav-icon"></app-icon>
              <span class="nav-label">Agents</span>
            </router-link>
          </template>
        </nav>

        <icon-button
          :icon="collapsed ? 'chevron-right' : 'chevron-left'"
          :label="collapsed ? 'Expand sidebar' : 'Collapse sidebar'"
          :expanded="!collapsed"
          controls="app-nav"
          variant="outline-secondary"
          size="sm"
          class="collapse-btn d-none d-md-inline-flex"
          @click="toggleCollapsed"
        ></icon-button>
      </aside>

      <main id="main" tabindex="-1" class="content">
        <div class="content-inner">
          <router-view :key="$route.path" />
        </div>
      </main>
    </div>

    <create-ticket-modal
      v-if="org"
      :visible.sync="createOpen"
      :preset-pipeline-id="currentPipelineId"
    ></create-ticket-modal>
  </div>
</template>

<script>
import CreateTicketModal from "@/components/CreateTicketModal.vue";
import IconButton from "@/components/ui/IconButton.vue";
import logo from "@/assets/brand/logo.png";
import {
  srApi,
  asArray,
  srState,
  loadPipelines,
  findPipeline,
  followUpState,
  loadFollowUpCounts,
  onTicketsChanged,
  ticketCodeFrom,
} from "@/services/srTickets";

const ROLE_LABELS = {
  SUPER_ADMIN: "Super admin",
  ADMIN: "Admin",
  AGENT: "Agent",
};

const REFRESH_MS = 60 * 1000;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Per-viewer sidebar preference: whether it's collapsed to the icon rail.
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
  components: { CreateTicketModal, IconButton },
  data() {
    const prefs = readNavPrefs();
    return {
      logo,
      q: "",
      createOpen: false,
      navOpen: false,
      searchOpen: false,
      followUps: followUpState,
      orgs: [],
      // Expanded with every group open, unless the viewer collapsed it to the rail.
      collapsed: prefs.collapsed === true,
      groups: { sr: true, team: true },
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
    roleLabel() {
      return this.user ? ROLE_LABELS[this.user.role] || this.user.role : "";
    },
    pipelines() {
      return srState.pipelines;
    },
    dueCount() {
      return this.followUps.overdue + this.followUps.dueToday;
    },
    currentPipelineId() {
      const p =
        this.$route.query.pipeline && findPipeline(this.$route.query.pipeline);
      return p ? p.id : null;
    },
    inTeamSection() {
      return ["/agents", "/settings", "/api-clients", "/organization"].includes(
        this.$route.path,
      );
    },
  },
  watch: {
    $route() {
      this.navOpen = false;
      this.searchOpen = false;
    },
    navOpen(open) {
      document.body.style.overflow = open ? "hidden" : "";
    },
  },
  created() {
    this.refresh();
    this.stopListening = onTicketsChanged(() => this.refresh());
    this.timer = setInterval(() => this.refresh(), REFRESH_MS);
  },
  mounted() {
    document.addEventListener("keydown", this.onGlobalKeydown);
  },
  beforeDestroy() {
    this.stopListening();
    clearInterval(this.timer);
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
    isList(preset) {
      if (this.$route.path !== "/tickets") return false;
      const keys = Object.keys(this.$route.query).filter(
        (k) => !["q", "sort", "outcome", "page", "sr"].includes(k),
      );
      const wanted = Object.keys(preset);
      return (
        keys.length === wanted.length &&
        wanted.every((k) => String(this.$route.query[k]) === String(preset[k]))
      );
    },
    search() {
      const q = this.q.trim();
      if (!q) return;
      // An exact SR code opens the ticket.
      const code = ticketCodeFrom(q, this.org.codePrefix);
      if (code) this.$router.push(`/t/${code}`).catch(() => {});
      else
        this.$router
          .push({ path: "/tickets", query: { q, outcome: "all" } })
          .catch(() => {});
      this.q = "";
      this.searchOpen = false;
    },
    async loadOrgs() {
      try {
        const { data } = await srApi.orgs();
        this.orgs = asArray(data, "orgs").sort((a, b) =>
          a.name.localeCompare(b.name),
        );
      } catch (e) {
        // toasted
      }
    },
    // Reload so nothing cached from the previous org (funnels, counts) survives.
    switchOrg(orgId) {
      this.$store.dispatch("switchOrg", orgId);
      window.location.assign("/");
    },
    logout() {
      this.$store.dispatch("AUTH_LOGOUT");
      this.$router.replace("/login");
    },

    // ---- UI only -------------------------------------------------------
    initials(name) {
      const parts = String(name || "")
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      return (
        ((parts[0] || "")[0] || "")
          .concat((parts[1] || "")[0] || "")
          .toUpperCase() || "?"
      );
    },
    // Tooltips only matter on the icon rail.
    tip(label) {
      return this.collapsed ? label : null;
    },
    isOpen(group) {
      return !this.collapsed || this.navOpen ? this.groups[group] : false;
    },
    toggleGroup(group) {
      // On the icon rail, a group icon expands the sidebar to show its items.
      if (this.collapsed && !this.navOpen) {
        this.collapsed = false;
        this.groups[group] = true;
      } else {
        this.groups[group] = !this.groups[group];
      }
      this.saveNavPrefs();
    },
    toggleCollapsed() {
      this.collapsed = !this.collapsed;
      this.saveNavPrefs();
    },
    saveNavPrefs() {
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
      this.$nextTick(
        () => this.$refs.menuBtn && this.$refs.menuBtn.$el.focus(),
      );
    },
    // Following a link inside the drawer closes it, even to the current page.
    onNavClick(event) {
      if (this.navOpen && event.target.closest("a")) this.navOpen = false;
    },
    // Keep Tab inside the drawer while it's open.
    trapFocus(event) {
      if (!this.navOpen || event.key !== "Tab") return;
      const items = Array.from(
        this.$refs.nav.querySelectorAll(FOCUSABLE),
      ).filter((el) => el.offsetParent !== null);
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
    openSearch() {
      this.searchOpen = true;
      this.$nextTick(
        () => this.$refs.searchInput && this.$refs.searchInput.focus(),
      );
    },
    closeSearch() {
      this.searchOpen = false;
      this.q = "";
      if (this.$refs.searchInput) this.$refs.searchInput.$el.blur();
    },
    // "/" focuses search; Esc closes the drawer.
    onGlobalKeydown(event) {
      if (event.key === "Escape" && this.navOpen) {
        this.closeNav();
        return;
      }
      if (
        event.key !== "/" ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        !this.org
      )
        return;
      const t = event.target;
      if (
        t &&
        (t.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))
      )
        return;
      if (document.querySelector(".modal.show")) return;
      event.preventDefault();
      this.openSearch();
    },
  },
};
</script>

<style scoped>
.shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

/* ---- Top bar ---- */
.topbar {
  position: sticky;
  top: 0;
  z-index: 1030;
  display: flex;
  align-items: center;
  gap: var(--sr-space-4);
  height: var(--sr-topbar-h);
  padding: 0 var(--sr-space-6) 0 0;
  background: var(--sr-surface);
  border-bottom: 1px solid var(--sr-border);
}
.topbar-left {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  width: var(--sr-sidebar-w);
  min-width: 0;
  padding-left: var(--sr-space-6);
}
.brand,
.brand-dropdown ::v-deep .brand {
  display: flex;
  align-items: center;
  gap: var(--sr-space-3);
  min-width: 0;
  min-height: 40px;
  padding: 0;
  color: var(--sr-text);
  text-decoration: none;
}
.brand-dropdown {
  min-width: 0;
  max-width: 100%;
}
.brand-dropdown ::v-deep .brand {
  padding: var(--sr-space-1) var(--sr-space-2) var(--sr-space-1) 0;
  border-radius: var(--sr-radius);
}
.brand-dropdown ::v-deep .brand:hover .brand-chevron {
  color: var(--sr-text);
}
.brand:hover {
  color: var(--sr-text);
}
.brand-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  overflow: hidden;
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-semibold);
  color: var(--sr-on-primary);
  background: var(--sr-primary);
  border-radius: var(--sr-radius);
}
/* Full scraperDesk logo (icon + wordmark), used when the org has no logo of its own. */
.brand-logo {
  display: block;
  height: 32px;
  width: auto;
  max-width: 100%;
}
.brand-mark img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  background: var(--sr-surface);
}
.brand-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--sr-text-lg);
  font-weight: var(--sr-weight-semibold);
  letter-spacing: -0.02em;
}
.brand-chevron {
  flex-shrink: 0;
  color: var(--sr-text-muted);
  transition: color var(--sr-duration) var(--sr-ease);
}
.brand-dropdown ::v-deep .org-menu {
  min-width: 260px;
  max-height: 60vh;
  overflow-y: auto;
}
.org-dot {
  flex-shrink: 0;
  width: 10px;
  height: 10px;
  border-radius: 3px;
}

.topbar-search {
  position: relative;
  display: flex;
  align-items: center;
  flex: 0 1 520px;
  min-width: 0;
}
.topbar-search .form-control {
  height: 44px;
  padding-left: 44px;
  padding-right: 44px;
  background: var(--sr-gray-100);
  border-color: transparent;
  border-radius: var(--sr-radius-pill);
  box-shadow: none;
}
.topbar-search .form-control:hover {
  border-color: var(--sr-gray-200);
}
.topbar-search .form-control:focus {
  background: var(--sr-surface);
  border-color: var(--sr-primary);
}
.topbar-search .form-control::-webkit-search-cancel-button {
  display: none;
}
.search-icon {
  position: absolute;
  left: 16px;
  color: var(--sr-text-muted);
  pointer-events: none;
}
.search-kbd {
  position: absolute;
  right: 14px;
  background: var(--sr-surface);
  pointer-events: none;
}
.topbar-search .form-control:focus ~ .search-kbd {
  display: none;
}
.search-cancel {
  display: none;
}

.topbar-actions {
  display: flex;
  align-items: center;
  gap: var(--sr-space-3);
  margin-left: auto;
}
.new-sr {
  border-radius: var(--sr-radius);
}
.user-dropdown ::v-deep .user-toggle {
  display: flex;
  align-items: center;
  gap: var(--sr-space-3);
  min-height: 44px;
  padding: var(--sr-space-1) var(--sr-space-2) var(--sr-space-1)
    var(--sr-space-1);
  color: var(--sr-text);
  text-align: left;
  text-decoration: none;
  border-radius: var(--sr-radius-pill);
  transition: background-color var(--sr-duration) var(--sr-ease);
}
.user-dropdown ::v-deep .user-toggle:hover {
  background: var(--sr-gray-100);
}
.avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-semibold);
  color: var(--sr-primary);
  background: var(--sr-primary-soft);
  border-radius: var(--sr-radius-pill);
}
.user-text {
  flex-direction: column;
  line-height: 1.25;
  max-width: 180px;
}
.user-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--sr-text-base);
  font-weight: var(--sr-weight-semibold);
}
.user-role {
  font-size: 11px;
  font-weight: var(--sr-weight-medium);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--sr-text-muted);
}
.user-chevron {
  color: var(--sr-text-muted);
}

/* ---- Body + sidebar ---- */
.body {
  flex: 1;
  display: flex;
  min-height: 0;
}
.sidebar {
  position: sticky;
  top: var(--sr-topbar-h);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: var(--sr-sidebar-w);
  height: calc(100vh - var(--sr-topbar-h));
  background: var(--sr-surface);
  border-right: 1px solid var(--sr-border);
  transition: width 200ms var(--sr-ease);
}
.sidebar-nav {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  padding: var(--sr-space-4) var(--sr-space-3) var(--sr-space-6);
}

.nav-item {
  display: flex;
  align-items: center;
  gap: var(--sr-space-3);
  width: 100%;
  min-height: 40px;
  margin-bottom: 2px;
  padding: 0 var(--sr-space-3);
  font-size: var(--sr-text-base);
  font-weight: var(--sr-weight-medium);
  color: var(--sr-gray-800);
  text-align: left;
  background: transparent;
  border: 0;
  border-radius: var(--sr-radius-lg);
  transition: background-color var(--sr-duration) var(--sr-ease),
    color var(--sr-duration) var(--sr-ease);
}
.nav-item:hover {
  color: var(--sr-text);
  background: var(--sr-gray-100);
  text-decoration: none;
}
.nav-item.router-link-exact-active,
.nav-item.router-link-active:not(.nav-group) {
  color: var(--sr-primary);
  font-weight: var(--sr-weight-semibold);
  background: var(--sr-primary-soft);
}
.nav-icon {
  flex-shrink: 0;
  color: var(--sr-gray-600);
  transition: color var(--sr-duration) var(--sr-ease);
}
.nav-item.router-link-exact-active .nav-icon,
.nav-item.router-link-active .nav-icon,
.nav-group.has-active .nav-icon {
  color: var(--sr-primary);
}
.nav-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nav-chevron {
  flex-shrink: 0;
  color: var(--sr-text-muted);
}

.nav-children {
  position: relative;
  margin: 0 0 var(--sr-space-2) 20px;
  padding-left: var(--sr-space-4);
  border-left: 1px solid var(--sr-border);
}
.nav-sub {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
  min-height: 36px;
  margin-bottom: 2px;
  padding: 0 var(--sr-space-3);
  font-size: var(--sr-text-sm);
  color: var(--sr-gray-600);
  border-radius: var(--sr-radius);
  transition: background-color var(--sr-duration) var(--sr-ease),
    color var(--sr-duration) var(--sr-ease);
}
.nav-sub:hover {
  color: var(--sr-text);
  background: var(--sr-gray-100);
  text-decoration: none;
}
.nav-sub.active,
.nav-sub.router-link-exact-active {
  color: var(--sr-primary);
  font-weight: var(--sr-weight-medium);
  background: var(--sr-primary-soft);
}
.nav-sub.is-inactive {
  color: var(--sr-text-disabled);
}
.nav-subheading {
  margin: var(--sr-space-3) 0 var(--sr-space-1);
  padding: 0 var(--sr-space-3);
  font-size: 11px;
  font-weight: var(--sr-weight-semibold);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--sr-text-muted);
}
.nav-count {
  flex-shrink: 0;
  min-width: 22px;
  height: 22px;
  padding: 0 6px;
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-semibold);
  line-height: 22px;
  text-align: center;
  color: var(--sr-primary);
  background: var(--sr-primary-soft);
  border-radius: var(--sr-radius-pill);
  font-variant-numeric: tabular-nums;
}
.nav-sub.active .nav-count {
  background: var(--sr-surface);
}
.nav-count.is-danger {
  color: var(--sr-danger);
  background: var(--sr-danger-bg);
}

.collapse-btn {
  position: absolute;
  top: var(--sr-space-4);
  right: -14px;
  z-index: 2;
  width: 28px !important;
  min-height: 28px !important;
  height: 28px;
  color: var(--sr-text-muted);
  border-radius: var(--sr-radius-pill);
  box-shadow: var(--sr-shadow-sm);
}

/* Icon rail */
.collapsed .sidebar {
  width: var(--sr-sidebar-w-collapsed);
}
.collapsed .sidebar-nav {
  padding-left: var(--sr-space-3);
  padding-right: var(--sr-space-3);
}
.collapsed .nav-item {
  justify-content: center;
  padding: 0;
}
.collapsed .nav-item .nav-label,
.collapsed .nav-item .nav-chevron {
  display: none;
}

.content {
  flex: 1;
  min-width: 0;
  padding: var(--sr-space-8);
}
.content:focus {
  outline: none;
}
.content-inner {
  max-width: 1440px;
  margin: 0 auto;
}

.drawer-head {
  display: flex;
  align-items: center;
  height: var(--sr-topbar-h);
  padding: 0 var(--sr-space-2) 0 var(--sr-space-5);
  border-bottom: 1px solid var(--sr-border);
}
.drawer-head .brand-name {
  font-size: var(--sr-text-md);
}
.nav-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1035;
  background: rgba(16, 24, 40, 0.45);
}
.fade-enter-active,
.fade-leave-active {
  transition: opacity var(--sr-duration) var(--sr-ease);
}
.fade-enter,
.fade-leave-to {
  opacity: 0;
}

@media (max-width: 1199.98px) {
  .content {
    padding: var(--sr-space-6);
  }
}
@media (min-width: 768px) {
  .collapsed .topbar-left {
    width: auto;
    padding-right: var(--sr-space-4);
  }
}

/* ---- Phones: drawer + compact top bar ---- */
@media (max-width: 767.98px) {
  .topbar {
    gap: var(--sr-space-2);
    height: 56px;
    padding: 0 var(--sr-space-2);
  }
  .topbar-left {
    flex: 1;
    width: auto;
    gap: var(--sr-space-1);
    padding-left: 0;
  }
  .brand-name {
    font-size: var(--sr-text-md);
  }
  .brand-mark {
    display: none;
  }
  .topbar-actions {
    gap: var(--sr-space-1);
  }
  .new-sr {
    width: 44px;
    padding: 0;
  }
  .user-dropdown ::v-deep .user-toggle {
    padding: var(--sr-space-1);
  }
  .topbar-search {
    display: none;
  }
  .topbar-search.open {
    display: flex;
    position: absolute;
    inset: 0;
    z-index: 1;
    gap: var(--sr-space-1);
    padding: 0 var(--sr-space-2);
    background: var(--sr-surface);
  }
  .topbar-search.open .form-control {
    height: 44px;
  }
  .search-kbd {
    display: none;
  }
  .topbar-search.open .search-cancel {
    display: inline-flex;
  }

  .sidebar,
  .collapsed .sidebar {
    position: fixed;
    top: 0;
    left: 0;
    bottom: 0;
    z-index: 1040;
    width: min(300px, 86vw);
    height: auto;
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
  .collapsed .nav-item {
    justify-content: flex-start;
    padding: 0 var(--sr-space-3);
  }
  .collapsed .nav-item .nav-label,
  .collapsed .nav-item .nav-chevron {
    display: block;
  }
  .nav-item,
  .nav-sub {
    min-height: 44px;
  }
  .content {
    padding: var(--sr-space-4);
  }
}
</style>
