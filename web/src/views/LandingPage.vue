<template>
  <div class="landing">
    <a class="lp-skip" href="#main">Skip to content</a>

    <header class="lp-nav">
      <div class="lp-container lp-nav-inner">
        <router-link to="/" class="lp-brand" aria-label="scraperDesk home">
          <img :src="logo" alt="scraperDesk" />
        </router-link>
        <nav class="lp-links" aria-label="Sections">
          <a v-for="item in nav" :key="item.id" :href="`#${item.id}`">{{ item.label }}</a>
        </nav>
        <div class="lp-nav-actions">
          <router-link :to="account.to" class="lp-signin">
            <app-icon v-if="account.icon" :name="account.icon" :size="16" />{{ account.label }}
          </router-link>
          <a :href="mailto" class="lp-btn lp-btn-brand lp-btn-sm">
            <app-icon name="mail" :size="15" />Talk to us
          </a>
          <button
            type="button"
            class="lp-menu-btn"
            :aria-expanded="String(menuOpen)"
            aria-controls="lp-mobile-menu"
            aria-label="Menu"
            @click="menuOpen = !menuOpen"
          >
            <app-icon :name="menuOpen ? 'x' : 'menu'" :size="22" />
          </button>
        </div>
      </div>
      <nav v-show="menuOpen" id="lp-mobile-menu" class="lp-mobile-menu" aria-label="Sections">
        <a v-for="item in nav" :key="item.id" :href="`#${item.id}`" @click="menuOpen = false">{{ item.label }}</a>
        <router-link :to="account.to">{{ account.label }}</router-link>
      </nav>
    </header>

    <main id="main">
      <!-- Hero -->
      <section class="lp-hero">
        <span class="lp-blob lp-blob-one" aria-hidden="true"></span>
        <span class="lp-blob lp-blob-two" aria-hidden="true"></span>
        <div class="lp-container lp-hero-grid">
          <div>
            <span class="lp-badge">
              <app-icon name="sparkles" :size="16" />
              Service desk for support teams · built for many client orgs
            </span>
            <h1 class="lp-title">
              A service desk that tracks, routes and
              <span class="lp-gradient-text">resolves every request</span>
              on time.
            </h1>
            <p class="lp-lead">
              scraperDesk puts every customer request into the right funnel, moves it through
              your own dispositions and keeps SLAs and follow-ups from slipping. Each client
              org gets its own agents, codes, timezone and branding.
            </p>
            <div class="lp-cta">
              <a :href="mailto" class="lp-btn lp-btn-brand lp-btn-lg">
                <app-icon name="mail" :size="20" />Talk to us
              </a>
              <a href="#features" class="lp-btn lp-btn-outline lp-btn-lg">See what it does</a>
            </div>
            <ul class="lp-points">
              <li v-for="point in heroPoints" :key="point">
                <app-icon name="circle-check" :size="18" />{{ point }}
              </li>
            </ul>
          </div>

          <!-- Product mock: a read-only board, like the real SR board -->
          <figure class="lp-shell">
            <div class="lp-board-card" aria-hidden="true">
              <div class="lp-board-head">
                <span class="lp-dot is-red"></span><span class="lp-dot is-yellow"></span><span class="lp-dot is-green"></span>
                <span class="lp-board-title">Vehicle Issues · Board</span>
              </div>
              <div class="lp-board">
                <div v-for="col in board" :key="col.stage.name" class="lp-col">
                  <div class="lp-col-head">
                    <stage-chip :stage="col.stage" />
                    <span class="lp-count">{{ col.cards.length }}</span>
                  </div>
                  <div
                    v-for="(card, i) in col.cards"
                    :key="card.code"
                    class="lp-card"
                    :style="{ animationDelay: `${(i + 1) * 140}ms` }"
                  >
                    <span class="lp-code">{{ card.code }}</span>
                    <div class="lp-card-name">{{ card.name }}</div>
                    <span v-if="card.chip" class="lp-chip">{{ card.chip }}</span>
                    <div class="lp-card-meta">
                      <span class="lp-avatar">{{ card.agent }}</span>{{ card.when }}
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <figcaption class="lp-caption">
              Example board: one column per disposition, with SLA and follow-up flags on each SR.
            </figcaption>
          </figure>
        </div>
      </section>

      <!-- Features -->
      <section id="features" class="lp-section">
        <div class="lp-container">
          <div v-reveal class="lp-section-head">
            <span class="lp-eyebrow">What it does</span>
            <h2 class="lp-section-title">Everything a service desk needs, nothing it doesn't</h2>
            <p class="lp-section-text">
              Built from a production ticketing workflow and trimmed to what support teams use
              every day.
            </p>
          </div>
          <div class="lp-features">
            <article v-for="(f, i) in features" :key="f.title" v-reveal="(i % 3) * 80" class="lp-feature lp-lift">
              <span class="lp-icon-tile"><app-icon :name="f.icon" :size="22" /></span>
              <h3 class="lp-card-title">{{ f.title }}</h3>
              <p class="lp-card-text">{{ f.text }}</p>
            </article>
          </div>
        </div>
      </section>

      <!-- How it works -->
      <section id="how" class="lp-section lp-band">
        <div class="lp-container">
          <div v-reveal class="lp-section-head">
            <span class="lp-eyebrow">How it works</span>
            <h2 class="lp-section-title">From first call to resolved in three steps</h2>
          </div>
          <ol class="lp-how">
            <li v-for="(step, i) in steps" :key="step.title" v-reveal="i * 80" class="lp-how-step">
              <span class="lp-how-num">{{ i + 1 }}</span>
              <h3 class="lp-card-title">{{ step.title }}</h3>
              <p class="lp-card-text">{{ step.text }}</p>
            </li>
          </ol>
        </div>
      </section>

      <!-- Safe by design -->
      <section id="safe" class="lp-section">
        <div class="lp-container">
          <div v-reveal class="lp-section-head">
            <span class="lp-eyebrow">Safe by design</span>
            <h2 class="lp-section-title">Every client's data stays where it belongs</h2>
          </div>
          <div class="lp-safe">
            <div v-for="(item, i) in safety" :key="item.title" v-reveal="(i % 2) * 80" class="lp-safe-item">
              <span class="lp-icon-tile is-green"><app-icon :name="item.icon" :size="22" /></span>
              <div>
                <h3 class="lp-card-title">{{ item.title }}</h3>
                <p class="lp-card-text">{{ item.text }}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- API -->
      <section id="api" class="lp-section lp-media-band">
        <div class="lp-container lp-split">
          <div v-reveal>
            <span class="lp-eyebrow">API clients</span>
            <h2 class="lp-section-title">Plug in your website, bot or reports</h2>
            <p class="lp-section-text">
              Admins create API clients with only the permissions they need. Changes made with a
              key are logged under the client's name, and keys can be revoked any time.
            </p>
          </div>
          <div v-reveal="100" class="lp-code-card" aria-label="Example API request">
            <div class="lp-code-label">Create an SR</div>
            <pre><code>POST /api/crm/tickets
