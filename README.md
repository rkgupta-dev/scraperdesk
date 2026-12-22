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

### The helpdesk

- **Status beside the disposition.** Every SR is new, open, pending (waiting on the
  customer), on hold (waiting on a third party), solved or closed. A closing disposition
  solves it. A solved SR reopens when the customer writes within the org's reopen window
  (7 days by default). A closed one never reopens: a reply makes a follow-up SR linked to it.
- **The conversation on the SR.** With ScraperAI connected, the SR shows the WhatsApp,
  web chat or email conversation live, with the bot's and the team's messages marked.
  Agents reply from the SR on the customer's channel (only an approved template outside
  WhatsApp's 24-hour window), write internal notes that @mention teammates, and attach
  images and PDFs. They see who else is viewing or typing, and get a warning before
  sending if someone just replied.
- **Teams and routing.** Teams take funnels and channels and assign new SRs by hand,
  round robin or least loaded, among online agents under their capacity, preferring
  matching skills. An idle agent's SRs move to someone else.
- **SLAs.** Policies match by priority, funnel, channel, team or tag, with first-response,
  next-response and resolution targets per priority. The clock runs in business hours
  (weekly schedule, holidays, per org or team) and pauses while pending or on hold.
  Lists show SRs at risk (under 25% left) and breached. The assignee and team leads are
  alerted in the app, by email and on Slack, and a breach can raise the priority or hand
  the SR to a lead.
- **Seats and roles.** Admin, Team lead, Agent and Light (view and note only) roles, plus
  custom roles built from permissions, all enforced by the API. Customers' phone and email
  are masked for roles without access. Seat limits come from the plan. A removed agent's
  SRs go back to their team. Agents set themselves online, away or offline (and inactivity
  does it for them). An audit log records admin changes.
- **Faster work.** Macros (`/` in the reply box) with placeholders and actions, saved
  views, bulk actions, snooze, merge and split, parent and child SRs for outages, custom
  fields (some required to solve), a "My day" page and keyboard shortcuts (`r`, `n`, `a`,
  `s`, `]`).
- **Automations.** Triggers on create and update, and time rules (for example: pending 48
  hours, send a reminder; 96 hours, solve). The customer is told when an SR is created,
  solved or reopened, and asked for a 1–5 rating when it's solved. Signed webhooks go to
  the business's own systems.
- **AI copilot** (Claude). Summaries of handed-over conversations, suggested replies,
  rewrite and translate (Hindi, Hinglish, Kannada…), auto-tags and priority, and a solved
  SR's answer offered to the bot as an FAQ.
- **Helpdesk reports.** Created, solved and backlog by channel, funnel, team and day; first
  response and resolution time (median, 90th percentile, business hours); SLA compliance by
  policy, team and agent; agents; CSAT for agents and for the bot alone; bot vs people; a
  live board for team leads; CSV everywhere.

## Connecting ScraperAI (optional)

The link is scraperDesk's API. A business's admin creates an API client with the
**Manage tickets** preset and gives its `srk_` key to ScraperAI. ScraperAI's agent then
raises SRs through a *request action* (ScraperAI's actions: the customer confirms, the
action calls `POST /api/crm/tickets` with the funnel, a title, the customer's mobile and
name and a reference) and tells the customer the SR code it gets back (`SR000123`).
This is set up per client in ScraperAI.

The helpdesk adds a two-way link, set up under **Settings → Integrations**: a scraperAI
service token, so the desk can read conversations and send replies; a signed event stream
from scraperAI to the desk (hand-overs, new messages, closed conversations, ratings); desk
events back to scraperAI (status changes, replies, customer notifications); and one login.
The full contract, including what scraperAI has to add on its side, is in
[docs/scraperai-link.md](docs/scraperai-link.md).

### Roadmap (not built yet)

- **Storage for several processes.** Data is still held in memory and saved to the JSON
  file or MySQL, so the API runs as one process. The PRD makes direct database queries a
  gate before the helpdesk goes live, and it's still undecided between MySQL and MongoDB.
  Live updates (Server-Sent Events) and presence are single-process for the same reason.
- **scraperAI's side of the link.** scraperDesk already calls scraperAI's existing
  `GET /api/chats/:chatId`, `GET /api/chats?phone=` and `GET /api/chats/:chatId/customer`.
  scraperAI still has to add the rest: the team-reply, template, draft and action endpoints,
  sending the events, receiving the desk's events, and signing the one-login token (see
  [docs/scraperai-link.md](docs/scraperai-link.md)).
