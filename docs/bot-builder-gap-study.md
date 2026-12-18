# Bot builder gap study: old panel → WA Starbuz builder (18 Dec 2026)

Sources:
- Read-only look at the old panel (wa.starbuz.co → Chatbots) on 18 Dec 2026. Nothing was saved, toggled or published there.
- Earlier hands-on notes in `docs/bot-studio-research-ctwa-oldpanel.md` and `docs/bot-studio-proposal.md` (13 Dec).
- Our own catalog: `src/components/bots/catalog.ts`, `StepEditor.tsx` and `TriggerEditor.tsx`.

## 1. Old panel inventory

**Chatbots menu.** Analytics (task quota: allotted, consumed and remaining, with grants by admin), Chatbots (flow list), Data Stores, Bot Fields and Templates (flow templates).

**Flow list.**
- Columns: on/off switch, channel type, name, trigger badge, tags, folder, created date.
- Search, filters and folders. Create and Unlock Botflow buttons.
- Row icons: open, test QR, report, clone.
- Row menu: Rename, Move to folder, Share, Apply for public template, Migrate workflow, Delete, Lock workflow.

**Editor top bar.** Name, enable switch, Share Flow, Refresh fields (super fields / bot fields), Add field, version picker (V1…), notes, history, Save Workflow. Canvas zoom, plus a magic-wand auto-arrange.

**Bot types.** WhatsApp, Web chat, Facebook Page and Instagram.

**Triggers.**
- New message, match keyword, hot keywords.
- Inbound webhook.
- Click-to-WhatsApp ads (channel + Meta ad ids).
- Payment complete and payment failed.
- Mini-app submission.
- Missed call.
- User phone number received.
- Ecom: new order and order status update.

**Keyword conditions.**
- Text operators: is / is not / contains / doesn't contain / starts with / doesn't start with / ends with / doesn't end with / match pattern (regex).
- Message type: is image / video / document / audio / voice / location.
- Conditions can be combined with AND and OR groups.

**Steps** (quick "+" menu):
- **AI agent:** trained AI, AI smart wait, intent detector, language detector, data collector.
- **Send message:** text, image, multiple images, video, document, audio, location, contact, template, payment, order status, single product, catalog, multi product, carousel, request contact info, CTA URL, web chat link.
- **Ask question:** all of the above plus address, interactive button/list/dynamic, location request, WhatsApp Flow and mini-apps. It offers single or multiple replies, save to field, validation (text, media types, address, flow, email, location, regex), retry message, attempts and waiting time. It has no-input, no-match and delivery-failed branches.
- **Native tools:** typing, save WhatsApp number, send Meta conversion event, smart wait, working hours, goto, assign agent, save variable, stay in session, pause automation.
- **Native apps:**
  - CRM: tags with create-if-missing, custom/system field update/get/delete, search contact, block chat, open/close chat, assign agent, template/session send.
  - Calendar, ecommerce, reward points, ticket QR, data store manager.
- **Formatter:** text, date.
- **Popular apps:** task bot, Google Sheets, Razorpay, Zoho Books, OpenAI/ChatGPT, Shopify (+ abandoned cart).
- **Automation apps:** webhook, splitter (% routes), workflow counter, external API call, delay, iterator (loop over a list), data forwarder, go to, data store.
- **Other:** code execution, Instagram follower check.

**Canvas.**
- Drag anywhere, auto-arrange.
- Line menu: router + filters on lines, insert action, add note, delete connection.

## 2. What we already have
- **Triggers:** keyword, any message, no-keyword fallback, first message of the day, new contact, phone received, opt-out, CTWA (with Meta Ads picker), broadcast button, template delivered, inbound webhook, Google Sheet row, Razorpay events, Pabbly, schedule, date-based, and CRM tag/field/assign/close.
- **Coming soon:** order, chat opened, SLA, missed call, incoming call.
- **Messages:** text/buttons, list, media, link button, template, location, contact, carousel, product(s), catalogue.
- **Questions:** text, choices, email, phone, number, date, location, file, dynamic choices, pattern. Plus an AI collector, retries and failure paths.
- **Logic:** condition, working hours, router, filter, stay, A/B split, wait, typing, format, go to, wait-until-date.
- **Actions:** save/clear field, CRM field, tag, assign, close, pause, human hand-off, opt-out, Razorpay ×4, webhook/Pabbly, Google Sheets, Meta event, AI reply/intent/language/extract, team alert.
- **Studio:** draft/publish, versions with restore, autosave, undo/redo, live phone preview, test numbers, run history with data in/out and re-run, auto-retry, step numbers.

## 3. Gaps, prioritised

### P1: high value, users will feel the difference

