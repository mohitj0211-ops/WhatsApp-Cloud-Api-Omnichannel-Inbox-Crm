# Bot team contract (builder UI ↔ engine)

The builder (app repo, `src/components/bots`, `src/services/bots.ts`) saves a flow; the engine
(`starbuz-channel-mcp/src/bots.js`) runs it. Anything new is agreed here first.
The UI shows an item as "coming soon" until its status here is **done** (engine deployed).

Status values: `requested` → `in progress` → `done (commit)`.

---

## C1. Trigger "No reply from the team" (`sla`), status: done (423632c, deployed)

Saved on the trigger card:

```json
{ "id": "t_x", "kind": "sla", "minutes": 30, "next": "s_y" }
```

Behaviour:
- Starts when a contact sent a message and **nobody replied** (no agent message, no bot message)
  for `minutes` (5–1440). Only inside the 24-hour window (so a plain message can still be sent).
- Fires at most once per waiting period: a new incoming message after a reply starts a new period.
- Does not fire for contacts who are opted out, or when this bot is Off or the contact is not a
  test number in Test mode.
- Run history trigger line: `sla: no reply for 30 min`.

Typical use: "Sorry for the wait, our team will reply soon" + alert the team.

## C2. Question reminder, status: done (423632c, deployed)

Saved on a question step (optional):

```json
{ "type": "question", "...": "...", "remind": { "afterMin": 60, "text": "Just checking: {{first_name}}, could you reply to the question above?" } }
```

Behaviour:
- If the contact has not answered `afterMin` minutes (5–1380) after the question was sent, send
  `text` once (fields filled), as a plain message, only inside the 24-hour window.
- The question keeps waiting afterwards (its own expiry / "no reply" path unchanged).
- Run history: the reminder appears as a sent message on the same step.

## C3. Action "Start another bot" (`start_bot`), status: done (423632c, deployed)

Saved as an action item:

```json
{ "id": "a_x", "kind": "start_bot", "bot": "b_123", "botName": "Welcome menu" }
```

Behaviour:
- Ends the current bot for this contact and starts `botId` from its first step (its published
  version), as if one of its triggers fired. Ignores that bot's keyword; respects its Off/Test/Live
  mode (Test: only test numbers).
- Guard: at most 3 hand-offs between bots in a row for one contact within 10 minutes (stops loops),
  then the step fails with "Too many jumps between bots".
- Run history: `Started bot “Welcome menu”` and the new bot gets its own run.

---

Builder side notes:
- C1 is already in the Triggers column as a locked card ("No reply from the team").
- C2 and C3 UI will be added behind "coming soon" until marked done.

## C4. More keyword match types, status: done (fa725d8, deployed)

Keyword trigger `match` gains: `"ends"`, `"not_contains"`, `"regex"` (besides `is`, `contains`, `starts`).
`regex` is case-insensitive; an invalid pattern never matches (builder validates it before saving).

## C5. Trigger "They send a photo, file or voice note" (`media_received`), status: done (fa725d8, deployed)

```json
{ "id": "t_x", "kind": "media_received", "mediaTypes": ["image", "document", "audio", "video", "location"], "next": "s_y" }
```
Starts when an incoming message is one of `mediaTypes` (empty = any of them) and no keyword
trigger matched it. Saves `media_url`, `media_type`, `media_caption` (and `location`, `location_address`
for a location) so later steps can use them. Run history: `Photo received`.

## C6. Lock a bot (`locked`), status: done (fa725d8, deployed)

`PATCH /bots/:id { "locked": true|false }` stored on the bot and returned in the list and the bot.
While locked the connector refuses draft saves and publishes with
`{ error: "locked", message: "This bot is locked. Unlock it to edit." }`. Switching Off/Test/Live
still works (so a live bot can always be stopped).

## C7. Copy a bot to another channel, status: done (fa725d8, deployed)

`POST /legacy/channels/:channelId/bots/:id/copy { "toChannelId": "..." }` (only channels of the same
owner). Creates a new bot on the target channel from the source draft: Off, same test numbers,
`name + " (copy)"`, webhook trigger secrets regenerated, Google Sheet / Razorpay / Pabbly connections
cleared (the target must connect its own). Returns the new bot summary.

## C8. Save a bot as a template for this account, status: done (df078a7, deployed)

