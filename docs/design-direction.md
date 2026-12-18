# WA Starbuz design direction

Who uses it: small-business owners and their staff in India (coaches, clinics, shops, academies) who answer customers on WhatsApp all day, often on a phone, often not technical. They open the app to see who wrote, reply fast, tag the lead, and send the next campaign.

The job of the design: make a busy inbox feel calm and in control. Fewer boxes, clearer type, one obvious next action per screen.

## The idea: "Pine and marigold"

A calm, deep pine-green base that says "WhatsApp business" without copying WhatsApp, warmed by one marigold signal colour that only appears where something needs the person (unread, waiting, needs reply, low wallet). Everything else is quiet neutrals. The memorable thing is the contrast between the dark pine menu and a bright, airy working area, plus the marigold "needs you" signal. Nothing else competes with it.

Each account can still have its own colour (Settings > account colour). When set, it replaces pine everywhere the primary colour is used, including the menu rail. Marigold stays fixed: it means "needs you" in every account.

## Colour

Semantic roles only. Screens never use raw hex; they use `colors.<role>` from `useTheme()`.

| Role | Light | Dark | Use |
|---|---|---|---|
| background | #F4F6F5 | #0A1311 | App canvas |
| surface | #FFFFFF | #111C19 | Cards, sheets, inputs |
| surfaceAlt | #EDF1EF | #18251F | Inset fills, secondary buttons, chips |
| surfacePressed | #E2E8E5 | #213129 | Pressed / hover |
| border | #E1E7E4 | #22312C | Hairlines |
| borderStrong | #C9D3CE | #33463F | Input outlines, focus-adjacent |
| text | #0F1F1B | #EEF4F1 | Body and headings |
| textMuted | #4F625C | #A9BAB3 | Secondary text |
| textFaint | #8A9A94 | #74867F | Hints, timestamps |
| primary (pine) | #0B7A5E | #2BB38C | Main actions, selection, links |
| primaryStrong | #075C47 | #4CCBA4 | Pressed primary |
| primarySoft | #E3F3EC | #0F2C24 | Selected rows, soft buttons |
| signal (marigold) | #E8920C | #F5B23D | Unread, waiting, needs reply |
| signalSoft | #FFF3DD | #33260C | Background of signal badges |
| success / warning / danger | green / amber / red, soft variants | | Status only |
| rail | #0C2A23 | #07130F | Desktop menu rail |

