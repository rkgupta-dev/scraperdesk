# The scraperAI ↔ scraperDesk link

scraperAI owns conversations and channels; scraperDesk owns SRs and the agent
workspace. Neither stores the other's data: an SR keeps a pointer to its
conversation (`conversationRef { chatId, conversationId, platform }`) and reads
the messages live. This page is the contract both sides build to. Status:
**scraperDesk's side is built**; the parts marked **scraperAI: to build** still
have to be added there.

## Setup (per client, in scraperDesk: Settings → Integrations)

| Field | What |
| --- | --- |
| scraperAI address | e.g. `https://api.scraperai.in` |
| Service token | a scraperAI service token (`node scripts/serviceToken.js create <clientId> scraperdesk chat:read chat:reply`) |
| scraperAI client id | the client's `_id`, used by one login |
| Where desk events go | scraperAI's endpoint for desk events (below) |
| Hand-over funnel | where hand-overs and inbound emails become SRs |
| Signing secret | made by scraperDesk and shown once. It signs events both ways |

The existing `srk_` API key setup (scraperAI raising SRs with `POST /api/crm/tickets`)
keeps working unchanged.

## 1. scraperDesk → scraperAI API calls

Sent with `Authorization: Bearer <service token>`. Responses can be wrapped in `{ success, data }`.

| Call | Used for | Status |
| --- | --- | --- |
| `GET /api/chats/:chatId` | the conversation on the SR (I1) | exists |
| `GET /api/chats?phone=<digits>&limit=10` | the customer's other chats (I4) | exists |
| `GET /api/chats/:chatId/customer` | account data in the customer panel (I4) | exists |
| `POST /api/chats/:chatId/messages` `{ text, sender: "client", source: "scraperdesk", agentName, mediaUrl? }` | an agent's reply on the customer's channel (I2). Must run scraperAI's normal team-reply path (`sendChatMessage` / email `agentReply` / WhatsApp send), so the 24 h window, email threading, `[Sent by our team]` and `agentActiveUntil` all keep working, and record `outbound.source: "scraperdesk"` | **scraperAI: to build** (team replies only go over the dashboard socket today) |
| `POST /api/chats/:chatId/templates` `{ name, language, params, source }` | WhatsApp template outside the 24 h window (I2) | **scraperAI: to build** |
| `GET /api/whatsapp/templates` → `[{ name, label?, language }]` | the template picker | **scraperAI: to build** |
| `POST /api/assistant/draft` `{ chatId, conversationId, ticket, notes }` → `{ text, sources: [{ label, url? }] }` | suggested reply from the client's knowledge with sources (C2). Without it, scraperDesk drafts with Claude from the conversation alone | **scraperAI: to build** |
| `GET /api/actions` and `POST /api/actions/:id/run` `{ chatId, phone, inputs, source, ticket }` | the client's actions from the SR (C5), with the same checks the bot uses | **scraperAI: to build** (`/run` for a person) |

A reply that can't reach scraperAI (timeout, 5xx, 429) is stored as `queued` and
retried every minute, up to 10 times. A 4xx is `failed` and shown on the SR.

## 2. scraperAI → scraperDesk events

`POST {desk}/api/integrations/scraperai/<org slug>/events`

- Header `X-ScraperAI-Signature: sha256=<hex HMAC-SHA256 of the raw body with the signing secret>`.
- Body `{ id, type, data }`. `id` is unique per event; a repeated id is answered
  `200 { duplicate: true }` without being processed again, so retry freely.
- `200` = processed (or ignored for unknown types), `401` = bad signature, `422` =
  the data was refused (e.g. no funnel), and the reason is in `message`.

| `type` | `data` | What the desk does |
| --- | --- | --- |
| `handover` | `{ chatId, conversationId?, platform, customer: { name?, phone?, email? }, reason?, priority?, intent?, title?, summary?, language?, tags?, lastMessage? }` | creates an SR in the hand-over funnel with the conversation attached, or adds to the chat's (or number's) active SR. Priority: `priority` if given, else `urgent` for `reason: "serious_complaint"`, else `high` (R6). `summary` goes at the top of the SR (C1); without one, the desk writes one if the AI is on |
| `message.created` | `{ chatId, message: { sender: user/bot/client/agent, text, timestamp, source? } }` | a customer message reopens a solved SR (within the reopen window) or makes a follow-up SR (closed), starts the next-response SLA, and refreshes agents' screens. A bot reply counts as the first response only when the policy or org says so (S7). A team reply sent from elsewhere (`source` not `scraperdesk`) counts as a response |
| `conversation.closed` | `{ chatId, conversationId, resolvedBy: "bot"/"human", handedOver: bool }` | daily counts for "bot vs people" (RP5) |
| `csat.received` | `{ chatId?, ticketCode?, score: 1-5, comment? }` | stored on the SR and its agent (Q2); low scores alert team leads. Without an SR, it's a bot-only rating (Q3) |

**scraperAI: to build**: send these from the hand-over path (`queueHandoff`, next to
the existing SR creation), on every new customer message in a chat that has an open
SR, when a conversation closes, and when a rating arrives. Queue and retry them so
hand-overs aren't lost while the desk is down.

## 3. scraperDesk → scraperAI events

`POST <Where desk events go>` with the same signing (`X-ScraperDesk-Signature: sha256=…`
and `X-ScraperDesk-Event: <type>`). Body `{ id, type, orgId, org, at, data }`. Retried
with backoff up to 8 times; see the event log in Settings → Integrations.

| `type` | `data` | Expected use in scraperAI |
| --- | --- | --- |
| `ticket.created`, `ticket.assigned`, `ticket.status_changed`, `ticket.solved`, `ticket.reopened` | `{ ticket: { code, title, status, priority, channel, assignedAgentId, teamId, requester, conversationRef, tags }, from?, to? }` | the bot's SR context, and keeping the bot quiet while an agent owns the chat (set `agentActiveUntil` while the SR is assigned and not solved) |
| `ticket.reply` | `{ code, delivery, agentId }` | reports |
| `customer.notify` | `{ kind: created/solved/reopened, text, template: "sr_<kind>", params: { code, name }, ticket }` | tell the customer on their channel (AU3): a WhatsApp template, a web chat card or an email |
| `csat.requested` | `{ link, token, ticket }` | send the 1–5 rating request on the customer's channel (Q1). `link` is the desk's rating page (`/rate/<token>`); results can come back as `csat.received` or through the page |
| `knowledge.suggested` | `{ faq: { question, answer }, ticket, by }` | add to knowledge gaps for review (C6) |

**scraperAI: to build**: an endpoint that receives these, checks the signature, and
acts on them as above. The WhatsApp templates (`sr_created`, `sr_solved`,
`sr_reopened`, and the rating request) need approving for each language.

## 4. One login (A1)

scraperAI's dashboard opens the desk at `{desk}/login?sso=<token>`. The token is a
JWT, HS256, signed with `SCRAPERDESK_SSO_SECRET` (the same value as the desk's
`SCRAPERAI_SSO_SECRET`), valid for at most 10 minutes:

```json
{ "sub": "<scraperAI user id>", "clientId": "<client id>", "email": "priya@client.com", "name": "Priya", "role": "owner", "aud": "scraperdesk" }
```

The desk finds the org connected to `clientId`, then the agent linked to `sub`, else the
agent whose login or email is `email` (which is then linked), else creates an agent if the
plan has a free seat (`role: "owner"` makes an admin). Desk passwords keep working for
clients who use the desk on its own.

**scraperAI: to build**: a "Open scraperDesk" link that mints this token for the signed-in user.