`POST /legacy/channels/:channelId/bots/:id/template { "name": "Clinic booking", "blurb": "…", "emoji": "🩺" }`
stores a copy of the draft (connections and secrets stripped, test numbers removed) under the bot
owner. `GET /legacy/channels/:channelId/bot-templates` lists them (`[{ id, name, blurb, emoji, createdAt }]`),
`GET …/bot-templates/:tid` returns `{ draft, triggers }`, `DELETE …/bot-templates/:tid` removes one.
The New bot gallery shows them under "Your templates".

## C9. Question that takes several messages, status: done (a5d5c80 + df078a7, deployed)

Question step option: `"multi": { "doneWord": "done", "max": 10 }` (engine field names). Every message the contact sends is
added to the saved field (texts joined with a new line; files as a list of links in `{{field}}_files`)
until they send the word `until` (case-insensitive) or `max` messages, then the bot moves on.
The question's wait time / no-reply path still applies. Typical use: "Send all your photos, then type DONE".


---

## Engine notes on C1–C9 (engine team, 18 Dec)

- C1: also counts the team's replies seen in WhatsApp delivery reports. For best results the inbox should
  `POST /legacy/channels/:cid/bots/event { "kind": "agent_replied", "number" }` after an agent sends a message.
  Not fired while a bot is actively handling the chat (but fired during a human hand-over). Trigger line: `sla: no reply for 30 min`.
- C3: accepts `botId` (and old `bot`). Optional `step` to start the other bot at a given step. Data out: `started: "Started bot “X”"`.
- C4: `not_contains` is checked like a soft trigger (after taps and waiting questions), so it never interrupts a question.
- C5: `media_url` is the gateway's link when it gives one, else `whatsapp-media:<id>`; also `media_id`. Stickers are ignored.
- C6: the connector only accepts GET/POST from the app, so it's `POST /legacy/channels/:cid/bots/:id/lock { "locked": true|false }`.
  Refusals are HTTP 423 with the agreed body. Revert/restore is refused too.
- C7: also clears CTWA ad picks, tag ids and the assignee (they belong to the other channel); order / missed-call secrets regenerated.
- C8: remove is `POST /legacy/channels/:cid/bot-templates/:tid/remove` (no DELETE). `GET …/bot-templates/:tid` returns
  `{ template, draft, triggers }` with fresh secrets each time. Templates are shared by all channels of the same owner.
- C9: accepts `until` (or `doneWord`). Texts go to `{{field}}`, photos/files to `{{field}}_files` (one per line), total in
  `{{field}}_count`. When the wait time ends with something collected, it moves on (not the no-reply path).

## C10. Ready in the engine, needs UI (status: done in engine — UI requested)

Full shapes in `starbuz-channel-mcp/docs/engine-capabilities.md`. Summary:

1. **Condition operators**: `equals`, `not_equals`, `starts_with`, `ends_with`, `in_list` ("a, b, c"), `gte`, `lte`,
   `is_empty`, `not_empty`, `date_before`, `date_after`, `date_on`, `within_days`, `ago_days`; values may use `{{fields}}`.
   New fields: `last_message`, `time.hhmm`, `time.date`, `time.day`, `time.month`. AND/OR: groups are OR'd, each group `match: all|any` (already supported).
2. **Business hours** condition: `{ field: "business_hours", op: "is_open"|"is_closed", hours: { mon: "09:00-18:00", …, sun: "closed", holidays: ["2026-12-25"] } }`.
3. **Delay until open**: `{ type: "delay", untilOpen: true, hours }`.
4. **Jump back limit**: goto `maxLoops` (default 3) + `after` step.
5. **Hand-over timeout**: human action `timeoutMin` + `timeoutNext`.
6. **Number maths**: action `{ kind: "math", key, op: add|subtract|multiply|divide|set, value }`.
7. **For each**: step `{ type: "foreach", list, path?, max?, body, next }` with `{{item}}`, `{{item.x}}`, `{{item_index}}`, `{{item_count}}`.
8. **Lists** (data store): `/botlists` API + actions `list_take`, `list_find`, `list_add`.
9. **Order** and **Missed call** triggers (`order` with `statuses`, `missed_call`), link `…/botevent/<channelId>/<botId>/<secret>`; secret auto-set on draft save; last event via `hook-last?secret=`.
10. **System variables**: `{{tomorrow}}`, `{{time}}`, `{{weekday}}`, `{{last_message}}` (plus name, first_name, phone, now, today).