Authorization: Bearer srk_…

{ "pipeline": "vehicle-issues",
  "title": "Brake noise after service",
  "contactMobile": "98xxxxxx10",
  "contactName": "Priya Sharma" }</code></pre>
          </div>
        </div>
      </section>

      <!-- FAQ -->
      <section id="faq" class="lp-section lp-band">
        <div class="lp-container lp-narrow">
          <div v-reveal class="lp-section-head">
            <span class="lp-eyebrow">FAQ</span>
            <h2 class="lp-section-title">Questions, answered</h2>
          </div>
          <div v-reveal="100">
            <details v-for="item in faqs" :key="item.q" class="lp-faq">
              <summary>
                {{ item.q }}
                <app-icon name="chevron-down" :size="20" class="lp-faq-chevron" />
              </summary>
              <p>{{ item.a }}</p>
            </details>
          </div>
        </div>
      </section>

      <!-- Contact -->
      <section id="contact" class="lp-container lp-final-wrap">
        <div v-reveal class="lp-final">
          <h2>Talk to us</h2>
          <p class="lp-final-sub">
            Want scraperDesk for your support team or your clients? Tell us about your setup and
            we'll set it up with you.
          </p>
          <p class="lp-final-mail">
            Write to us at <a :href="mailto">{{ email }}</a>
          </p>
          <a :href="mailto" class="lp-btn lp-btn-white lp-btn-lg">
            <app-icon name="mail" :size="20" />Email {{ email }}
          </a>
        </div>
      </section>
    </main>

    <footer class="lp-footer">
      <div class="lp-container">
        <div class="lp-footer-inner">
          <div>
            <img :src="logo" alt="scraperDesk" class="lp-footer-logo" />
            <div class="lp-footer-tagline">Service-request desk for support teams and their clients.</div>
            <a :href="mailto" class="lp-footer-mail"><app-icon name="mail" :size="14" />{{ email }}</a>
          </div>
          <nav class="lp-footer-links" aria-label="Footer">
            <a v-for="item in nav" :key="item.id" :href="`#${item.id}`">{{ item.label }}</a>
            <router-link :to="account.to">{{ account.label }}</router-link>
          </nav>
        </div>
        <div class="lp-footer-copy">© {{ year }} scraperDesk. All rights reserved.</div>
      </div>
    </footer>
  </div>
