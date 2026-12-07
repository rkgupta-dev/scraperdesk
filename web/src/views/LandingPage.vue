<template>
  <div class="landing">
    <header class="lp-nav">
      <div class="lp-container lp-nav-inner">
        <router-link to="/" class="lp-brand" aria-label="scraperDesk home">
          <img :src="logo" alt="scraperDesk" />
        </router-link>
        <nav class="lp-links" aria-label="Sections">
          <a href="#features">Features</a>
          <a href="#how">How it works</a>
          <a href="#tenants">Multi-org</a>
          <a href="#api">API</a>
        </nav>
        <router-link to="/login" class="lp-btn lp-btn-brand lp-btn-sm">
          <app-icon name="log-in" :size="18" />Sign in
        </router-link>
      </div>
    </header>

    <main>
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
              <router-link to="/login" class="lp-btn lp-btn-brand lp-btn-lg">
                <app-icon name="log-in" :size="20" />Sign in to your desk
              </router-link>
              <a href="#features" class="lp-btn lp-btn-outline lp-btn-lg">See what it does</a>
            </div>
            <ul class="lp-points">
              <li><app-icon name="circle-check" :size="18" />One open SR per mobile per funnel</li>
              <li><app-icon name="circle-check" :size="18" />Every change in the activity log</li>
              <li><app-icon name="circle-check" :size="18" />Each org's data kept apart</li>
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
          <div class="lp-section-head">
            <span class="lp-eyebrow">What it does</span>
            <h2 class="lp-section-title">Everything a service desk needs, nothing it doesn't</h2>
            <p class="lp-section-text">
              Built from a production ticketing workflow and trimmed to what support teams use
              every day.
            </p>
          </div>
          <div class="lp-features">
            <article v-for="f in features" :key="f.title" class="lp-feature lp-lift">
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
          <div class="lp-section-head">
            <span class="lp-eyebrow">How it works</span>
            <h2 class="lp-section-title">From first call to resolved in three steps</h2>
          </div>
          <ol class="lp-how">
            <li v-for="(step, i) in steps" :key="step.title" class="lp-how-step">
              <span class="lp-how-num">{{ i + 1 }}</span>
              <h3 class="lp-card-title">{{ step.title }}</h3>
              <p class="lp-card-text">{{ step.text }}</p>
            </li>
          </ol>
        </div>
      </section>

      <!-- Multi-org -->
      <section id="tenants" class="lp-section">
        <div class="lp-container lp-split">
          <div>
            <span class="lp-eyebrow">Multi-org</span>
            <h2 class="lp-section-title">One install. Every client, kept apart.</h2>
            <p class="lp-section-text">
              Each organization gets its own agents, funnels, SR codes, timezone and brand
              colour. Super admins switch between orgs, and nobody else ever sees another
              org's data.
            </p>
            <ul class="lp-check-list">
              <li v-for="item in tenantPoints" :key="item">
                <app-icon name="circle-check" :size="18" />{{ item }}
              </li>
            </ul>
          </div>
          <div class="lp-orgs" aria-hidden="true">
            <div v-for="org in orgs" :key="org.name" class="lp-org">
              <span class="lp-org-swatch" :style="{ background: org.color }">
                <app-icon name="building-2" :size="18" />
              </span>
              <div class="lp-org-body">
                <div class="lp-org-name">{{ org.name }}</div>
                <div class="lp-org-meta">{{ org.meta }}</div>
              </div>
              <span class="lp-code">{{ org.code }}</span>
            </div>
          </div>
        </div>
      </section>

      <!-- API -->
      <section id="api" class="lp-section lp-media-band">
        <div class="lp-container lp-split">
          <div>
            <span class="lp-eyebrow">API clients</span>
            <h2 class="lp-section-title">Plug in your website, bot or reports</h2>
            <p class="lp-section-text">
              Admins create API clients with only the permissions they need. Changes made with a
              key are logged under the client's name, and keys can be revoked any time.
            </p>
          </div>
          <div class="lp-code-card" aria-label="Example API request">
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

      <!-- Final CTA -->
      <section class="lp-container lp-final-wrap">
        <div class="lp-final">
          <h2>Ready to clear the queue?</h2>
          <p>Sign in with your work email or username. Your organization is found for you.</p>
          <router-link to="/login" class="lp-btn lp-btn-white lp-btn-lg">
            <app-icon name="log-in" :size="20" />Sign in
          </router-link>
        </div>
      </section>
    </main>

    <footer class="lp-footer">
      <div class="lp-container lp-footer-inner">
        <img :src="logo" alt="scraperDesk" class="lp-footer-logo" />
        <span class="lp-org-meta">© {{ year }} scraperDesk · Ticketing System Management</span>
      </div>
    </footer>
  </div>
</template>

<script>
import logo from "@/assets/brand/logo.png";
import StageChip from "@/components/StageChip.vue";