---
Engine extras already live (see starbuz-channel-mcp/docs/engine-capabilities.md): business-hours
condition, goto maxLoops/after, delay untilOpen, math action, for-each step, lists (botlists) and
list_take / list_find / list_add actions, human hand-over timeout. Builder UI: math and hand-over
timeout done; for-each, lists, business hours, goto loop guard and wait-until-open in progress.

---

## Round 2 (engine, 18 Dec) — all done in the engine (9b48000, deployed); UI requested

## C11. Send email step, status: done in engine (9b48000)

Action item: `{ "kind": "email", "to": "team@x.com, {{email}}", "subject": "New lead {{ticket}}", "body": "Name: {{name}}\n…", "html": true, "replyTo": "" }`
- `to`: up to 10 addresses (commas/spaces), fields allowed; invalid → step fails "“…” is not an email address."
- `html: true` sends a simple HTML version (line breaks, `**bold**`) next to the plain text.
- Uses the channel's own SMTP, saved in the connector (the password is never sent back):
  `GET /legacy/channels/:cid/botmail` → `{ mail: { host, port, user, fromName, fromEmail, replyTo, hasPassword, ready, shared } }`;
  `POST …/botmail { host, port, user, pass?, fromName, fromEmail, replyTo }` (pass kept when left out) or `{ clear: true }`;
  `POST …/botmail/test { to }` → `{ ok }` or 400 `{ message }` in plain words. 500 bot emails per channel per day.
- Not set up → step fails "Email isn't set up yet. Add your email (SMTP) details in Bots → Settings → Email."
- **Needs Mohit**: the panel's SMTP (Resend) password lives only in the panel; either he pastes the SMTP details in the new Email settings screen, or sets Railway variables `BOT_SMTP_HOST`, `BOT_SMTP_PORT`, `BOT_SMTP_USER`, `BOT_SMTP_PASS`, `BOT_SMTP_FROM`, `BOT_SMTP_FROM_NAME` on the connector (shared fallback for all channels).

## C12. Split into up to 5 paths + ticket numbers, status: done in engine (9b48000)

- Split step: `branches` may have 2–5 entries `{ id, pct, next }` (weights need not add to 100).
- Action `{ "kind": "ticket", "prefix": "NG-", "pad": 4, "start": 1, "counter": "ticket", "saveTo": "ticket" }` — per bot, per counter name,
  +1 each time; saves e.g. `NG-0001` to `{{ticket}}` (or `saveTo`). Data out `{ ticket: "NG-0001" }`.

## C13. Ask for address (WhatsApp address form, India), status: done in engine (9b48000)

Question step `{ "type": "question", "kind": "address", "text": "Where should we deliver?", "saveTo": "addr", "prefill": { "name": "{{name}}", "phone_number": "{{phone}}" } }`.
Sends WhatsApp's `address_message` (country IN; only Indian numbers can use it). The reply saves the one-line address to
`{{addr}}` and parts to `{{addr_name}}`, `_phone`, `_pincode`, `_house`, `_floor`, `_tower`, `_building`, `_street`, `_area`, `_city`, `_state`.
Retry / no-reply paths as for other questions. (Needs a live check on a real phone: Meta may limit this message to some accounts.)

## C14. Abandoned cart for the order trigger, status: done in engine (9b48000)

Order trigger status `"abandoned"` (Shopify `checkouts/create|update`, or any payload with `abandoned_checkout_url`, or `event: "abandoned_checkout"`).
Trigger option `"abandonAfterMin": 60` (0–2880). The engine waits that long; if an order arrives for the same number on any order link of
the channel's bots in the meantime, no reminder goes out. Saves `cart_url`, `cart_token`, `order_items`, `order_total`, `cart_completed` (yes/no).
"Any status" (empty `statuses`) does **not** include abandoned — the trigger must list it.

## C15. Usage numbers per bot, status: done in engine (9b48000)

`GET /legacy/channels/:cid/bots/usage?days=30` (1–90) →
`{ days, since, total: { runs, sent, finished, goals }, emailsToday, bots: [{ id, name, runs, sent, finished, goals, conversion (%), daily: [{ day, runs, sent, finished, goals }] }] }`.
"Goals" (conversions): mark a step `"goal": true` in the builder; a run counts once when it reaches any goal step. Counting starts now (no history before 9b48000).

## C16. Soak test, status: done (9b48000)

Offline suite runs 1,000 contacts through a 6-step bot: ~130 ms, heap +5 MB, no new timers, every run finished.

