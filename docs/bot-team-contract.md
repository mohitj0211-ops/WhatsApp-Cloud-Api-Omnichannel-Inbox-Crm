# Bot team contract (builder UI ↔ engine)

The builder (app repo, `src/components/bots`, `src/services/bots.ts`) saves a flow; the engine
(`starbuz-channel-mcp/src/bots.js`) runs it. Anything new is agreed here first.
The UI shows an item as "coming soon" until its status here is **done** (engine deployed).

Status values: `requested` → `in progress` → `done (commit)`.

---

## C1. Trigger "No reply from the team" (`sla`), status: requested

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

## C2. Question reminder, status: requested

Saved on a question step (optional):

```json
{ "type": "question", "...": "...", "remind": { "afterMin": 60, "text": "Just checking: {{first_name}}, could you reply to the question above?" } }
```

Behaviour:
- If the contact has not answered `afterMin` minutes (5–1380) after the question was sent, send
  `text` once (fields filled), as a plain message, only inside the 24-hour window.
- The question keeps waiting afterwards (its own expiry / "no reply" path unchanged).
- Run history: the reminder appears as a sent message on the same step.

## C3. Action "Start another bot" (`start_bot`), status: requested

Saved as an action item:

```json
{ "id": "a_x", "kind": "start_bot", "botId": "b_123", "botName": "Welcome menu" }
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
