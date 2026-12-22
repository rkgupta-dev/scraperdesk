# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

**scraperDesk Ticketing System Management**: a multi-tenant service-request (SR) / customer CRM desk, extracted from outreach's Ticket 2.0 ("Service" section): one install serves many client organizations. It's sold as part of **ScraperAI** (whose AI agent handles customers on WhatsApp, calls and web chat and can raise SRs here through an API client) and also works on its own (teams create and work SRs by hand). README's opening is the product description; keep its "Roadmap (not built yet)" honest. Two independent npm projects, no root package.json, no test suite:

- `api/` — Node ≥18 + Express, plain CommonJS, port 3002. Mimics glacier's `/api/crm` routes and JSON shapes (service tickets only).
- `web/` — Vue 2.7 + BootstrapVue + Vuex 3 + vue-router 3 (Vue CLI 5), port 8080. Same stack as outreach.

`README.md` has the full API route table, domain model and seeded logins (super admin SUPER001/super123; orgs `demo` and `northwind`, each with ADMIN001/admin123 and AGENT001/agent123). Read it before changing routes or the model.

## Commands

```
cd api && npm run dev      # node --watch src/server.js → http://localhost:3002/api
cd api && npm run reset    # delete data/db.json (or empty the MySQL tables) and reseed
cd api && npm run superadmin -- <employeeId> <password> [name]   # create a super admin, or reset its password
cd web && npm run serve    # http://localhost:8080
cd web && npm run build
cd web && npm run lint     # eslint (plugin:vue/essential + eslint:recommended); the API has no linter
cd api && npm test         # node --test: tenant isolation for every id-taking route, SLA maths, helpdesk rules
```

Env vars (`api/.env.example`, `web/.env.example`) are **not** loaded from `.env` by anything. Set them in the shell. `JWT_SECRET` is required when `NODE_ENV=production`.

## Compatibility constraint

The paths and response shapes deliberately match glacier (backend) and outreach's `src/services/crmTickets.js` (frontend), including odd-looking names such as `/profile/agent/v2/login`, `/outreach/user/loggedin/info`, `/outreach/agents` and the login response `{ userData: { ...agent, token } }`. Don't rename routes or reshape responses (additive fields like `org` are fine). The goal is that either side can be swapped for the outreach/glacier one. The terminology also maps across both: **funnel = `pipeline`** (`kind: "service"`), **disposition = `stage`**, **SR = `ticket`**.

## Multi-tenancy (read this before touching any route)

- Every agent, pipeline, stage and ticket has an `orgId`. Activities are scoped through their ticket. Org settings are `codePrefix`, `utcOffsetMinutes`, `brandColor`, `logoUrl`, `iconUrl`, `logoShape`, `defaultDispositions` and a per-org `ticketSeq`.
- `auth.requireAuth` sets `req.agent` and `req.org`. For `AGENT` and `ADMIN`, `req.org` is the agent's own org. For `SUPER_ADMIN` (orgId null), it's the org named in the `X-Org-Id` header, or null. Org-scoped routers add `requireOrg`. `requireAdmin` also lets `SUPER_ADMIN` through.
- **Every query must be org-scoped.** Use the helpers in `model.js` (`orgTickets`, `orgAgents`, `orgPipelines`, `findTicket(orgId, code)`, `findPipeline(orgId, …)`, `findStage(orgId, id)`, `findOrgAgent`). Don't use bare `db().tickets.find(...)` from a route. `findAgent` is global on purpose, so activity logs can name a super admin.
- SR codes are `org.codePrefix` plus a per-org counter (`nextTicketCode`). They're unique only within an org, which is why `findTicket` takes an orgId.
- "Today" and day boundaries come from `endOfToday(org)` and `startOfDay(org, ymd)`, a fixed UTC offset with no DST. Don't hard-code IST.
- API clients (`db().apiClients`, `routes/apiClients.js`) authenticate with an `srk_` key (Bearer or `X-Api-Key`). `requireAuth` gives them a stand-in `req.agent` (`id: null`, role `API_CLIENT`) plus `req.apiClient`. Access is **deny-by-default** through `API_CLIENT_ROUTES` in `auth.js`: any new route an API client should reach must be added there with its scope. Log activities with `...actor(req)` rather than `agentId: req.agent.id`, and never treat `req.agent.id` as a real agent when `req.apiClient` is set (for example `"me"` or auto-assign).
- One person can be in several orgs: one agent row per org, same email login (`services/accounts.js`, `routes/accounts.js`; the model follows scraperAI's). A username stays unique across orgs (`loginTaken`). Sign-in answers `{ userData }`, or `{ choose, selectionToken, accounts }` when it opens several. **Only offer accounts the sign-in proved** (password matched, or Google's verified email / linked `googleSub`; the proof is in the JWT as `alts` or `google`), never by email alone: any org's admin can add any email with a password they know. `passwordHash` can be null (Google only). `agent.identityId` is scraperAI's user id, not Google's. The API calls a login `employeeId` (glacier compatibility: never rename the field); everywhere people see it, it's **"Email or username"** ("Login" as a table column), never "Employee ID". A login that is an email is also filled in as the agent's email when none is given. The login API still accepts an optional `org` (slug) for compatibility.
- `db.js` `migrate()` converts pre-tenant data into a `default` org on load. If you add a required field, add its backfill there.