## C17. Bot folders and tags (gap study P1 #4), status: done in engine (1420e4a, deployed)

The Bots page groups bots into folders and shows tag chips. Please accept and return two fields:
- `POST /legacy/channels/:cid/bots/:id { folder?: string, labels?: string[] }` — `folder` up to 40 chars ("" = no folder); `labels` up to 8, each up to 24 chars.
  Allowed even when the bot is locked (organising is not editing).
- Include `folder` and `labels` in the bot list rows (`slim`) and keep them on duplicate/copy.
The builder already sends these; until this is done they are not saved.

Engine note (C17): `folder` is trimmed to 40 chars, `labels` de-duplicated, max 8 × 24 chars; both saved even on a locked bot (name/draft edits still get 423).

## C-PROMPT. Create or change a bot from a description, status: done in engine (86b441c + 328c2d5, deployed)

`POST /legacy/channels/:cid/bots/generate`
- Request: `{ prompt, botId?, templates?: [{name, language, preview}], fields?: [name], tags?: [name], team?: [{userId, name, email}] }`. Send the channel's approved templates, CRM fields, tags and team so the draft only uses things that exist (templates are used by name only). Works in English, Hindi, Hinglish, Marathi.
- Response 200: `{ bot: { name, draft }, summary, notes[], warnings[], repaired, changes? }`. `draft` is our saved format (triggers, steps, next/edges, `pos` kept in edit mode). **Nothing is saved** — show it as a draft; saving is the normal `POST /bots` or `POST /bots/:id { draft }`.
- Edit mode: pass `botId` + e.g. "add a question asking city after name"; `changes = { summary, added[], removed[], changed[] }` (each `{ id, title }`).
- `warnings[]` are plain sentences for the owner (things to connect or pick: Google Sheets, a template, a team member, an AI agent, a list to create; anything that was dropped).
- Errors: `400 no_ai` + message "Connect an AI provider in Connections to create bots from a description." · `400 prompt_required` · `429 too_many` (40 a day per channel) · `502 ai_failed` · `422 ai_bad_answer` (the AI gave no usable bot after one repair).
- Uses the channel's AI key saved for the AI reply step; the key never leaves the server. Takes 10–60 s: show a progress state.

## AG-1. Bot step "Hand over to an AI agent", status: done (b797fe1 by agent team + 328c2d5)

- Action item `{ kind: "agent", agentId, agentName }` — put it as the last item of its step. The bot run ends "Passed to an AI agent" and the agent takes the chat.
- When the agent hands back to the **same** bot (agent skill "start a bot"), the bot continues at that step's `next` (within 7 days); empty `next` = bot ends. Handing to a different bot starts that bot from its start.
- Builder: a picker of the channel's AI agents (`GET /legacy/channels/:cid/agents`), and a hint "When the agent is done, the bot continues from the next step".

## C-PROMPT-2. Generator gaps found by the builder, status: requested by builder

The builder now uses `POST …/bots/generate` for "Describe your bot" and "Change with a prompt". Compared with what the builder can edit, the generator (botgen.js) is missing:
- Action `{ kind: "agent", agentId, agentName }` (AG-1): add to ACTION_KINDS and SCHEMA, resolve `agentName` against the channel's agents like `start_bot` does with bot names, keep it last in its step.
- Message item `{ kind: "location_request", text }` (the builder shows it as "Send location button").
- Goal flag `"goal": true` on steps (C15), so "count bookings as goals" works from a description.
Everything else the builder offers (foreach, lists, email, ticket, address, business hours, wait until open, order/abandoned/missed-call starts) is already covered.

## AG-2. AI agents API (for the builder's agent picker and anything else), status: done (b797fe1, 045da10; app c8e76f9, c65f74c)

All under `/legacy/channels/:cid/agents` (app helpers in `src/services/agents.ts`):
- `GET` → `{ aiReady, tools, agents: [{ id, name, role, mode: off|test|live, knowledge, tools, stats }] }`. Use this for the "Hand over to AI agent" picker; show the mode next to each name (an Off agent will refuse the hand-over and the bot logs it).
- `POST` create · `GET/POST :id` · `POST :id/mode {mode}` (400 `no_ai` without an AI key) · `POST :id/remove` · `POST :id/test {text, history, draft}` (dry run, nothing sent) · `GET :id/runs?q=` · knowledge: `POST :id/knowledge {kind: text|faq|url|file|csv}`, `GET/POST :id/knowledge/:docId`, `POST :id/knowledge/:docId/remove`, `POST :id/search {q}`.
- Ids: agents `ag_` + 12 hex, knowledge `kd_` + 12 hex. The bot action may also name the agent (`agentName` or `agentId` = name); it is matched by id first, then by name.