</template>

<script>
import logo from "@/assets/brand/logo.png";
import StageChip from "@/components/StageChip.vue";

const CONTACT_EMAIL = "info@on-track.in";

// Illustrative content only: the mock board isn't live data.
const BOARD = [
  {
    stage: { name: "New", color: "#2188fa" },
    cards: [
      { code: "SR000128", name: "Brake noise after service", chip: "SLA in 3h", agent: "PS", when: "2m ago" },
      { code: "SR000127", name: "AC not cooling", agent: "AR", when: "18m ago" },
    ],
  },
  {
    stage: { name: "Follow-up", color: "#f59e0b" },
    cards: [{ code: "SR000121", name: "Refund for cancelled trip", chip: "Call back 4:30 PM", agent: "PS", when: "1h ago" }],
  },
  {
    stage: { name: "Resolved", color: "#22a55b" },
    cards: [
      { code: "SR000119", name: "Flat tyre on highway", agent: "AR", when: "Today" },
      { code: "SR000116", name: "Late delivery of vehicle", agent: "PS", when: "Today" },
    ],
  },
];

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// v-reveal[="delay ms"]: fade/slide an element in the first time it scrolls into view.
const reveal = {
  inserted(el, binding) {
    if (reducedMotion() || !("IntersectionObserver" in window)) return;
    el.classList.add("lp-reveal");
    if (binding.value) el.style.transitionDelay = `${binding.value}ms`;
    el._revealObserver = new IntersectionObserver(
      (entries, observer) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        el.classList.add("lp-reveal-in");
        // Once it's in, drop the reveal styles so hover transitions aren't slowed or delayed.
        el._revealTimer = setTimeout(() => {
          el.classList.remove("lp-reveal", "lp-reveal-in");
          el.style.transitionDelay = "";
        }, 600 + (binding.value || 0));
      },
      { threshold: 0.12 }
    );
    el._revealObserver.observe(el);
  },
  unbind(el) {
    if (el._revealObserver) el._revealObserver.disconnect();
    clearTimeout(el._revealTimer);
  },
};