Rules
- One primary button per view. Everything else is secondary (surfaceAlt) or ghost.
- Status colours (success, warning, danger) are for status, never decoration.
- Marigold only for "needs your attention". Never for buttons.
- Contrast: text on surface at least 4.5:1. White on primary at least 4.5:1 (pine #0B7A5E passes).

## Type

One family: **Figtree** (friendly, very legible at small sizes on cheap Android phones, clear numerals). Weights 400, 500, 600, 700, 800.

| Token | Size / line | Weight | Use |
|---|---|---|---|
| display | 30 / 36 | 800 | Rare: empty-state headlines, onboarding |
| h1 | 24 / 30 | 700 | Page titles |
| h2 | 18 / 24 | 700 | Section titles, sheet titles |
| h3 | 16 / 22 | 600 | Card titles, list names |
| body | 15 / 22 | 400 | Default text |
| bodyStrong | 15 / 22 | 600 | Emphasis inside body |
| caption | 13 / 18 | 500 | Secondary lines, timestamps |
| micro | 11 / 14 | 600 | Badges, tiny counts. Sentence case, never all caps |

Rules
- Sentence case everywhere ("Save changes", not "SAVE CHANGES"). No tracked-out caps labels.
- Numbers that line up (money, counts, times) use tabular figures.
- Line length under 80 characters for any paragraph.

## Space, shape, depth

- Spacing scale: 4, 8, 12, 16, 20, 24, 32, 48. Page side padding 16 on phone, 24 on desktop.
- Radius has hierarchy, not one value for everything: controls (inputs, buttons) 12, chips and badges pill, cards 16, sheets and dialogs 22.
- Depth: cards are flat with a hairline border; shadows are only for things that float (menus, sheets, toasts, the open rail).
- Touch targets at least 44 px tall.

## Icons

lucide icons, 20 px in lists and menus, 18 px inside buttons, stroke 2 (1.75 at 24 px and above). Icon colour follows text colour; never colour icons for decoration.

## Motion

Only in answer to the person: sheets slide, toasts rise, the rail widens on hover, pressed things dip slightly (scale 0.98). 150 to 220 ms, ease-out. No entrance animations on page load. Respect reduced motion.

## States

- Loading: skeleton rows the shape of the real content (not spinners) for lists; a spinner only inside a button that is working.
- Empty: one plain sentence saying what will appear here, and one button for the next action. No sad illustrations.
- Error: say what happened and what to do, in plain words, with a "Try again" button. Never show codes, JSON or stack traces.
- Success: a toast at the bottom ("Chat transferred to Pooja"), shown 3.5 to 6 seconds, closed with a tap. Never a blocking "OK" dialog.
- Failures and anything that asks the person to act always use a dialog with OK, even when a screen calls `toast()`.
- Confirm dialogs only for things that cannot be undone, with the action named on the button ("Delete contact").

## Components (shared, in `src/components/ui`)

Button (primary, secondary, ghost, danger; sm, md, lg), Input, Card, Chip, Badge, Avatar, Sheet, Dialog, Toast, Skeleton, EmptyState, Screen + page header, Tabs/segmented. Screens compose these; they do not restyle them locally.

## Page header

Every page header has the same shape: title (h1), an optional one-line subtitle, then actions on the right.

- At most one main action, as a solid button with a verb ("New campaign"). Pass it as `action` to `Screen`.
- Other actions are quiet icon buttons with a label for hover and screen readers. Pass them as `actions`.
- On phones the main action keeps its icon only when it has one, so the title has room.

```tsx
<Screen title="Campaigns" subtitle="12 sent this month" action={{ label: 'New campaign', icon: <Plus size={18} color={colors.onPrimary} />, onPress: create }}
  actions={[{ label: 'Export', icon: <Download size={18} color={colors.text} />, onPress: exportCsv }]} />
```

## Colour roles for text

- `primary` is a fill (buttons, selected pills); white text on it always reads. For small text and links on cards use `primaryText` (Text `tone="primary"` already does).
- Marigold: `signal` is a fill with `onSignal` text; marigold words or numbers on cards use `signalText`.
- Text on success or danger fills uses `onStatus`.
- Contrast: every pair above is at least 4.5:1 in light and dark (checked with WCAG formulas).

## Words

Plain words a shop owner would use: "Contacts", "Send", "Needs reply", "Wallet balance". No product names of other tools, no technical terms (API, webhook, token, JSON) in the interface.

## Requests
- (Inbox/CRM, member 2) Please add colour roles `signal`, `signalSoft` and `onSignal` (dark text that reads on marigold, about #1F1400 light and dark). The inbox unread badge and waiting times already read `colors.signal`/`colors.onSignal` and fall back to `warning` until they exist.
- (Screens, member 3) The sign-in screens now use a pine night sky (AuthShell) to match the menu rail. The logo in `src/components/Brand.tsx` (shared, yours) is still royal blue (#2E7BFF → #002A73 gradient mark, blue "sky" text). Please decide whether the mark moves to pine/marigold so the first screen people see matches the app.
- (Member 3, note) 22:55: the shared checkout's `node_modules` had become a link to itself (nothing installed). It now links to `/home/claude/wt-m3/node_modules` (a full `npm ci`). Please don't delete that folder; run `npm ci` in a checkout before relinking.
- (Member 3, phones) `Screen`'s pinned `footer` (campaign wizard Back/Next, template editor Save/Submit) is not lifted above the on-screen keyboard: there is no keyboard avoidance in `Screen`. The app already uses a keyboard-aware scroller for sign-in (`AuthScroller`, `bottomOffset`). Please give `Screen` the same, e.g. wrap the footer in `KeyboardStickyView` (react-native-keyboard-controller) or a `KeyboardAvoidingView` on iOS, so the main action stays reachable while typing.
- (Member 3, for member 2) `src/components/GetStarted.tsx` is the first-run checklist (connect number, contacts, approved template, first bot, first campaign). It ticks itself from real data, hides when all done or closed (per account, on this device) and renders nothing until its data is known. It is on the More tab now; please also place `<GetStarted />` at the top of the inbox list header (the landing screen), since inbox is yours.

### Status 19 Dec, 02:30 (lead)
- Done: `signal`/`signalSoft`/`onSignal` roles; pine/marigold logo; keyboard-safe `Screen` footer; Get started on the inbox; 28 newest keys in all 16 languages.
- Colour audit result: remaining hard-coded whites are on always-dark surfaces (rail, hero, media viewer, photo overlays) or WhatsApp's own preview colours, so they are intended. Empty-state icons are recoloured centrally (now `primaryText`).
- Per-screen follow-ups (small): `whatsapp/send.tsx`, `segments.tsx`, `search.tsx`, `board.tsx`, `campaigns/index.tsx`, `trash.tsx`, `share.tsx` pass `color="#fff"` to empty-state icons — harmless (EmptyState recolours) but use `colors.primaryText` when next editing. `Chip`/`Button` whatsapp tone uses fixed greens: fine in both modes.
- Fixed: button inside a button in Custom fields (edit pencil) and the inbox filter menu (count chip).
- Member 2 (02:40): editing empty-state icon colours in segments.tsx, search.tsx, board/*, trash.tsx, inbox.tsx, contacts.tsx, and checking nested buttons in LeadTable.tsx and ChatView.tsx. Lead: please leave these files to me. Done (f6f8ceb): empty-state icons use `primaryText`; LeadTable column picker row is the checkbox (no nested button). ChatView has no nested buttons (the select overlay is a sibling). The contacts table row still holds its own tick box and chat button as separate targets, which is intended. Files released.
- (Member 3, 19 Dec) Editing `campaigns/new.tsx` (test-contact picker: the clear ✕ was a button inside the picker button; now a row with two sibling buttons), `campaigns/index.tsx` and `whatsapp/send.tsx` (empty-state icons to `primaryText`, send-button icons to `onPrimary`), plus settings `language.tsx`, `accounts.tsx` and `channels/[id].tsx`. Lead: please avoid these files until my next commit lands.

### Team members — plan for Mohit to decide (member 3, 19 Dec)
What the CRM already offers (owner's CRM key, `/crm/...`): list, view, add, edit, switch off and delete team members (`/crm/team`); list, add, edit and delete roles with their permissions (`/crm/roles`); and a one-time sign-in link per member (`/crm/team/:id/login`). Adding a person needs name, email, a password (8+ characters) and a role — there is no "email them an invite" call.
Proposed Settings → Team page (plain words):
1. List: name, email, role, Active/Off switch, last seen if available.
2. "Add a teammate": name, email, role picker. We create a strong temporary password and show a "Copy sign-in details" box (email + password + app link) to send on WhatsApp; they change it after signing in. (Decision needed: is a copied password acceptable, or should we wait for an email-invite feature from the vendor?)
3. Roles explained in one line each (e.g. "Agent: sees only chats given to them", "Manager: all chats and contacts, no billing"), with "Make a role" for custom permissions.
4. Remove a teammate = switch them Off first (keeps their chat history); full delete behind a confirm.
5. Skip the magic sign-in link in the app (safety: it signs in as that person).
Open questions for Mohit: (a) copied temporary password OK? (b) which ready-made roles to offer? (c) owner-only page, or managers too?

### Dark-mode shell contrast check (19 Dec, lead)
Checked against WCAG AA in dark mode: page/card text 16.9 and 8.6, rail labels 9.0 (6.9 on the active item), header white 12.5 and muted 6.3, toast 15.3, low-wallet strip (marigold on soft) 8.0 / danger 5.6, tab-bar labels 8.6, inverted badge 9.8. Fixed: faint text lifted to #80928B (4.8 on raised cards, was 4.1); toast status icons now sit on a page-coloured disc (danger icon was 2.8 on white); tab bar's open-section icon and the desktop header's main button text use primaryText; desktop header's secondary buttons use primaryStrong instead of an off-palette navy; Get started ticks use onStatus (white on the light dark-mode green was 1.9).
