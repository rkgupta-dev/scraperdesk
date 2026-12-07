# scraperDesk — customer CRM desk, part of ScraperAI

scraperDesk is a CRM desk for managing customers' service requests (SRs): complaints,
breakdowns, refunds, callbacks, bookings to confirm. A business's team records each
request, owns it, follows up and closes it, with the full history kept.

It works in two ways:

- **On its own.** A team uses scraperDesk by hand to manage its clients' requests,
  whether they came in by phone, walk-in, email or a message. No ScraperAI needed.
- **With ScraperAI.** ScraperAI's AI agent talks to customers on **WhatsApp, phone
  calls and website chat**; when a conversation needs people to act, it raises the SR
  in scraperDesk itself and tells the customer the SR code. The team picks it up in
  the same queue as everything else.

Sold as part of the ScraperAI product, or on its own.

## What a business gets

- **One queue for every channel.** SRs created by the team itself, raised by the
  ScraperAI agent (from WhatsApp, calls or web chat), or sent by the business's own
  systems through API keys. Each SR carries the customer's mobile and name and a
  reference (booking ID, vehicle number, order number).
- **Its own workflow.** Funnels (queues such as "Vehicle Issues" or "Payments & Refunds")
  with their own dispositions, each marking an SR open, resolved, unresolved or closed,
  and able to require a reason or a follow-up time. SLA hours per funnel.
- **Ownership and follow-ups.** Assignment, follow-ups with notes (overdue / due today
  for each agent), and SLA due times.
- **No duplicates.** One open SR per customer mobile per funnel: a second one points to
  the existing SR.
- **The full story.** Every change (created, disposition, assignment, comment,
  follow-up, edit) is kept in the SR's activity log, with who made it, a person or a system.
- **Reports.** Created vs closed, resolution rate, time to first response and to close,
  per agent and per funnel, how SRs move between dispositions, close reasons, and the
  age of the open backlog.
- **Many businesses, one install.** Each client organization has its own agents,
  funnels, SR code prefix, timezone, brand colour, logo and login link, and never sees
  another's data.