export default {
  name: "LandingPage",
  components: { StageChip },
  directives: { reveal },
  computed: {
    // Signed in: the header and footer link go to the app (Dashboard) instead of sign-in
    account() {
      return this.$store.getters.token
        ? { to: "/dashboard", label: "Dashboard", icon: "layout-dashboard" }
        : { to: "/login", label: "Sign in" };
    },
  },
  data() {
    return {
      logo,
      email: CONTACT_EMAIL,
      mailto: `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("scraperDesk for my team")}`,
      menuOpen: false,
      year: new Date().getFullYear(),
      board: BOARD,
      nav: [
        { id: "features", label: "What it does" },
        { id: "how", label: "How it works" },
        { id: "safe", label: "Safe by design" },
        { id: "api", label: "API" },
        { id: "faq", label: "FAQ" },
        { id: "contact", label: "Contact" },
      ],
      heroPoints: ["One open SR per mobile per funnel", "Every change in the activity log", "Each org's data kept apart"],
      features: [
        { icon: "funnel", title: "Funnels & dispositions", text: "Separate queues for each kind of request, each with its own ordered dispositions, colours and outcomes." },
        { icon: "alarm-clock", title: "SLAs & follow-ups", text: "Funnel SLAs set due times automatically. Dispositions can require a follow-up, and agents see what's due today." },
        { icon: "users", title: "Assignment that just works", text: "Unassigned SRs go to whoever acts on them first. Admins can reassign at any time." },
        { icon: "history", title: "Complete activity trail", text: "Every creation, disposition, comment, reassignment and follow-up is logged with who did it and when." },
        { icon: "chart-column", title: "Analytics & CSV export", text: "Volumes, resolution trends, disposition flow and agent workload, for any period or funnel." },
        { icon: "building-2", title: "Many client orgs, one install", text: "Each org gets its own agents, funnels, SR codes, timezone, brand colour and logo." },
      ],
      steps: [
        { title: "Capture the request", text: "Log an SR with the contact's mobile. Duplicates in the same funnel are caught before they're created." },
        { title: "Work it through", text: "Apply dispositions as the case moves. Add reasons, comments and follow-ups where your process requires them." },
        { title: "Resolve and learn", text: "Closing dispositions resolve the SR. Analytics show what's slowing your team down." },
      ],
      safety: [
        { icon: "shield-check", title: "Orgs never see each other", text: "Every agent, funnel and SR belongs to one org, and every query is scoped to it. Only super admins can switch between orgs." },
        { icon: "copy", title: "No duplicate SRs", text: "There can be only one open SR per mobile number in a funnel. A second attempt returns the existing SR's code instead." },
        { icon: "key-round", title: "API access is opt-in", text: "API keys reach only the routes their permissions allow. Keys are shown once, stored hashed and can be revoked any time." },
        { icon: "lock", title: "Sessions checked on every request", text: "Passwords are hashed, and a deactivated agent is signed out on their next request." },
      ],
      faqs: [
        { q: "Can I run it for several clients from one install?", a: "Yes. Each organization has its own agents, funnels, SR codes, timezone, brand colour and logo. A super admin creates orgs and switches between them; agents and admins only ever see their own org." },
        { q: "How do agents sign in?", a: "With their work email or username and a password. Logins are unique across all orgs, so the login page doesn't ask which org you belong to." },
        { q: "Can we change the dispositions?", a: "Yes. Admins edit each funnel's dispositions: name, colour, order and outcome (open, resolved, unresolved or closed), and whether it needs a reason or a follow-up time. New funnels can copy another funnel's dispositions or start from the org's defaults." },
        { q: "How are SLAs and follow-ups tracked?", a: "Each funnel can have an SLA in hours, which sets a due time on new SRs. Follow-ups have a time and a note, and agents get a list of what's due, all in the org's own timezone." },
        { q: "Can other systems create SRs?", a: "Yes. Admins create API clients with only the permissions they need and get a secret key. Anything done with a key is logged under the client's name." },
        { q: "Can we export reports?", a: "Yes. Analytics covers volumes, resolution trends, disposition flow and agent workload for any period or funnel, and reports export to CSV." },
      ],
    };
  },
};
</script>

<style scoped>
.landing {
  min-height: 100vh;
  background: var(--sr-white);
  color: var(--sr-mk-ink);
}
.lp-container {
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
  padding: 0 var(--sr-space-4);
}
@media (min-width: 768px) {
  .lp-container {
    padding: 0 var(--sr-space-8);
  }
}
.lp-narrow {
  max-width: 880px;
}
.lp-skip {
  position: absolute;
  top: var(--sr-space-2);
  left: -9999px;
  z-index: 100;
  padding: var(--sr-space-2) var(--sr-space-3);
  border-radius: var(--sr-radius-sm);
  background: var(--sr-white);
  color: var(--sr-mk-blue);
}
.lp-skip:focus {
  left: var(--sr-space-2);
}

/* ---- Buttons ---- */
.lp-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--sr-space-2);
  border: 1px solid transparent;
  border-radius: var(--sr-radius-pill);
  font-weight: var(--sr-weight-medium);
  white-space: nowrap;
  transition: transform var(--sr-duration) var(--sr-ease), box-shadow var(--sr-duration) var(--sr-ease),
    background-color var(--sr-duration) var(--sr-ease);
}
.lp-btn:hover {
  text-decoration: none;
  transform: translateY(-1px);
}
.lp-btn:focus-visible,
.lp-menu-btn:focus-visible {
  outline: 2px solid var(--sr-mk-blue);
  outline-offset: 2px;
}
.lp-btn-sm {
  height: 40px;
  padding: 0 18px;
  gap: 8px;
  font-size: 15px;
}
.lp-btn-lg {
  height: 52px;
  padding: 0 26px;
  font-size: 1.05rem;
}
.lp-btn-brand {
  background: var(--sr-mk-gradient);
  color: var(--sr-white);
  box-shadow: var(--sr-mk-shadow-cta);
}
.lp-btn-brand:hover {
  color: var(--sr-white);
}
.lp-btn-brand.lp-btn-sm {
  box-shadow: none;
}
/* Second action: scraperAI's glass pill */
.lp-btn-outline {
  background: var(--sr-mk-violet-wash);
  border: 1px solid var(--sr-mk-pill-border);
  color: var(--sr-mk-body);
}
.lp-btn-outline:hover {
  color: var(--sr-mk-body);
  background: var(--sr-white);
}
.lp-btn-white {
  background: var(--sr-white);
  color: var(--sr-mk-blue);
  white-space: normal;
}
.lp-btn-white:hover {
  color: var(--sr-mk-violet);
}