## API architecture (`api/src`)

- `routes/orgs.js` holds the org routes: the public branding endpoint for the login page, `/orgs/current` for org admins, and org CRUD for super admins. Org creation also creates the first admin and a "General" funnel.
- `db.js` is the whole persistence layer. The dataset is one in-memory object (`db()`), loaded by `await init()` (server.js and the scripts call it before anything else) from `data/db.json` (or `DB_FILE`), or from MySQL when `SQL_HOST` is set (`store/mysql.js`). Routes mutate it **directly** and then must call `save()`: with the file it writes atomically through a tmp file and rename; with MySQL it writes the rows that changed since the last write (one transaction, one write at a time, retried until it works) and returns a promise scripts `await`. Forgetting `save()` means the change is lost on restart. A script must `await close()` (finishes the writes, closes the pool) before it exits. IDs come from `nextId(table)` (counters in `data.seq`, table `id_sequences`). This is single-process only.
- MySQL tables (`store/mysql.js` `TABLES`): a new field on a model needs a column there (`[field, type]`); until then it's kept in the row's `extra` JSON column, so nothing is lost. A new collection needs a `TABLES` entry, or it isn't saved at all.
- If `db.json` is missing (or the MySQL database is empty and there's no `DB_FILE` to import), `db.js` calls `seed.js` lazily. That avoids a circular require (`seed → auth → db`). `data/` is gitignored.
- `model.js` holds the shared lookups (`findTicket`, `findPipeline` by id or slug, `stagesOf`, `entryStage`), the serializers that expand foreign keys into `{id,name}` refs (`serializeTicket`, `serializePipeline` with open counts) and `logActivity`. Responses should always go through these serializers. Agents go through `auth.publicAgent` so the password hash is never sent.
- `auth.js` handles scrypt password hashes, JWT, `requireAuth` (re-checks that the agent is still active on every request and sets `req.agent`) and `requireAdmin`.
- `routes/{orgs,agents,pipelines,tickets}.js` are each mounted at `/api`. Errors are always `{ message }` with a human-readable string, which the web app shows as a toast.

Domain rules enforced in `routes/tickets.js`:

- A stage's `outcome` (`open | won | lost | closed`) is copied onto the ticket. Any outcome other than `open` closes the SR, and moving back to an open stage reopens it. Stages can require a reason and/or a follow-up time.
- There can be only one active SR (`isActive`: open disposition, not solved or closed) per normalized mobile per funnel, or per email for an SR with no mobile (an SR needs one of the two). A second returns 409 with the existing code. Mobile numbers are normalized by stripping non-digits and a leading `91`.
- Applying a disposition to an unassigned SR assigns it to the acting agent, unless that agent is a super admin.
- Every change appends an activity (`created`, `stage_changed`, `reopened`, `assigned`, `comment`, `follow_up_set`, `follow_up_done`, `updated`, plus the helpdesk's `status_changed`, `priority_changed`, `reply_sent`, `message_in`, `note`, `sla_breached`, `merged`, `csat`…), `internal` or `public` (`visibility`).
- "Today" and day boundaries use the org's UTC offset, and the web side uses the same offset.
- Dispositions belong to one funnel (`stage.pipelineId`); funnels never share them. New funnels get `copyFrom`'s dispositions, or `BLANK_DISPOSITIONS` with `blank: true`, else `orgDispositions(org)`: the org's `defaultDispositions`, else `DEFAULT_DISPOSITIONS`. The seed gives each demo funnel its own set (`FUNNEL_DISPOSITIONS` in `seed.js`). A stage can't be deleted while SRs sit in it, or if that would leave the funnel with no open stage.

## Helpdesk (PRD "scraperDesk helpdesk": tickets, SLAs, agent seats)

- **Status is separate from the disposition.** `ticket.status` is `new | open | pending | on_hold | solved | closed`; `outcome` stays the disposition's. A closing disposition solves the SR, an open one after a close reopens it (`desk.syncStatusWithStage`). "Being worked" is `model.isActive(t)` (open outcome and not solved/closed): use it, not `outcome === "open"`, for helpdesk logic (duplicates, SLAs, queues). Glacier's `outcome` filter keeps its meaning. Closed is final: a customer reply makes a follow-up SR (`followUpOf`).
- **Shared lifecycle lives in `api/src/services/`**: `desk.js` (setStatus, createTicket, afterCreate, customerMessage, releaseAgentTickets), `sla.js` (business-hours maths, policy matching, pause by `pausedMinutes`), `routing.js` (teams, round robin, least loaded, capacity, skills), `rbac.js` (permissions, built-in roles, `requirePerm`, `canSeeTicket`, seats), `automations.js` (triggers, time rules, actions shared with macros), `replies.js`, `scraperai.js` (the adapter), `events.js` (event log in/out, HMAC signing, delivery), `notify.js`, `realtime.js` (SSE hub, viewers), `ai.js` (Claude via `@anthropic-ai/sdk`), `sweeper.js` (once a minute, started by server.js). Routes: `ticketActions.js` (status, replies, notes, bulk, merge…), `desk.js` (settings collections via a small `crud()`), `reports.js`, `integrations.js` (no-login endpoints: scraperAI events, inbound email, one login, rating page).
- **Permissions are enforced on the API.** New SR routes use `loadTicket(req, res)` (org scope plus `canSeeTicket`) and `requirePerm(...)`; serialize with `out(req, t)` so contacts are masked without `customer:contact`. `agent.role` stays `ADMIN/AGENT` for glacier, derived from `roleId` (ADMIN when the role has `"*"`). Light seats never reply.
- **Every new collection** goes in `HELPDESK_COLLECTIONS` (db.js migrate) and `TABLES` (store/mysql.js); every new field gets a backfill in `migrateHelpdesk`. `seedHelpdesk()` (seed.js) adds the demo's teams, hours, SLAs, macros and automations after migrate.
- `api/src/app.js` is the Express app (tests load it); `server.js` only inits, listens and starts the sweeper.
- The scraperAI contract (what the desk calls, the signed events both ways, one login, and what scraperAI still has to build) is `docs/scraperai-link.md`. Keep it in step with `services/scraperai.js` and `routes/integrations.js`.
- Web: helpdesk components are in `components/desk/` (ReplyBox, ConversationPanel, CustomerPanel, StatusBadge, SlaChip, NotificationsMenu); settings pages in `views/desk/`; `services/live.js` is the SSE client (`onLive(type, fn)`). `deskState`/`can(perm)`/`loadDesk()` in srTickets.js hold the agent's permissions and the org's teams; routes with `meta.perm` wait for them. Gate UI with `can()`, never with `isAdmin` alone.

## Web architecture (`web/src`)

- `services/axios.js` exports the shared `HTTP` instance. Its base URL is `VUE_APP_API_URL`, otherwise `http://localhost:3002/api` on localhost, otherwise same-origin `/api`. A response interceptor toasts every error's `message` unless the request config passes `{ suppressErrorToast: true }`, which is the outreach convention.
- `main.js` adds a second interceptor: any 401 logs the user out and redirects to `/login?redirect=…`. The app mounts only after `store.dispatch("initializeSession")` has restored the token from localStorage (`srAgentToken`).
- `store.js` holds the session: the token, the logged-in agent, `org`, `isAdmin` and `isSuperAdmin`. `UPDATE_ORG` applies the org's brand colour (the `--sr-brand-*` variables, light and dark, via `services/color.js`; an org still on a default colour, `#4176e6` or the old `#4e44d8`, gets none and so scraperAI's own palette), the tab's title and favicon (the org's name; its `iconUrl`, else a square logo, else its initial: `services/branding.js`) and the timezone (`setUtcOffset` in `srTickets.js`). A super admin's chosen org is kept in localStorage (`srActiveOrg`) and sent as the `X-Org-Id` header. Switching org does a full page reload (`window.location.assign("/dashboard")`) so no module-level cache (`srState`, `followUpState`) leaks between orgs. Page data is fetched per view, not kept in Vuex.
- `services/srTickets.js` contains all API calls (`srApi`) plus display helpers: `formatTime`, `formatRelativeTime` and `todayInOrg`, all in the org's timezone, and `ticketCodeFrom` for the org's code prefix. It is a trimmed copy of outreach's `crmTickets.js`. Add new API calls there, not inline in components.
- `router.js` uses history mode. `/` is always the public landing page (signed in, its Sign in link reads "Open dashboard"), `/login` signs in, and the whole app lives under `/dashboard` (`meta.requiresAuth`; signed out it goes to `/login?redirect=…`, and after sign-in back there, else to `/dashboard`). The app's old top-level paths (`/tickets`, `/t/:code`, `/agents`…) redirect to their `/dashboard/…` versions. `/dashboard/tickets` is a single list page, and the sidebar entries ("My SRs", "Follow-ups due", per-funnel) are just query-string presets on it; `ticketPath()` builds an SR's link. `meta.admin` routes (Settings, Organization) are guarded with `isAdmin`, and `meta.superAdmin` (`/dashboard/orgs`) with `isSuperAdmin`. A super admin with no org picked is sent to `/dashboard/orgs`, the only route with `meta.noOrg`.
- **Design system:** the same design as the ScraperAI dashboard (`ScraperAI-Frontend`): DM Sans for the interface, Montserrat 400 for page and area titles (`--sr-font-display`, `--sr-heading`), a warm grey canvas, flat bordered cards, pill buttons, 12px inputs and scraperAI's cobalt. `assets/theme.css` holds every token (`--sr-*` colours, type scale, 4px spacing, radii, shadows, motion, control heights: 36px with a mouse, 44px on touch and below 768px) and restyles Bootstrap's classes with them. `assets/app.css` has the app's utility classes (`sr-page-title` for pages without `PageHeader`). Don't hard-code colours or sizes in components; use the variables. `--sr-primary*` reads the org's `--sr-brand-*` variables when it set a colour (darkened for AA on white in light, lightened for the dark surface in dark), else scraperAI's cobalt.
- **Dark mode:** `services/theme.js` (Light / Dark / System, per browser in localStorage `srTheme`, default Light) sets `data-theme="dark"` on `<html>` for the app (`/dashboard/…`) only; the landing page and sign-in stay light. `theme.css` `:root[data-theme="dark"]` flips the grey ramp, so use the greys by role (50/100 fills, 200/300 borders, 500-600 secondary text, 800-900 text) and the semantic tokens, never fixed light colours.
- **Shell** (`views/MainLayout.vue`, scraperAI's layout): on the grey canvas, a rail card (logo, areas Desk / Settings or Team / Orgs with their names under the icons, theme toggle, account menu) and a page card with the area's sidebar (Montserrat area title, org line or a super admin's org switcher, pill rows) and the page. Clicking an area opens its first page. The page scrolls inside the card (`#main`), with a sticky top bar (crumbs, search, New SR); the sidebar can be hidden (`srNavPrefs`). Below 992px the rail goes, the window scrolls and the sidebar is a drawer with an area switcher.
- **Icons:** Lucide via `<app-icon name="kebab-name">` (`components/ui/AppIcon.vue`). Only the icons imported in `src/icons.js` exist; add new ones there. Icon-only buttons use `IconButton`, which requires a `label` (its aria-label).
- **Shared UI** lives in `components/ui/`: `PageHeader`, `EmptyState`, `IconButton`, `AppIcon`, plus `confirm.js` (`confirmDialog`) for every destructive action.
- The product is branded **scraperDesk** (full name "scraperDesk Ticketing System Management", used in the tab title and login tagline; npm packages `scraperdesk-api` / `scraperdesk-web`). The login page has no Organization field: just email or username, and password.

## Gotchas

- `web/package.json` pins `webpack` to 5.89.0 through `overrides`, matching outreach. Newer webpack 5 releases warn on every `<style scoped>` block with Vue 2's vue-loader 15, so don't remove the pin.
- Contact mobiles are validated as Indian 10-digit numbers for every org, in both the API (`normalizeMobile`) and `CreateTicketModal`.
- Deliberately not ported from outreach: booking/customer/vehicle links, SR claims/incentives, Pusher and calls. (The helpdesk has its own AI drafts and live updates.)
- `views/AnalyticsPage.vue` (`/dashboard/analytics`, every role) renders `GET /crm/analytics/report` in one call; period, custom dates and funnel live in the URL. Charts are hand-rolled SVG in `components/analytics/` (no chart library) coloured with `--sr-chart-*`; CSV export goes through `services/csv.js`.
- The SR list (`views/TicketsPage.vue`) has List and Board views (`components/tickets/`). The board is read-only: one column per disposition, each loaded with `GET /crm/tickets?stage=…&outcome=all`. With no funnel picked, dispositions with the same name across funnels share a column. List/board choice is a per-viewer localStorage preference; filters and `page` live in the URL.

## Production

The repo is public: never commit hostnames, IPs, users, passwords or other server details. Where and how production runs (server, pm2, nginx, database, deploy steps) is in `CLAUDE.local.md`, which is gitignored and exists only on the maintainer's machine.