- A native mobile app. The web app works on phones.
- International numbers: contact mobiles are validated as Indian 10-digit numbers for every
  org today (an email-only SR is allowed).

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
  `employeeId`).
- **One person, several organizations.** The same email can be an agent in several orgs
  (its own role, seat and status in each); a username is unique across all of them. A
  password opens the orgs it belongs to; Google sign-in opens every org with that verified
  email. With several, the login page asks which one, and the sidebar switches between them.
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
  `assigned`, `comment`, `follow_up_set`, `follow_up_done`, `updated`, and for the helpdesk
  `status_changed`, `priority_changed`, `reply_sent`, `message_in`, `note`, `sla_breached`,
  `merged`, `split`, `csat`, `snoozed`… Each is `internal` or `public` (`visibility`): only
  replies and the customer's own messages are public.
- **SR helpdesk fields** (all additive): `status`, `channel`, `contactEmail` (with
  `requester { name, mobile, email }` in responses), `teamId`, `tags`, `customFields`,
  `conversationRef { chatId, conversationId, platform }`, `sla` (policy, due times,
  pauses, breaches) with a computed `slaState`, `firstRespondedAt`, `solvedAt`, `csat`,
  `mergedInto`, `parentId`, `followUpOf`, `snoozedUntil`, `aiSummary`, `language`. An SR
  needs a mobile or an email. There's one active SR per mobile (or email) per funnel.
- **Helpdesk collections** (per org): teams, roles, business hours, SLA policies, macros,
  triggers (with time rules), saved views, custom fields, notifications, the audit log,
  attachments, the event log (in and out), bot-only ratings, and daily conversation counts
  from scraperAI.