/* ---- Nav ---- */
.lp-nav {
  position: sticky;
  top: 0;
  z-index: 20;
  background: rgba(255, 255, 255, 0.85);
  backdrop-filter: saturate(180%) blur(12px);
  -webkit-backdrop-filter: saturate(180%) blur(12px);
  border-bottom: 1px solid var(--sr-mk-line);
}
.lp-nav-inner {
  display: flex;
  align-items: center;
  gap: var(--sr-space-3);
  height: 68px;
}
.lp-brand img {
  display: block;
  height: 28px;
  width: auto;
}
.lp-links {
  display: none;
  gap: var(--sr-space-6);
  margin-left: auto;
}
.lp-links a,
.lp-signin {
  color: var(--sr-mk-body);
  font-size: 16px;
  font-weight: var(--sr-weight-regular);
  white-space: nowrap;
}
.lp-links a:hover {
  color: var(--sr-mk-blue);
  text-decoration: none;
}
.lp-nav-actions {
  display: flex;
  align-items: center;
  gap: var(--sr-space-1);
  margin-left: auto;
}
/* Sign in / Dashboard: a text button, grey pill on hover */
.lp-signin {
  display: none;
  align-items: center;
  gap: var(--sr-space-2);
  height: 40px;
  padding: 0 18px;
  border-radius: var(--sr-radius-pill);
  transition: background-color var(--sr-duration) var(--sr-ease);
}
.lp-signin:hover {
  color: var(--sr-mk-body);
  background: rgba(21, 36, 67, 0.06);
  text-decoration: none;
}
.lp-signin:focus-visible {
  outline: 2px solid var(--sr-mk-blue);
  outline-offset: 2px;
}
.lp-menu-btn {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: var(--sr-radius-sm);
  background: transparent;
  color: var(--sr-mk-ink);
}
.lp-menu-btn:hover {
  background: var(--sr-mk-tint);
}
.lp-mobile-menu {
  display: flex;
  flex-direction: column;
  padding: var(--sr-space-2) var(--sr-space-4) var(--sr-space-4);
  border-top: 1px solid var(--sr-mk-line);
}
.lp-mobile-menu a {
  padding: var(--sr-space-3) 0;
  color: var(--sr-mk-body);
  font-size: var(--sr-text-md);
  font-weight: var(--sr-weight-regular);
}
@media (min-width: 576px) {
  .lp-nav-inner {
    gap: var(--sr-space-6);
  }
  .lp-brand img {
    height: 34px;
  }
  .lp-nav-actions {
    gap: var(--sr-space-4);
  }
  .lp-signin {
    display: inline-flex;
  }
}
@media (min-width: 1200px) {
  .lp-links {
    display: flex;
  }
  .lp-nav-actions {
    margin-left: var(--sr-space-2);
  }
  .lp-menu-btn,
  .lp-mobile-menu {
    display: none !important;
  }
}

