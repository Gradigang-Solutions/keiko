# 12 · ⌘P Command palette

Runs **commands**. Every action in Keiko is a command in one registry; the palette is one interface to it (the AI's tool calls are another). Inspired by Monkeytype's palette: settings commands open nested option lists and show their current value.

Mockups — desktop: [⌘P palette](../design/mockups/12-command-palette/desktop/S2-command-palette.html) · [Filtering](../design/mockups/12-command-palette/desktop/S3-filtering.html) · [Options with live preview](../design/mockups/12-command-palette/desktop/S4-options-preview.html).

---

## 1. Layout

Centred modal, 640 px wide, 96 px from the top, over the dimmed current screen. Input row (58 px, Fuji `>` prompt) · list · footer.

## 2. Elements

| Element | Behaviour |
|---|---|
| Prompt | `>` in the accent + "Run a command…". Distinguishes it from ⌘K. |
| Groups (empty query) | Recent · Navigate · Cards · AI · Appearance (… all categories). |
| Command row | Icon · name · location (e.g. "Settings › Scheduling") · current value for settings (90%, Match system, Fuji with swatch) · shortcut · › if it opens options. |
| Active row | Accent tint + the **command id** in mono (`review.start`, `settings.review.retention.set`). |
| Filtering (S3) | By path, then fuzzy: a row's path (its location, or its group, then its title: "Settings › Appearance › Theme") as one run of letters or its words in order, or its id (`settings.appearance.theme.set`), ignoring case, spaces, dots and arrows; else its title's letters in order (matched letters in the accent). Fallback line: "Ask AI to run something that isn't here" ⌘↵. |
| Options (S4) | Selected command becomes a breadcrumb chip in the input ("Accent colour ›"); list of options with the current one checked; moving the highlight **live-previews** the option; note "Previewing Ai-iro. ↵ apply, Esc keep Fuji". |
| Footer | ↑↓ Navigate · ↵ Run · → Open options (S2/S3) · ← Back · ↑↓ Preview · ↵ Apply (S4). Right: "412 commands · also available to Ask AI". |

## 3. Behaviour

- Commands that change data (cards, decks, topics) show the same confirmation/preview as when the AI runs them; settings commands apply instantly.
- Recent commands float to the top.
- Unavailable commands (e.g. "Undo last grade" outside Review) are hidden, not disabled.

## 4. Command model (for the catalog)

Each command defines: `id` · label · location/category · icon · shortcut · parameters · current value (for settings) · options (enumerable or free input) · availability (where it can run) · `mutates` (needs confirmation) · undo.

## 5. Open questions

1. ~~Parameter entry~~: the palette lists what runs directly, settings, and commands acting on one deck or topic; a setting without options takes its value typed in the palette, and Open deck, Open topic and Study a deck pick the item first. Commands needing more stay in their screens' menus.
2. ~~Mobile equivalent~~: none; the palette is for the desktop (More's Commands entry was dropped in M3b · F7).
3. Ranking: recent commands first, then by kind; a filter ranks by fuzzy match (letters in a row and at word starts count more).

## 6. Decisions log

- Built (W8, 2026-10-13): Recent (the last five run, kept per library on the device), then Navigate, Create, Review, App, Sync & account and Settings; a setting shows its value and opens its options (current one checked), Appearance's previewed live as the highlight moves (`ui.settingPreview.set`) until Enter applies or Esc keeps the current one; a setting without options (a number, a time, steps) opens its Settings page. Destructive commands, screen-specific `ui.*` commands and the AI's settings aren't listed. An unavailable command says so. "Ask AI to run something" waits for `packages/ai`.
- Changed (M3b · F7, 2026-10-14): no Commands entry in More: a phone has no keyboard, and its screens reach the same commands.
- Changed (M3b · F4, 2026-10-14): a setting without options (a number, a time, steps) takes its value typed in the palette (retention in percent, steps separated by spaces), refused with a message when out of range; Open deck…, Open topic… and Study a deck… pick the deck or topic from a list first.
- Changed (M3b · F4, 2026-10-14, owner's request): search by path: "settings" lists every setting, "settings appearance" Appearance's, "navigate deck" the deck commands, "settings.review" an id's start; case, spaces and dots don't matter. Path matches come before a title's fuzzy match.
- Changed (M3b · F4, 2026-10-14, owner's request): Go to More isn't listed: More is the phone's screen, and the palette is for the desktop.
- Changed (M3b · F4, 2026-10-14, owner's request): picking a deck or topic matches its path's letters in order, separators aside ("chemacid" finds `chemistry::acids`), the best matches first; `::` counts as a word start.
- Changed (M3b · F4, 2026-10-14, owner's request): groups in the order people come for them: Recent, Create, Review, Sync & account, Settings, then Navigate (Search with it) and App (Undo, Redo) last.
- Changed (M3b · F4, 2026-10-14, owner's notes): Sync & account lists Edit profile and New recovery key (signed in; they open over any screen, the key after a fresh sign-in); Settings lists Edit preset… (pick the preset, its settings open); a number setting typed in the palette shows its bounds ("Between 70% and 99%"); a Keyboard shortcuts group, after Settings, lists every command with a key: choosing one records the next keys pressed (Esc cancels, Backspace resets to the default; keys another command uses are refused with its name).
- Changed (2026-10-15, owner's request): not on Review: the palette belongs to the app shell, and Review is a focus mode outside it (⌘P does nothing there). Closed, it reads no decks: the deck list it picks from counts each deck's due cards again after every grade, and did so behind every review.
- Added (2026-10-17, owner's request): Navigate lists **Open note type**: pick a note type (those that can change; built-in ones have no page) and its page opens.
- Added (2026-10-17, owner's request): **Export…** (`ui.export.open`, in App) opens the Export dialog: the export of Settings → Import & export, its choices the same.
- Fixed (2026-10-18, owner's report): a setting made of several fields (the daily and streak reminders: a switch and a time) isn't listed: typing it showed "[object Object]". The palette lists the settings it can set, from options or as one typed value. The reminders come back with notifications.
- Built (A6b, 2026-10-18): "Ask AI: …" under the matches while something is typed and AI is on, and ⌘↵ (`ui.palette.askAi`): a new Ask AI chat with what's typed sent at once.
- Fixed (2026-10-18, owner's report): every command's title is in every interface language; 172 had only English, so the palette mixed French rows with "Interface language".
- Added (2026-10-20, owner's request): in Appearance's options (Theme, Light theme, Dark theme…), holding Shift hides the palette and its dim to see the highlighted option on the whole app; ↑ and ↓ still move through the options, and letting go (or any other key) brings the palette back. The footer says so.
- Changed (2026-10-21, logic-quirks audit F22): what the palette lists, under which heading, what a command picks first (a deck, topic, preset or note type) and a setting's page and unit come from the commands themselves (`command.list` with `meta`), not lists of ids kept here. What it shows is unchanged.