## AG-3. How agents and bots share a chat, status: done

- Bots always go first. An agent starts only when: a keyword of the agent matches (checked before bot keywords and starts), a bot hands over (AG-1), or no bot answered and the agent has "every new chat" / "any message no bot answers" on.
- While an agent holds the chat (until hand-over, hand-back, STOP, switch-off, or its idle time, default 60 min), every message goes to the agent (bot keywords and starts are not checked). A waiting bot question still gets its answer first. Agent keywords are checked before bot keywords.
- Agent hand-back to a bot = `startBot` (same bot continues after the AI step, see AG-1). Agent hand-over to people = assign (optional member) + bots quiet for the chosen hours, same as the bot "Talk to a person" action.
- Test mode: the agent only ever answers its test numbers; everyone else falls through to bots/team.
- UI rule kept: the screens say "AI provider", never the vendor's name.

## Round 3 (engine, 18 Dec): all done in engine (226a969, deployed)

## C-PROMPT-2. Generator covers more of the builder, status: done (226a969)
The generator now produces: the "Hand over to an AI agent" action (linked by name to the channel's agents), the `location_request` message item (WhatsApp's "Send location" button), `"goal": true` on success steps, `board` actions, and the `chat_opened` / `incoming_call` starts.
New optional request field: `boards: [{ field: "lead_stage", columns: ["New", "Qualified", "Won"] }]` (the dropdown fields shown on the Board), so it uses real column names. Please send it along with `templates`, `fields`, `tags` and `team`.

## C18. Chat opened trigger (unlock `chat_opened`), status: done in engine (226a969)
`{ kind: "chat_opened", next }` fires when a chat marked done gets a **new customer message**, once per close. "Done" comes from the inbox's `chat_closed` event (already sent) or the bot's own Close action.
Please make the inbox send `{ kind: "chat_opened", number }` to `/bots/event` when the team reopens a chat by hand: that only clears the mark (no bot starts). Priority: keywords, button taps and a waiting question come first.
Builder hint: "Starts when a chat you marked done gets a new message from the customer."

## C19. Incoming WhatsApp call trigger (`incoming_call`), status: done in engine, may not fire on this setup (226a969)
`{ kind: "incoming_call", when: "ringing" | "missed" | "ended", next }`. Saves `{{call_status}}` (ringing/missed/ended), `{{call_duration}}`, `{{call_time}}`. It runs once per call and ignores calls the business made.
**Why it may never fire here:** calls reach bots only if the gateway forwards Meta's Calling webhook (`calls`). The gateway's webhook events are incoming, sent, delivered, read, failed, deleted, template, account, phone_number and outgoing; there's no call event. The calling API docs only cover settings and making calls. The engine is ready and logs "call event" the first time one arrives.
Suggested UI: unlock it with the note "Works when WhatsApp calling is switched on for this number and your WhatsApp provider passes call events on. For call-centre numbers use **Missed call**." Or keep it locked: lead's call.

## C20. Move on the board (`board` action), status: done in engine (226a969)
There's no board/stage API in the gateway docs, but the app's Board is a dropdown CRM field whose options are the columns. So: `{ kind: "board", field: "<dropdown field key>", column: "<option>" }` sets that field through the normal CRM queue (`create: false`, so it never makes a new field). `{{variables}}` work in `column`.
Builder: pick the board from `boardFields()` and the column from that field's options.

## C21. Order and missed-call links use the right host, status: checked, no change needed (engine side)
The UI builds `${env.legacyUrl}/botevent/...` and `/bothook/...`. Every bot API call the builder makes already goes to `env.legacyUrl`, and those routes are served by the same connector (`https://starbuz-channel-mcp-production.up.railway.app`, the same URL pinned in the Android build). So the host matches by construction, and a wrong host would break the whole builder, not just the links.
**One real gap (UI side):** a new order / missed-call / webhook trigger has no `secret` until the bot is saved, so the copied link ends in `/` and doesn't work. Fix either way: (a) hide the copy button until saved and re-read the bot, or (b) make the secret in the builder (24 lowercase hex characters); the engine keeps a valid one and replaces anything else.