/* ---- Hero ---- */
.lp-hero {
  position: relative;
  overflow: hidden;
  padding: var(--sr-space-6) 0 var(--sr-space-12);
  background:
    radial-gradient(1200px 520px at 10% -10%, var(--sr-mk-sky-wash) 0, rgba(235, 242, 249, 0) 60%),
    radial-gradient(900px 520px at 100% 20%, var(--sr-mk-violet-wash) 0, rgba(233, 238, 247, 0) 55%),
    var(--sr-white);
}
@media (min-width: 960px) {
  .lp-hero {
    padding: var(--sr-space-16) 0 88px;
  }
}
.lp-blob {
  position: absolute;
  border-radius: 50%;
  filter: blur(60px);
  opacity: 0.4;
  pointer-events: none;
  animation: lp-drift 14s ease-in-out infinite;
}
.lp-blob-one {
  width: 380px;
  height: 380px;
  top: -120px;
  right: 8%;
  background: #c0d0ee;
}
.lp-blob-two {
  width: 300px;
  height: 300px;
  bottom: -120px;
  left: 4%;
  background: #c0d0ee;
  animation-delay: -6s;
}
.lp-hero-grid {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--sr-space-12);
  align-items: center;
}
@media (min-width: 960px) {
  .lp-hero-grid {
    grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
  }
}
.lp-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--sr-space-2);
  padding: 6px var(--sr-space-3);
  border: 1px solid rgba(65, 118, 230, 0.18);
  border-radius: var(--sr-radius-sm);
  background: var(--sr-white);
  color: var(--sr-mk-blue);
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-medium);
}
.lp-title {
  margin: var(--sr-space-6) 0 var(--sr-space-5);
  color: var(--sr-mk-ink);
  font-family: var(--sr-font-display);
  font-size: var(--sr-mk-text-display);
  font-weight: 400;
  line-height: 1.12;
  letter-spacing: -0.02em;
}
.lp-gradient-text {
  background: var(--sr-mk-gradient);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.lp-lead {
  max-width: 640px;
  margin-bottom: var(--sr-space-8);
  color: var(--sr-mk-muted);
  font-size: var(--sr-mk-text-lead);
  line-height: 1.6;
}
.lp-cta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sr-space-4);
}
@media (max-width: 575.98px) {
  .lp-cta .lp-btn {
    flex: 1 1 100%;
  }
}
.lp-points {
  display: flex;
  flex-wrap: wrap;
  margin: var(--sr-space-6) 0 0;
  padding: 0;
  list-style: none;
}
.lp-points li {
  display: inline-flex;
  align-items: center;
  gap: var(--sr-space-2);
  margin: var(--sr-space-1) var(--sr-space-5) var(--sr-space-1) 0;
  color: var(--sr-mk-body);
  font-size: var(--sr-text-base);
}
.lp-points .app-icon {
  flex: none;
  color: var(--sr-success);
}

/* ---- Board mock ---- */
.lp-shell {
  width: 100%;
  max-width: 520px;
  margin: 0 auto;
}
.lp-board-card {
  overflow: hidden;
  border: 1px solid var(--sr-mk-line);
  border-radius: 16px;
  background: var(--sr-white);
  box-shadow: var(--sr-mk-shadow-card);
}
/* macOS-style window bar */
.lp-board-head {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
  padding: var(--sr-space-3) var(--sr-space-4);
  border-bottom: 1px solid var(--sr-mk-line);
  background: var(--sr-gray-50);
}
.lp-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
}
.lp-dot.is-red {
  background: var(--sr-mk-dot-red);
}
.lp-dot.is-yellow {
  background: var(--sr-mk-dot-yellow);
}
.lp-dot.is-green {
  background: var(--sr-mk-dot-green);
}
.lp-board-title {
  margin-left: var(--sr-space-3);
  color: var(--sr-mk-muted);
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-medium);
}
.lp-board {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--sr-space-3);
  min-height: 360px;
  padding: var(--sr-space-4);
  background: var(--sr-mk-tint);
}
@media (max-width: 479.98px) {
  .lp-board {
    grid-template-columns: repeat(3, minmax(136px, 1fr));
    overflow-x: auto;
  }
}
.lp-col {
  display: flex;
  flex-direction: column;
  gap: var(--sr-space-2);
  min-width: 0;
}
.lp-col-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sr-space-1);
  margin-bottom: var(--sr-space-1);
}
.lp-count {
  color: var(--sr-mk-muted);
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-medium);
}
.lp-card {
  padding: 10px var(--sr-space-3);
  border-radius: 10px;
  background: var(--sr-white);
  box-shadow: 0 1px 0.5px rgba(11, 20, 26, 0.13);
  animation: lp-rise 450ms var(--sr-ease) both;
}
.lp-code {
  font-family: var(--sr-font-mono);
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-medium);
  color: var(--sr-mk-blue);
}
.lp-card-name {
  margin: 2px 0 6px;
  color: #111b21;
  font-size: var(--sr-text-sm);
  line-height: 1.35;
}
.lp-chip {
  display: inline-flex;
  margin-bottom: 6px;
  padding: 2px 6px;
  border-radius: 6px;
  background: var(--sr-mk-chip);
  color: var(--sr-mk-blue);
  font-size: 11px;
  font-weight: var(--sr-weight-medium);
}
.lp-card-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--sr-mk-muted);
  font-size: var(--sr-text-xs);
}
.lp-avatar {
  display: inline-grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--sr-mk-chip);
  color: var(--sr-mk-blue);
  font-size: 9px;
  font-weight: var(--sr-weight-medium);
}
.lp-caption {
  margin-top: var(--sr-space-4);
  color: var(--sr-mk-muted);
  font-size: var(--sr-text-sm);
  text-align: center;
}