// Illustrative content only: the mock board and org cards aren't live data.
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

export default {
  name: "LandingPage",
  components: { StageChip },
  data() {
    return {
      logo,
      year: new Date().getFullYear(),
      board: BOARD,
      features: [
        { icon: "funnel", title: "Funnels & dispositions", text: "Separate queues for each kind of request, each with its own ordered dispositions, colours and outcomes." },
        { icon: "alarm-clock", title: "SLAs & follow-ups", text: "Funnel SLAs set due times automatically. Dispositions can require a follow-up, and agents see what's due today." },
        { icon: "users", title: "Assignment that just works", text: "Unassigned SRs go to whoever acts on them first. Admins can reassign at any time." },
        { icon: "history", title: "Complete activity trail", text: "Every creation, disposition, comment, reassignment and follow-up is logged with who did it and when." },
        { icon: "chart-column", title: "Analytics & CSV export", text: "Volumes, resolution trends, disposition flow and agent workload, for any period or funnel." },
        { icon: "key-round", title: "API clients", text: "Let your website, bot or reporting stack create and read SRs with scoped, revocable keys." },
      ],
      steps: [
        { title: "Capture the request", text: "Log an SR with the contact's mobile. Duplicates in the same funnel are caught before they're created." },
        { title: "Work it through", text: "Apply dispositions as the case moves. Add reasons, comments and follow-ups where your process requires them." },
        { title: "Resolve and learn", text: "Closing dispositions resolve the SR. Analytics show what's slowing your team down." },
      ],
      tenantPoints: [
        "Per-org SR code prefix and counter",
        "Per-org timezone for \"today\", follow-ups and reports",
        "Per-org brand colour and logo",
        "Default dispositions per org",
      ],
      orgs: [
        { name: "Demo Rentals", meta: "3 funnels · IST", code: "SR000128", color: "#1e38f4" },
        { name: "Northwind Logistics", meta: "1 funnel · UTC+04:00", code: "NW000042", color: "#0e7c86" },
        { name: "Your next client", meta: "Set up in under a minute", code: "XY000001", color: "#5d24eb" },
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

/* ---- Buttons ---- */
.lp-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--sr-space-2);
  border: 1px solid transparent;
  border-radius: var(--sr-radius-sm);
  font-weight: var(--sr-weight-bold);
  white-space: nowrap;
  transition: transform var(--sr-duration) var(--sr-ease), box-shadow var(--sr-duration) var(--sr-ease),
    background-color var(--sr-duration) var(--sr-ease);
}
.lp-btn:hover {
  text-decoration: none;
  transform: translateY(-1px);
}
.lp-btn:focus-visible {
  outline: 2px solid var(--sr-mk-blue);
  outline-offset: 2px;
}
.lp-btn-sm {
  height: 44px;
  padding: 0 var(--sr-space-5);
  font-size: var(--sr-text-md);
}
.lp-btn-lg {
  height: 56px;
  padding: 0 var(--sr-space-6);
  font-size: 1.1rem;
}
.lp-btn-brand {
  background: var(--sr-mk-gradient);
  color: var(--sr-white);
  box-shadow: var(--sr-mk-shadow-cta);
}
.lp-btn-brand:hover {
  color: var(--sr-white);
}
.lp-btn-outline {
  background: var(--sr-white);
  border: 2px solid var(--sr-mk-blue);
  color: var(--sr-mk-blue);
}
.lp-btn-outline:hover {
  color: var(--sr-mk-blue);
  background: var(--sr-mk-tint);
}
.lp-btn-white {
  background: var(--sr-white);
  color: var(--sr-mk-blue);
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
  gap: var(--sr-space-8);
  height: 72px;
}
.lp-brand img {
  display: block;
  height: 34px;
  width: auto;
}
.lp-links {
  display: none;
  gap: var(--sr-space-8);
  margin-left: auto;
}
.lp-links a {
  color: var(--sr-mk-ink);
  font-size: var(--sr-text-md);
  font-weight: var(--sr-weight-semibold);
}
.lp-links a:hover {
  color: var(--sr-mk-blue);
  text-decoration: none;
}
.lp-nav-inner > .lp-btn {
  margin-left: auto;
}
@media (min-width: 900px) {
  .lp-links {
    display: flex;
  }
  .lp-nav-inner > .lp-btn {
    margin-left: 0;
  }
}

/* ---- Hero ---- */
.lp-hero {
  position: relative;
  overflow: hidden;
  padding: var(--sr-space-6) 0 var(--sr-space-12);
  background:
    radial-gradient(1200px 520px at 10% -10%, var(--sr-mk-sky-wash) 0, rgba(230, 241, 255, 0) 60%),
    radial-gradient(900px 520px at 100% 20%, var(--sr-mk-violet-wash) 0, rgba(239, 231, 255, 0) 55%),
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
  background: #b9d6ff;
}
.lp-blob-two {
  width: 300px;
  height: 300px;
  bottom: -120px;
  left: 4%;
  background: #d9c8ff;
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
  border: 1px solid rgba(30, 56, 244, 0.18);
  border-radius: var(--sr-radius-sm);
  background: var(--sr-white);
  color: var(--sr-mk-blue);
  font-size: var(--sr-text-sm);
  font-weight: var(--sr-weight-bold);
}
.lp-title {
  margin: var(--sr-space-6) 0 var(--sr-space-5);
  color: var(--sr-mk-ink);
  font-size: var(--sr-mk-text-display);
  font-weight: var(--sr-weight-bold);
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
  color: #3d4152;
  font-size: var(--sr-text-base);
}
.lp-points .app-icon,
.lp-check-list .app-icon {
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
  font-weight: var(--sr-weight-bold);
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
  font-weight: var(--sr-weight-bold);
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
  font-weight: var(--sr-weight-bold);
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
  font-weight: var(--sr-weight-extrabold);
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
  background: linear-gradient(120deg, #f4f8ff, #f7f2ff);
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
  font-weight: var(--sr-weight-extrabold);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.lp-section-title {
  margin: var(--sr-space-3) 0 var(--sr-space-4);
  color: var(--sr-mk-ink);
  font-size: var(--sr-mk-text-section);
  font-weight: var(--sr-weight-bold);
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
  font-weight: var(--sr-weight-semibold);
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
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: linear-gradient(135deg, var(--sr-mk-sky-wash), var(--sr-mk-violet-wash));
  color: var(--sr-mk-blue);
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
  font-weight: var(--sr-weight-extrabold);
}
.lp-how-step .lp-card-title {
  margin-top: var(--sr-space-3);
}

/* Multi-org + API */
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
.lp-check-list {
  margin: var(--sr-space-6) 0 0;
  padding: 0;
  list-style: none;
}
.lp-check-list li {
  display: flex;
  align-items: center;
  gap: var(--sr-space-2);
  margin-bottom: var(--sr-space-2);
  color: var(--sr-mk-body);
  font-size: 0.95rem;
}
.lp-orgs {
  display: flex;
  flex-direction: column;
  gap: var(--sr-space-3);
}
.lp-org {
  display: flex;
  align-items: center;
  gap: var(--sr-space-4);
  padding: var(--sr-space-4) var(--sr-space-5);
  border: 1px solid var(--sr-mk-line);
  border-radius: 16px;
  background: var(--sr-white);
  box-shadow: var(--sr-mk-shadow-card);
}
.lp-org:nth-child(2) {
  margin-left: var(--sr-space-6);
}
.lp-org:nth-child(3) {
  margin-left: var(--sr-space-12);
  border: 1px dashed var(--sr-border-strong);
  box-shadow: none;
}
@media (max-width: 575.98px) {
  .lp-org:nth-child(n) {
    margin-left: 0;
  }
}
.lp-org-swatch {
  display: grid;
  place-items: center;
  flex: none;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  color: var(--sr-white);
}
.lp-org-body {
  flex: 1;
  min-width: 0;
}
.lp-org-name {
  font-weight: var(--sr-weight-bold);
}
.lp-org-meta {
  color: var(--sr-mk-muted);
  font-size: var(--sr-text-sm);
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
  color: #b9c3ff;
  font-size: var(--sr-text-xs);
  font-weight: var(--sr-weight-extrabold);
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
  color: #e6ebff;
  font-size: var(--sr-text-sm);
  line-height: 1.7;
}

/* Final CTA */
.lp-final-wrap {
  padding-top: var(--sr-space-16);
  padding-bottom: var(--sr-space-16);
}
.lp-final {
  padding: var(--sr-space-12) var(--sr-space-6);
  border-radius: 24px;
  background: linear-gradient(120deg, var(--sr-mk-sky) 0, var(--sr-mk-blue) 45%, var(--sr-mk-violet) 100%);
  background-size: 200% 200%;
  box-shadow: 0 24px 48px rgba(30, 56, 244, 0.28);
  color: var(--sr-white);
  text-align: center;
  animation: lp-shimmer 10s ease infinite;
}
@media (min-width: 768px) {
  .lp-final {
    padding: var(--sr-space-16);
  }
}
.lp-final h2 {
  color: var(--sr-white);
  font-size: var(--sr-mk-text-section);
  font-weight: var(--sr-weight-bold);
}
.lp-final p {
  max-width: 640px;
  margin: var(--sr-space-3) auto var(--sr-space-8);
  font-size: var(--sr-mk-text-lead);
  opacity: 0.95;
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
  gap: var(--sr-space-3);
}
.lp-footer-logo {
  height: 26px;
  width: auto;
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