- **Agent helpdesk fields**: `roleId` (else the glacier role decides), `seatType`
  (`full`/`light`), `presence`, `capacity`, `skills`, `identityId` (the scraperAI login).
  `role` stays `ADMIN`/`AGENT` (`ADMIN` when the role has every permission).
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
| `tickets:read` | `GET /crm/tickets`, `GET /crm/tickets/:code`, `GET /crm/tickets/:code/conversation`, `GET /crm/customers`, `GET /crm/pipelines`, `GET /desk/teams` |
| `tickets:create` | `POST /crm/tickets` |
| `tickets:comment` | `POST /crm/tickets/:code/comments`, `POST /crm/tickets/:code/notes` |
| `tickets:update` | `PATCH /crm/tickets/:code` (title, priority, contact, reference, follow-up), `PATCH /crm/tickets/:code/status` |
| `tickets:disposition` | `PATCH /crm/tickets/:code/stage` |
| `tickets:assign` | `PATCH /crm/tickets/:code/assign` |
| `tickets:reply` | `POST /crm/tickets/:code/replies` |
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
| POST | `/profile/agent/v2/login` | `{ employeeId, password, org? }` → `{ userData: { ...agent, org, token } }`. `employeeId` is the agent's login (email or username); `org` (login code) can be left out. When the password opens several orgs: `{ choose: true, selectionToken, accounts }` instead |
| GET | `/auth/config` | no auth: `{ googleClientId }` (`null`: Google sign-in is off) |
| POST | `/auth/google` | `{ credential }` (Google ID token) → the login response, or `{ choose, … }`. The email must already be an agent |
| POST | `/auth/select` | `{ selectionToken, agentId }` (within 5 minutes) → the login response |
| GET | `/auth/accounts` | the accounts this sign-in can switch between |
| POST | `/auth/switch` | `{ agentId }` → the login response for that account |
| GET | `/outreach/user/loggedin/info` | the logged-in agent, with `org` |
| GET | `/orgs/public/:slug` | no auth: `{ name, slug, brandColor, logoUrl, iconUrl, logoShape }` for the login page |
| GET / PATCH | `/orgs/current` | the current org's settings; PATCH is admin: `name, codePrefix, utcOffsetMinutes, brandColor, logoUrl, iconUrl, logoShape, defaultDispositions` (`null` resets) |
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
| GET | `/crm/tickets` | `pipeline, stage, outcome (open/done/won/lost/closed/all), assignee (me/unassigned/id), followUp (overdue/today), q, sort, limit, offset` → `{ tickets, total }`. Helpdesk filters: `status` (comma list, `active` or `done`; outcome then defaults to all), `priority`, `team` (id/mine/none), `tag`, `channel`, `sla` (at_risk/breached/any), `snoozed` (include/only), `solvedToday`, `requester`; sorts `priority`, `oldest` |
| GET | `/crm/tickets/:code` | the SR plus its `activities` |
| POST | `/crm/tickets` | `{ pipeline, title, contactMobile, contactName?, reference?, priority?, note?, assignedAgentId?: "me" or id }`, plus `contactEmail?` (a mobile or an email is required), `channel?`, `teamId?`, `tags?`, `customFields?`, `conversationRef?`, `language?`, `parentCode?`, `summary?` |
| PATCH | `/crm/tickets/:code/stage` | apply a disposition: `{ stageId, reason?, followUpAt?, followUpNote?, comment? }` |
| PATCH | `/crm/tickets/:code/assign` | `{ agentId }` (`"me"`, an id, or `null`) |
| PATCH | `/crm/tickets/:code` | `{ title?, priority?, contactName?, reference?, nextFollowUpAt?, followUpNote? }`, plus `contactEmail?, teamId?, tags?, customFields?, snoozedUntil?, parentCode?, language?, conversationRef?` |
| POST | `/crm/tickets/:code/comments` | `{ body }` |
| GET | `/crm/follow-ups/counts?assignee=me` | `{ overdue, dueToday, upcoming }` |
| GET | `/api-clients` | admin: `{ apiClients, scopes }` |
| POST | `/api-clients` | admin: `{ name, scopes }` → `{ apiClient, key }`. The key is only returned here and on rotate |
| PATCH / DELETE | `/api-clients/:id` | admin: `name, scopes, active` (`active: false` revokes) |
| POST | `/api-clients/:id/rotate` | admin: new key, and the old one stops working |
| GET | `/crm/analytics?from&to` | overview totals, per-agent counts and per-disposition counts (days in the org's timezone) |
| PATCH | `/crm/tickets/:code/status` | `{ status, reason? }`. Solving needs the required custom fields; closed is final |
| POST | `/crm/tickets/:code/replies` | `{ body, template?, attachmentIds?, status?, lastSeenActivityId?, force? }` → `{ activity, ticket }`. `activity.meta.delivery` is `sent`, `queued` (scraperAI unreachable, retried), `failed` or `not_sent` (no channel). 409 `whatsapp_window` or `collision` |
| POST | `/crm/tickets/:code/notes` | `{ body, mentions?: [agentId], attachmentIds? }` |
| GET | `/crm/tickets/:code/conversation` | `{ connected, chat, messages, windowOpen }` from scraperAI (or the SR's own emails) |
| POST | `/crm/tickets/:code/view` | `{ typing?, leaving? }` → `{ viewers }` (who has it open) |
| POST | `/crm/tickets/bulk` | `{ codes, action: assign/status/priority/tags_add/tags_remove/team/close/snooze, value }` |
| POST | `/crm/tickets/:code/merge` / `split` | `{ into }` (same customer) / `{ text, title? }` |
| POST | `/crm/tickets/:code/macros/:id` | applies a macro → `{ body, status, changed, ticket }` |
| POST | `/crm/tickets/:code/ai/:task` | `summary`, `draft`, `rewrite { text, mode, language }`, `classify { apply? }`, `faq { send? }`. 503 without an AI key |
| POST / GET | `/crm/tickets/:code/attachments`, `GET /crm/attachments/:id` | raw body with `?filename=`; images and PDF only (checked by content), up to 10 MB |
| DELETE | `/crm/tickets/:code` | `ticket:delete` |
| GET | `/crm/tickets/export.csv` | the list's filters, `report:export` |
| GET / DELETE | `/crm/customers?mobile|email` | the customer's SRs, chats, account and summary / erase all their SRs |
| GET | `/crm/my-day` | the agent's follow-ups, SLA risks, customers waiting and snoozes |
| GET | `/crm/reports/helpdesk?from&to&team&pipeline` | the helpdesk report (`report:view`) |
| GET | `/crm/reports/live` | the live board |
| GET / POST / PATCH / DELETE | `/desk/{teams,roles,business-hours,sla-policies,macros,triggers,views,custom-fields}[/:id]` | helpdesk settings, guarded by permission (`team:manage`, `role:manage`, `settings:manage`; personal macros and views are the agent's own) |
| GET / PATCH | `/desk/settings` | reopen window, bot first response, default hours, Slack, notifications, CSAT, AI, retention, scraperAI connection, webhooks |
| GET | `/desk/me`, `/desk/permissions`, `/desk/seats` | the signed-in agent's permissions, role, teams and presence; the permission list; seat usage |
| PATCH | `/desk/presence`, `/desk/plan` | `{ presence }`; super admin: `{ seats, lightSeats }` |
| GET / POST | `/desk/notifications`, `/desk/notifications/read` | in-app notifications |
| GET | `/desk/stream?token=` | Server-Sent Events: `ticket.updated`, `ticket.created`, `ticket.message`, `viewers`, `presence`, `notification` |
| GET | `/desk/audit`, `/desk/events` (+ `POST /desk/events/retry`) | audit log; event log with scraperAI and webhooks |
| POST | `/integrations/scraperai/:org/events` | scraperAI → desk events, signed (see docs/scraperai-link.md) |
| POST | `/integrations/email/:org/:key` | inbound email (Postmark's inbound JSON) |
| POST | `/auth/scraperai` | `{ token }`: one login from scraperAI → the login response |
| GET / POST | `/public/csat/:token` | the customer's rating page (no auth) |
| GET | `/crm/analytics/report?from&to&pipeline` | the Analytics page in one call (default: last 30 days, every funnel; max two years): `summary` (created, closed, resolution rate, median/avg time to close and first response), `trend` (daily, weekly past ~2 months: created, closed, open backlog), `funnels`, `agents`, disposition `flow` (reached, time in, next disposition) for SRs created in the range, `closeReasons`, and backlog `ageing` right now. Durations are in ms |

## Config

- `api/.env.example`: `PORT`, `JWT_SECRET` (required when `NODE_ENV=production`),
  `JWT_EXPIRES_IN`, `CORS_ORIGINS`, `DB_FILE`, and for MySQL `SQL_HOST`, `SQL_PORT`,
  `SQL_USER`, `SQL_PASSWORD`, `SQL_DATABASE`. Set them as environment variables;
  nothing loads the `.env` file automatically.
- Helpdesk (all optional): `ANTHROPIC_API_KEY` (the AI copilot; `AI_MODEL` overrides the
  model, `claude-opus-5` by default), `POSTMARK_SERVER_TOKEN` and `POSTMARK_FROM_EMAIL`
  (agent alerts, and customer emails for SRs without a chat), `APP_URL` (the web app's
  address, for links in alerts and the rating link), `PUBLIC_API_URL` (the API's public
  address, for attachment links sent to customers), `SCRAPERAI_SSO_SECRET` (one login
  from scraperAI) and `UPLOAD_DIR` (attachments; default `data/uploads`).
- Google sign-in: `GOOGLE_CLIENT_ID` on the API, an OAuth web client whose Authorized
  JavaScript origins list the web app. Unset, the button is hidden.
- `web/.env.example`: `VUE_APP_API_URL`. When unset, the app uses
  `http://localhost:3002/api` on localhost and same-origin `/api` everywhere else.

## Notes

- Storage: a JSON file by default (`DB_FILE`, written atomically after each change), or
  MySQL 5.7+/MariaDB when `SQL_HOST` is set. With MySQL there's one table per collection
  (`orgs`, `agents`, `pipelines`, `stages`, `tickets`, `activities`, `api_clients`, the
  helpdesk's `teams`, `roles`, `business_hours`, `sla_policies`, `macros`, `triggers`, `views`,
  `custom_fields`, `event_log`, `notifications`, `audit_log`, `attachments`, `bot_csat`,
  `conversation_stats`, plus `id_sequences`) with real snake_case columns, so other systems can query and join them;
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
- Not carried over from outreach: booking/customer/vehicle links, SR claims/incentives,
  Pusher notifications and calls. The helpdesk has its own AI drafts and live updates.
- A once-a-minute sweeper in the API process raises SLA alerts and escalations, brings
  snoozed SRs back, closes SRs solved more than the reopen window ago, sets idle agents away
  or offline and reassigns their SRs, runs time rules, delivers events and webhooks, retries
  queued replies, and once a day applies data retention.
- Tests: `cd api && npm test` (Node's test runner): tenant isolation for every route that
  takes an id, the SLA business-hours maths, and the helpdesk rules.