/* ---- Sections ---- */
.lp-section {
  padding: var(--sr-space-16) 0;
  scroll-margin-top: 72px;
}
@media (min-width: 960px) {
  .lp-section {
    padding: var(--sr-space-24) 0;
  }
}
.lp-band {
  background: var(--sr-mk-tint);
}
.lp-media-band {
  background: var(--sr-mk-tint);
}
.lp-section-head {
  max-width: 720px;
  margin: 0 auto var(--sr-space-12);
  text-align: center;
}
.lp-section-head .lp-section-text {
  margin: 0 auto;
}
.lp-eyebrow {
  color: var(--sr-mk-blue);
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-medium);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.lp-section-title {
  margin: var(--sr-space-3) 0 var(--sr-space-4);
  color: var(--sr-mk-ink);
  font-family: var(--sr-font-display);
  font-size: var(--sr-mk-text-section);
  font-weight: 400;
  line-height: 1.2;
  letter-spacing: -0.01em;
}
.lp-section-text {
  max-width: 720px;
  margin: 0;
  color: var(--sr-mk-muted);
  font-size: 1.05rem;
  line-height: 1.6;
}
.lp-card-title {
  margin: var(--sr-space-4) 0 var(--sr-space-2);
  color: var(--sr-mk-ink);
  font-size: 1.1rem;
  font-weight: var(--sr-weight-medium);
  line-height: 1.3;
}
.lp-card-text {
  margin: 0;
  color: var(--sr-mk-muted);
  font-size: 0.95rem;
  line-height: 1.55;
}