1. **Keyword operators and message-type triggers.**
   - **What:** in the Keyword trigger, offer a single "How to match" picker: Exactly, Contains, Starts with, Ends with, Doesn't contain, Pattern. Add a "Message type" trigger: someone sends a photo, video, file, voice note or location. A "Then" path can use the saved media link and type.
   - **Typical use:** "send a photo of your prescription" bots.
   - **Work:** TriggerEditor/catalog (app) and keyword matcher in bots.js (engine).
2. **AND/OR condition groups.**
   - **What:** the Condition step shows rows like "City is Pune AND Lead status is hot", with a clear "+ And" / "+ Or group" control, and plain sentences in the card summary.
   - **Work:** StepEditor condition UI (app) and evaluate groups in bots.js (engine).
3. **Loop over a list (iterator).**
   - **What:** a "For each item" step takes a list from a webhook/sheet reply (e.g. orders), runs the inner steps for each item (max 20), and exposes `{{item.x}}`.
   - **Use:** sending each order status or product.
   - **Work:** engine loop node + a simple card UI.
4. **Bot folders, tags, search and lock on the Bots page.**
   - **What:** folders on the left, a search box and tag chips on each bot card. A "Lock" option makes a bot read-only, so a teammate can't edit a live bot by mistake.
   - **Work:** app bots list + bot metadata in the connector.
5. **Share / copy a bot to another channel and a template gallery.**
   - **What:** a "Copy to another channel" option in the bot menu (the same owner's channels), and "Save as template" so it appears in New bot → templates for that agency.
   - **Work:** connector endpoint to copy bot JSON; app menu and gallery.
6. **Data store (simple table the bot can read/write).**
   - **What:** a "Lists" page with small tables (e.g. coupon codes, store branches, slots). Steps: "Find in list", "Add to list", "Take next unused" (e.g. hand out a unique coupon).
   - **Value:** no Google Sheet setup needed.
   - **Work:** engine store + actions; app page with an editable grid.
7. **Missed call and order triggers (unlock the 'soon' items).**
   - **What:** connect missed-call numbers and new order / order updated (Shopify/WooCommerce/Razorpay order), so "thank you for your order" and abandoned-cart flows work.
   - **Work:** engine webhooks + trigger UI.
8. **Ask question: multiple replies and wait time.**
   - **What:** let a question accept several messages (e.g. "send all photos, then type DONE") and set how long to wait before the no-reply path (minutes/hours). Show both as plain settings.
   - **Work:** engine + StepEditor.

### P2: useful

9. **Shopify / WooCommerce** order lookup and abandoned-cart recovery, as an app with an order-status action. Most Indian D2C stores use these.
10. **Google Calendar / booking slots:**
    - "Offer slots" sends a list of free times from a calendar or a simple slot list.
    - "Book slot" saves the booking and sends a confirmation.
    - Fits clinics, coaches and salons.
11. **Email step (SMTP already set up in the app):** "Send an email" to the team or the customer, with fields.
12. **Request contact info / address message:**
    - "Ask for address" uses WhatsApp's native address form (India) and saves the parts to fields.
    - Also a "send multiple images" option in the media step.
13. **Workflow counter / split by %:** we have A/B; add "split by percentage, 3+ ways" and a counter field that increases each run (for lottery or numbering, e.g. ticket no.).
14. **Ticket / reward points:**
    - A "Generate ticket number" action using a counter with a QR image link.
    - An "Add points" action to a points field.
15. **Bot task usage on the bots page:** show this month's runs/messages per bot and channel totals. The old panel's Analytics shows only the quota.
16. **WhatsApp Flows (forms) in questions:** pick an approved WhatsApp Flow, send it, and save the submitted values to fields.

### P3: later / niche
17. **Zoho Books** (invoice on payment), only if clients ask. Most small users don't need it.
18. **Web chat, Facebook and Instagram bots:** the same builder on other channels; large work, later.
19. **Code step:** custom JavaScript is risky for non-technical users. Keep "Format text" and webhooks instead. Skip.
20. **Instagram follower check, task bot:** niche, skip.

**Apps recommended:** Google Sheets (done), Razorpay (done), Shopify, WooCommerce, Google Calendar, email/SMTP, OpenAI-style AI (done), Pabbly (done), Meta Ads (done). Zoho Books only on demand. Skip the rest.

## Notes for the builder team
- The old panel hides settings behind double-click side panels and tiny cards. Keep our inline cards and plain labels.
- Every new step must show in the phone preview and in run history Data in / Data out.
- New CRM actions use the owner's CRM key path in bots.js (`crmDirect`). Tag changes use the tag ids the builder saves (see the 18 Dec fix).