- **An API for everything else.** Scoped API keys let a website, a bot or a reporting
  tool read, raise and update SRs (see [API clients](#api-clients)).

## Connecting ScraperAI (optional)

The link is scraperDesk's API. A business's admin creates an API client with the
**Manage tickets** preset and gives its `srk_` key to ScraperAI. ScraperAI's agent then
raises SRs through a *request action* (ScraperAI's actions: the customer confirms, the
action calls `POST /api/crm/tickets` with the funnel, a title, the customer's mobile and
name and a reference) and tells the customer the SR code it gets back (`SR000123`).
This is set up per client in ScraperAI.

### Roadmap (not built yet)

- The conversation behind an SR (WhatsApp chat, call transcript, web chat) shown on the SR.
- Customer updates sent from the SR (e.g. a WhatsApp message when it's resolved).
- One customer view: every SR and conversation for a mobile number across channels.
- International numbers: contact mobiles are validated as Indian 10-digit numbers for every org today.

## The two apps

| Folder | What | Port |
| --- | --- | --- |
| `api/` | Node + Express API. Same `/api/...` routes and JSON shapes as glacier's `/api/crm`, service tickets only | 3002 |
| `web/` | Vue 2 + BootstrapVue SPA (the same stack as outreach) | 8080 |

scraperDesk started as the "Service" section (Ticket 2.0) of Ontrack's outreach app, made
standalone and multi-client; its routes still match glacier's, so either side can be swapped.

## Run it

```
cd api && npm install && npm run dev     # http://localhost:3002/api
cd web && npm install && npm run serve   # http://localhost:8080
```

On first start the API seeds `api/data/db.json` (or the MySQL database) with a super admin and two
client orgs. Sign in with the org's login code in the Organization field (a
super admin can leave it blank):

| Organization | Login | Password | Role |
| --- | --- | --- | --- |
| *(blank)* | SUPER001 | super123 | Super admin: manages every org |
| `demo` | ADMIN001 | admin123 | Admin |
| `demo` | AGENT001 / AGENT002 | agent123 | Agents (Priya Sharma, Arjun Rao) |
| `northwind` | ADMIN001 | admin123 | Admin |
| `northwind` | AGENT001 | agent123 | Agent (Sam Lee) |

Demo Rentals (prefix `SR`, IST) has three funnels (Vehicle Issues, Payments &
Refunds, and New Bookings for confirming fresh bookings); Northwind Logistics (prefix `NW`, UTC+04:00) has one (Deliveries).
`npm run reset` (in `api/`) wipes the data and reseeds it. Change these
passwords before anyone else uses it.

`npm run superadmin -- <employeeId> <password> [name]` (in `api/`) creates a
super admin, or resets one's password.

A `db.json` from before multi-org is migrated on start: everything goes into a
`default` org (prefix `SR`, IST, existing codes kept). Then create a super admin
with the command above.

Give each client a login link: `http://<host>/login?org=<login code>`.

## Model

- **Organization** (`org`): a client. Has a login code (`slug`), an SR code
  prefix, a timezone (fixed UTC offset, no DST) used for "today", follow-ups
  and reports, a brand colour and logo, and optional default dispositions for
  new funnels. Agents, funnels and SRs all belong to one org and never see
  another org's data. Each agent signs in with an email or username (the API's
  `employeeId`), unique across every org, so the login page doesn't ask for an org.
- **Roles**: `AGENT` and `ADMIN` belong to one org. `SUPER_ADMIN` has no org:
  it creates and edits orgs, and works inside one at a time by sending
  `X-Org-Id: <org id>` (the web app's org switcher). Super admins can't be
  assigned SRs.
- **Funnel** (`pipeline`, `kind: "service"`): a queue such as "Vehicle Issues", with an optional SLA in hours.
- **Disposition** (`stage`): an ordered step in a funnel. Every funnel has its own
  dispositions (the demo's Vehicle Issues, Payments & Refunds and Deliveries each
  have different ones); admins edit them per funnel under Funnels & dispositions. Each has a colour, an
  **outcome** (`open`, `won` = Resolved, `lost` = Unresolved, `closed`) and
  optional rules: *requires a reason* and *requires a follow-up time*. Any
  outcome other than `open` closes the SR. Moving a closed SR back to an open
  disposition reopens it.
- **SR** (`ticket`): coded with the org's prefix and its own counter, e.g. `SR000001`, `NW000001`. It has a contact mobile and name, an
  optional reference (booking ID, vehicle no.), a priority, an assignee, a
  follow-up with a note, and an SLA due time. There can only be one open SR per
  mobile per funnel; a second one returns 409 with the existing code.
- **Activity**: an append-only log of every change: `created`, `stage_changed`, `reopened`,
  `assigned`, `comment`, `follow_up_set`, `follow_up_done`, `updated`.
- Applying a disposition to an unassigned SR assigns it to whoever did it
  (not super admins or API clients).
- **API client**: machine access to one org for other systems (a website, a
  bot, reporting). Admins create them under *API clients* with a set of
  permissions and get a secret key (`srk_…`), shown once and stored hashed.
  Changes made with a key are logged under the client's name.

## API clients

Call the normal endpoints with `Authorization: Bearer srk_…` (or
`X-Api-Key: srk_…`). The key always works on its own org; `X-Org-Id` is ignored.
API clients can only call the endpoints below. Everything else (settings,
agents and org management, API clients themselves) returns 403, and so does an
endpoint whose permission the key lacks.

| Permission | Allows |
| --- | --- |
| `tickets:read` | `GET /crm/tickets`, `GET /crm/tickets/:code`, `GET /crm/pipelines` |
| `tickets:create` | `POST /crm/tickets` |
| `tickets:comment` | `POST /crm/tickets/:code/comments` |
| `tickets:update` | `PATCH /crm/tickets/:code` (title, priority, contact, reference, follow-up) |
| `tickets:disposition` | `PATCH /crm/tickets/:code/stage` |
| `tickets:assign` | `PATCH /crm/tickets/:code/assign` |
| `agents:read` | `GET /outreach/agents` |
| `analytics:read` | `GET /crm/analytics`, `GET /crm/analytics/report` |

`GET /outreach/user/loggedin/info` works for every key and returns the client
and its permissions. The web app has two presets: **View only** (`tickets:read`,
`agents:read`, `analytics:read`) and **Manage tickets** (every `tickets:*`
permission plus `agents:read`). `"me"` (as an assignee or a filter) means an agent, so
an API client gets 400 and must pass an agent id instead.

## API

All routes are under `/api`. Everything except login and `/orgs/public` needs
`Authorization: Bearer <token>`, and works on the agent's org (a super admin's
`X-Org-Id`). Org-scoped routes return 400 for a super admin with no org picked.
Errors are `{ message }`. The paths match what outreach's `src/services/crmTickets.js` calls.

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/profile/agent/v2/login` | `{ employeeId, password, org? }` → `{ userData: { ...agent, org, token } }`. `employeeId` is the agent's login (email or username); `org` (login code) can be left out, logins are unique across orgs |
| GET | `/outreach/user/loggedin/info` | the logged-in agent, with `org` |
| GET | `/orgs/public/:slug` | no auth: `{ name, slug, brandColor, logoUrl }` for the login page |
| GET / PATCH | `/orgs/current` | the current org's settings; PATCH is admin: `name, codePrefix, utcOffsetMinutes, brandColor, logoUrl, defaultDispositions` (`null` resets) |
| GET | `/orgs` | super admin: `{ orgs }` with agent, funnel and open SR counts |
| POST | `/orgs` | super admin: org settings plus `admin: { name, employeeId, password }`; also creates a "General" funnel |
| PATCH | `/orgs/:id` | super admin: as `/orgs/current`, plus `slug` and `active` |
| GET | `/outreach/agents` | `{ agents }` of the org, inactive agents included, with `openTickets` counts |
| POST / PATCH | `/outreach/agents[/:id]` | admin: add an agent; edit name, role, status, password |
| GET | `/crm/pipelines?kind=service` | funnels, each with `stages` and open counts |
| POST / PATCH | `/crm/pipelines[/:id]` | admin. POST takes `{ name, category?, slaHours?, copyFrom?, blank? }`: a new funnel copies `copyFrom`'s dispositions, or gets a minimal New / Resolved / Unresolved / Closed set with `blank: true`, else the org's default dispositions |
| POST | `/crm/pipelines/:id/stages` | admin: add a disposition |
| PUT | `/crm/pipelines/:id/stages/order` | admin: `{ stageIds }` |
| PATCH / DELETE | `/crm/stages/:id` | admin; refused while SRs sit in it, or if it would leave the funnel with no open disposition |
| GET | `/crm/tickets` | `pipeline, stage, outcome (open/done/won/lost/closed/all), assignee (me/unassigned/id), followUp (overdue/today), q, sort, limit, offset` → `{ tickets, total }` |
| GET | `/crm/tickets/:code` | the SR plus its `activities` |
| POST | `/crm/tickets` | `{ pipeline, title, contactMobile, contactName?, reference?, priority?, note?, assignedAgentId?: "me" or id }` |
| PATCH | `/crm/tickets/:code/stage` | apply a disposition: `{ stageId, reason?, followUpAt?, followUpNote?, comment? }` |
| PATCH | `/crm/tickets/:code/assign` | `{ agentId }` (`"me"`, an id, or `null`) |
| PATCH | `/crm/tickets/:code` | `{ title?, priority?, contactName?, reference?, nextFollowUpAt?, followUpNote? }` |
| POST | `/crm/tickets/:code/comments` | `{ body }` |
| GET | `/crm/follow-ups/counts?assignee=me` | `{ overdue, dueToday, upcoming }` |
| GET | `/api-clients` | admin: `{ apiClients, scopes }` |
| POST | `/api-clients` | admin: `{ name, scopes }` → `{ apiClient, key }`. The key is only returned here and on rotate |
| PATCH / DELETE | `/api-clients/:id` | admin: `name, scopes, active` (`active: false` revokes) |
| POST | `/api-clients/:id/rotate` | admin: new key, and the old one stops working |
| GET | `/crm/analytics?from&to` | overview totals, per-agent counts and per-disposition counts (days in the org's timezone) |
| GET | `/crm/analytics/report?from&to&pipeline` | the Analytics page in one call (default: last 30 days, every funnel; max two years): `summary` (created, closed, resolution rate, median/avg time to close and first response), `trend` (daily, weekly past ~2 months: created, closed, open backlog), `funnels`, `agents`, disposition `flow` (reached, time in, next disposition) for SRs created in the range, `closeReasons`, and backlog `ageing` right now. Durations are in ms |

## Config

- `api/.env.example`: `PORT`, `JWT_SECRET` (required when `NODE_ENV=production`),
  `JWT_EXPIRES_IN`, `CORS_ORIGINS`, `DB_FILE`, and for MySQL `SQL_HOST`, `SQL_PORT`,
  `SQL_USER`, `SQL_PASSWORD`, `SQL_DATABASE`. Set them as environment variables;
  nothing loads the `.env` file automatically.
- `web/.env.example`: `VUE_APP_API_URL`. When unset, the app uses
  `http://localhost:3002/api` on localhost and same-origin `/api` everywhere else.

## Notes

- Storage: a JSON file by default (`DB_FILE`, written atomically after each change), or
  MySQL 5.7+/MariaDB when `SQL_HOST` is set. With MySQL there's one table per collection
  (`orgs`, `agents`, `pipelines`, `stages`, `tickets`, `activities`, `api_clients`, plus
  `id_sequences`) with real snake_case columns, so other systems can query and join them;
  a value that doesn't fit its column is kept in the row's `extra` JSON column. The API
  creates the tables on start. An empty database is filled from `DB_FILE` if that file
  exists (moving from the JSON file; the file is left as it was), else from the seed.
  The data is held in memory either way (one process only): every change writes the
  rows that changed in one transaction, in the background; a failed write is retried
  until it works (`/api/health` then shows `ok: false` and `writeFailures`), and the
  API finishes its last write before it stops (SIGTERM/SIGINT). Other systems should
  only read these tables: the API doesn't see rows written behind its back until it restarts.
- `web/package.json` pins `webpack` to 5.89.0 through `overrides`, the version
  outreach uses. Newer webpack 5 releases warn on every `<style scoped>` block
  when used with Vue 2's vue-loader 15.
- Not carried over from outreach: booking/customer/vehicle links, AI drafts, SR
  claims/incentives, Pusher notifications, calls, and the kanban board view.