/* Features */
.lp-features {
  display: grid;
  gap: var(--sr-space-4);
}
@media (min-width: 600px) {
  .lp-features {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (min-width: 960px) {
  .lp-features {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
.lp-feature {
  padding: var(--sr-space-6);
  border: 1px solid var(--sr-mk-line);
  border-radius: 16px;
  background: var(--sr-white);
}
.lp-lift {
  transition: transform 0.25s ease, box-shadow 0.25s ease;
}
.lp-lift:hover {
  transform: translateY(-4px);
  box-shadow: var(--sr-mk-shadow-lift);
}
.lp-icon-tile {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: linear-gradient(135deg, var(--sr-mk-sky-wash), var(--sr-mk-violet-wash));
  color: var(--sr-mk-blue);
}
.lp-icon-tile.is-green {
  background: var(--sr-success-bg);
  color: var(--sr-success);
}

/* How it works */
.lp-how {
  display: grid;
  gap: var(--sr-space-4);
  margin: 0;
  padding: 0;
  list-style: none;
}
@media (min-width: 768px) {
  .lp-how {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
.lp-how-step {
  padding: var(--sr-space-5);
  border: 1px solid var(--sr-mk-line);
  border-radius: 16px;
  background: var(--sr-white);
}
.lp-how-num {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--sr-mk-gradient);
  color: var(--sr-white);
  font-weight: var(--sr-weight-medium);
}
.lp-how-step .lp-card-title {
  margin-top: var(--sr-space-3);
}

/* Safe by design */
.lp-safe {
  display: grid;
  gap: var(--sr-space-8) var(--sr-space-12);
}
@media (min-width: 768px) {
  .lp-safe {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.lp-safe-item {
  display: flex;
  align-items: flex-start;
  gap: var(--sr-space-4);
}
.lp-safe-item .lp-card-title {
  margin-top: var(--sr-space-1);
}

/* API */
.lp-split {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--sr-space-12);
  align-items: center;
}
@media (min-width: 960px) {
  .lp-split {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.lp-code-card {
  overflow: hidden;
  border-radius: 16px;
  background: var(--sr-mk-ink);
  box-shadow: var(--sr-mk-shadow-card);
}
.lp-code-label {
  padding: var(--sr-space-3) var(--sr-space-5);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  color: #a9c2f7;
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-medium);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.lp-code-card pre {
  margin: 0;
  padding: var(--sr-space-5);
  overflow-x: auto;
}
.lp-code-card code {
  padding: 0;
  background: none;
  color: #e6ecf8;
  font-size: var(--sr-text-sm);
  line-height: 1.7;
}

/* FAQ */
.lp-faq {
  margin-bottom: var(--sr-space-3);
  border: 1px solid var(--sr-mk-line);
  border-radius: 12px;
  background: var(--sr-white);
}
.lp-faq summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sr-space-4);
  padding: var(--sr-space-5) var(--sr-space-6);
  color: var(--sr-mk-ink);
  font-size: var(--sr-text-md);
  font-weight: var(--sr-weight-medium);
  list-style: none;
  cursor: pointer;
}
.lp-faq summary::-webkit-details-marker {
  display: none;
}
.lp-faq summary:focus-visible {
  outline: 2px solid var(--sr-mk-blue);
  outline-offset: -2px;
  border-radius: 12px;
}
.lp-faq-chevron {
  flex: none;
  color: var(--sr-mk-muted);
  transition: transform var(--sr-duration) var(--sr-ease);
}
.lp-faq[open] .lp-faq-chevron {
  transform: rotate(180deg);
}
.lp-faq p {
  margin: 0;
  padding: 0 var(--sr-space-6) var(--sr-space-5);
  color: var(--sr-mk-muted);
  font-size: 0.95rem;
  line-height: 1.6;
}

/* Contact */
.lp-final-wrap {
  padding-top: var(--sr-space-16);
  padding-bottom: var(--sr-space-16);
  scroll-margin-top: 72px;
}
.lp-final {
  padding: var(--sr-space-8) var(--sr-space-6);
  border-radius: 24px;
  background: linear-gradient(120deg, var(--sr-mk-sky) 0, var(--sr-mk-blue) 45%, var(--sr-mk-violet) 100%);
  background-size: 200% 200%;
  box-shadow: 0 24px 48px rgba(65, 118, 230, 0.28);
  color: var(--sr-white);
  text-align: center;
  animation: lp-shimmer 10s ease infinite;
}
@media (min-width: 768px) {
  .lp-final {
    padding: 56px;
  }
}
.lp-final h2 {
  margin-bottom: var(--sr-space-4);
  color: var(--sr-white);
  font-family: var(--sr-font-display);
  font-size: clamp(1.5rem, 4vw, 3rem);
  font-weight: 400;
}
.lp-final-sub,
.lp-final-mail {
  max-width: 640px;
  margin-left: auto;
  margin-right: auto;
  opacity: 0.95;
}
.lp-final-sub {
  margin-bottom: var(--sr-space-2);
  font-size: var(--sr-mk-text-lead);
}
.lp-final-mail {
  margin-bottom: var(--sr-space-8);
  font-size: var(--sr-text-md);
}
.lp-final-mail a {
  color: var(--sr-white);
  font-weight: var(--sr-weight-medium);
  text-decoration: underline;
}

/* Footer */
.lp-footer {
  padding: var(--sr-space-8) 0;
  border-top: 1px solid var(--sr-mk-line);
}
.lp-footer-inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--sr-space-6);
}
.lp-footer-logo {
  display: block;
  height: 32px;
  width: auto;
  margin-bottom: var(--sr-space-1);
}
.lp-footer-tagline,
.lp-footer-copy {
  color: var(--sr-mk-muted);
  font-size: var(--sr-text-xs);
}
.lp-footer-mail {
  display: inline-flex;
  align-items: center;
  gap: var(--sr-space-1);
  margin-top: var(--sr-space-2);
  color: var(--sr-mk-blue);
  font-size: var(--sr-text-base);
  font-weight: var(--sr-weight-medium);
}
.lp-footer-links {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sr-space-1) var(--sr-space-5);
}
.lp-footer-links a {
  color: var(--sr-mk-muted);
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-regular);
}
.lp-footer-links a:hover {
  color: var(--sr-mk-blue);
  text-decoration: none;
}
.lp-footer-copy {
  margin-top: var(--sr-space-4);
}

/* Scroll reveal (v-reveal) */
.lp-reveal {
  opacity: 0;
  transform: translateY(18px);
  transition: opacity 0.6s ease, transform 0.6s ease;
}
.lp-reveal.lp-reveal-in {
  opacity: 1;
  transform: none;
}

@keyframes lp-rise {
  from {
    opacity: 0;
    transform: translateY(10px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes lp-drift {
  0%,
  100% {
    transform: translate(0) scale(1);
  }
  50% {
    transform: translate(20px, -20px) scale(1.05);
  }
}
@keyframes lp-shimmer {
  0%,
  100% {
    background-position: 0 50%;
  }
  50% {
    background-position: 100% 50%;
  }
}
@media (prefers-reduced-motion: reduce) {
  .lp-blob,
  .lp-final {
    animation: none;
  }
  .lp-lift,
  .lp-btn {
    transition: none;
  }
}
</style>
