# 08 · Settings

All app preferences, one section per page, sharing one layout.

Mockups — desktop: [General](../design/mockups/08-settings/desktop/08d-general.html) · [Review](../design/mockups/08-settings/desktop/08a-review.html) · [AI assistant](../design/mockups/08-settings/desktop/08b-ai-assistant.html) · [AI request log](../design/mockups/08-settings/desktop/08c-ai-request-log.html) · [Appearance](../design/mockups/08-settings/desktop/08e-appearance.html) · [Keyboard shortcuts](../design/mockups/08-settings/desktop/08f-keyboard-shortcuts.html) · [Sync & account](../design/mockups/08-settings/desktop/08g-sync-account.html) · [Import & export](../design/mockups/08-settings/desktop/08h-import-export.html). Mobile: [Settings](../design/mockups/08-settings/mobile/M11-settings.html) · [AI assistant](../design/mockups/08-settings/mobile/M11b-ai-assistant.html) · [AI request log](../design/mockups/08-settings/mobile/M11c-ai-request-log.html) · [General](../design/mockups/08-settings/mobile/M11d-general.html) · [Appearance](../design/mockups/08-settings/mobile/M11e-appearance.html) · [Sync & account](../design/mockups/08-settings/mobile/M11f-sync-account.html) · [Import & export](../design/mockups/08-settings/mobile/M11g-import-export.html).

---

## 1. Layout (shared)

| Region | Size | Behaviour |
|---|---|---|
| App shell | Sidebar | Standard. |
| Section list | 200 px, beside the section's content in the centred column: the page's title and subtitle above both, the list starting level with the first group and sticking at the top as the page scrolls | General · Review · AI assistant · Appearance · Note types · Keyboard shortcuts · Sync & account · Connected apps · Import & export · History. Current section is a white pill. Always shown. The AI request log and a note type's page take the screen's width without it, each with its way back (← AI assistant, ← Note types). |
| Content | Max 760 px (request log: wider) | Title (Newsreader 34 px), optional subtitle, then **groups**. |
| Group | Title + optional caption, then a card of rows | Row = label + description on the left, control on the right; hairline between rows. |

Controls used: dropdown value, segmented control, switch (with a locked variant showing "Always on"), slider + numeric field, swatch picker.

---

## 2. General (08d)

| Group | Rows |
|---|---|
| Language & region | Interface language (System by default: the device's preferred language; or one of English, Français, Español, Deutsch, Italiano, 日本語, 中文（简体）, 한국어, Русский, العربية, each named in its own language) · Week starts on · Next day starts at (04:00) |
| Startup | Open on (Home) · Resume unfinished session |
| Reminders | Daily review reminder (time + switch; only when cards are due) · Streak reminder (time + switch) |

## 3. Review (08a)

Subtitle: defaults for every deck; decks can override scheduling.

| Group | Rows |
|---|---|
| Scheduling | Scheduler FSRS / SM-2 · Desired retention (slider + %, with workload estimate) · Learning steps · Maximum interval · Bury related cards · Learn ahead limit (minutes, 20 by default as in Anki: a learning card due this soon comes early when nothing else is left; one due later ends the session for now, and comes back once it's due) |
| Review screen | Show next interval on grade buttons · Play audio automatically (this device's, on by default) · Side panel behaviour: Overlay (Always on) · Open material after Again |

## 4. AI assistant (08b)

| Group | Rows |
|---|---|
| Above it | An accent-tinted notice: **Use your AI subscription instead**: no API key needed, the assistant here can stay off, and the AI app the user already uses connects to Keiko if it supports MCP, reading the library and proposing changes that wait in Pending changes. It names no app. The MCP server address when it can be read (signed in, online), and **Connected apps** (8b). |
| Master switch | Accent-tinted panel: **AI features** on/off — turns Explain, Ask AI and drafting on/off everywhere; cards and material unaffected. Turning it on first says what it means (architecture/ai.md §5): the AI can search and read everything in the library, what's sent goes to the connected provider under the user's account, and nothing is sent unless they ask. |
| Providers | Anthropic · OpenAI: Add key, or the masked key with Edit key / Disconnect. Keys stay on this device (each device connects its own). |
| Models | Explain during review · Ask AI · Deck & material generation, each a model of a connected provider (ai.md §3); by default the provider's fast model for explanations and its strongest for the others. |
| Behaviour | Preview every change (locked on) · Steps before an answer pauses (5–100, 25 by default) |
| Usage | This month on this device: requests and tokens, as the providers report them · **View request log** → 08c. No prices or limits: the provider's dashboard has the costs. |

## 5. AI request log (08c)

| Element | Behaviour |
|---|---|
| Back link | ← AI assistant. |
| Title + range | "Request log" · 7 days / This month / 3 months / All. |
| Summary card | Requests (errors, cancelled) · Input tokens · Output tokens · Cached tokens · Avg per request · tokens split by feature (bar + legend). The device's own requests. |
| Toolbar | Borderless filter with `/` · Feature ▾ · Model ▾ · Export CSV. |
| Table | Grouped by day. Time · Feature (icon) · Context (card / chat / topic, with Error / Cancelled tags) · Model · Input · Output · ›. Row opens request detail (not designed). |
| Footer | "Showing 11 of 684" · Load more. |

## 6. Appearance (08e)

| Group | Rows |
|---|---|
| Theme | **Match system** (switch, on by default: a light theme and a dark one, switched with the system). Matching the system, **Light theme** and **Dark theme**, each a dropdown of its own themes (`settings.appearance.lightTheme.set`, `…darkTheme.set`); otherwise **Theme**, a dropdown of all of them, Light then Dark under headings (`settings.appearance.theme.set`). A dropdown shows the chosen theme drawn in itself (its name in its ink on its paper, dots of its accent, text and status colours); open, a search field (by name) over the themes, each with its colours as dots on its paper, the chosen one ticked. The theme under the highlight (arrow keys or the pointer) is previewed on the whole app, whatever the system's mode, until the dropdown closes. Turning Match system off keeps the theme in use. |
| Reading | Card text size slider with live serif preview · Card font Serif / Sans |
| Interface | Density Comfortable / Compact · Reduce motion |

## 7. Keyboard shortcuts (08f)

Subtitle "Click the pencil to record a new combination." Filter field (`/`). Groups:

- **Everywhere:** Search ⌘K · Command palette ⌘P · Ask AI ⌘J · New card ⌘N · Focus page filter / · Toggle side panel ⌘\ · Settings ⌘,
- **Review:** Show answer Space · Again–Easy 1–4 · Explain E · Topic material R · Edit current card ⌘E (shown as *Custom*) · Undo last grade ⌘Z · End session Esc
- **Editing cards:** Add card ⌘↵ · Toggle preview ⌘⇧P · Bold / Italic ⌘B ⌘I · Inline math ⌘M

Each row has a pencil to rebind.

## 8. Sync & account (08g)

| Group | Rows |
|---|---|
| Account | Avatar, name, email, and under them the account's ID (monospace, selectable: two accounts can have the same name) · Edit profile (the name and the picture: chosen, cropped to a square, or removed) · Recovery key (passkey accounts): make a new one, shown once, replacing the old (needs a fresh sign-in) · Sign out, its own row saying what it does: the library stays on this device and stops syncing (this account only: the browser's other accounts stay signed in) |
| Sync | Status "Up to date" + Sync now · Sync automatically · Live sync (shown while Sync automatically is on: "Keeps a live connection to the server: changes from your other devices and connected apps arrive at once, and yours are sent as you make them.") · Sync media |
| Troubleshooting | **Download from server** (this device's library becomes the account's; a copy is kept on the device as an earlier version) · **Upload this device** (the account's library becomes this device's, as a new generation). Both need typed confirmation. See `docs/architecture/sync.md` §4. |
| Devices | MacBook Pro (this device) · iPhone 16 · iPad Air, each with Remove |
| Danger zone | Delete account (red outline) |

## 8b. Connected apps

Apps that read the library and propose changes through MCP (server.md §3.3). No mockup: built from Sync & account's groups and rows. The subtitle says what they can do: read, and propose changes that wait in Pending changes until accepted.

| Group | Rows |
|---|---|
| Connect an app | **MCP server address**: the address to add to an app (often as a custom connector or MCP server), with Copy; the app then opens the connect page (17) for the user to allow it. Signed out: Sign in to connect an app. Offline, the address and the apps can't be listed, and it says so. |
| Connected apps | Each app the user allowed, by the name it registered with, "Connected 3 days ago", **Disconnect** (asks first: it can't read or propose any more, what it proposed stays pending, connecting it again asks again; `connection.remove`). "No app is connected yet." when none. Shown signed in. |
| Time zone | **Time zone for connected apps**: the zone their "today" and study days follow, found by name in a searchable list, this device's first; "UTC (not set)" until chosen (`settings.connectedApps.timeZone.set`). Synced. |

## 9. Import & export (08h)

| Group | Rows |
|---|---|
| Import | Drop zone (.apkg, .colpkg, CSV, Markdown folder) · Choose file · Recent imports. Caption: tags become topics. An Anki file opens the import flow (15). Recent imports lists them: running ones with Resume and Abort, then the last five that ended (a finished one opens its report when clicked or tapped; an aborted one says so). |
| Export | Format (.keiko, the default / .apkg / CSV), its description saying what the file is for · for .keiko, Include media (on): the whole library as a library file · for .apkg and CSV, What to export (Everything / a deck / a topic), and Include review history (.apkg) · Export: the file downloads. Topic material and Markdown wait for a Markdown export; no size estimate. The same form is the **Export** dialog (`ui.export.open`, from the ⌘P palette), which closes once the file is saved. |
| Danger zone | In red, last, as Sync & account's; red-outlined buttons. **Replace with a library file** (Import a library file): its description, a line: the library becomes the file's (on every device, for an account), a copy kept here; it picks a file, asks to type `replace`, then replaces the library (an account's on the server too); a toast says it's done. **Earlier versions on this device**: the copies the device kept before the library was replaced (the last three), each with when and what replaced it (a download from the server, a library file, a restore), and **Restore…** (type `replace`; the library becomes that version, an account's on the server too, every device following; the one replaced kept as an earlier version in turn; `library.version.restore`); its description, a line (the copies, the last three; for an account, a restore reaching every device); none yet says so. **Clear deleted items** (Delete permanently; its description, a line: it frees the space deleted items still take; `library.deleted.purge`): a confirmation saying it can't be undone, its progress in the dialog, then a toast with what went ("Permanently deleted: 3 cards, 120 reviews, 4 media files", or that nothing was left to delete). |

## 10. Note types (08i)

Mockups: [list](../design/mockups/08-settings/desktop/08i-note-types.html) · [a note type](../design/mockups/08-settings/desktop/08j-note-type.html) · [one with no notes yet](../design/mockups/08-settings/desktop/08k-note-type-new.html); phone: [list](../design/mockups/08-settings/mobile/M11h-note-types.html) · [edit](../design/mockups/08-settings/mobile/M11i-note-type-edit.html) · [preview](../design/mockups/08-settings/mobile/M11j-note-type-preview.html).

A note type is a note's fields and the cards it makes from them: one card per card template, laid out by its styling.

**The list.** Its first row filters by name or field name, beside **New note type**. Then one row per note type: the user's first (name, "From Anki" for one an import brought, fields · cards per note ("1 card per note", "1 card per cloze") · notes, a chevron to its page), then the built-in ones (Basic, Basic and reversed card, Cloze: a BUILT IN pill and **Duplicate**, no page: they can't change). New note type and Duplicate ask a name and which type to copy (fields, card templates, styling and colours; `noteType.create`), then open the copy. On a phone: the filter, then **Your note types** and **Built in** as grouped lists.

**A note type's page** (`nav.noteType.open`, `/settings/noteTypes/<id>`): "← Note types", the name (Rename, `noteType.rename`), Duplicate, and its note count; then the editor on the left and the preview on the right, held in view as the page scrolls. On a phone, **Edit** and **Preview** take turns.

| Group | Contents |
|---|---|
| Cards | One tab per card template ("1 Recognition", "2 Writing") and **Add card** (a name; a copy of the first template; `noteType.template.add`; none for a cloze type, which has one); the tab's menu renames (`noteType.update`) or removes it (its cards deleted with their schedules, reviews kept in stats, after a confirmation saying how many; `noteType.template.remove`). **Front · Back · Styling**: the template's HTML in Anki's template language, or the type's CSS, in a code editor (fields marked in the accent). **Insert** puts a field (`{{Field}}`, `FrontSide` on the back, `Tags`) at the cursor. Edits wait for **Save**: its footer says NOT SAVED and what saving does, from a dry run of the update ("Saving changes how 219 cards look. It adds 12 cards."; a template that can't work says why, and Save waits); **Discard** drops them. Nothing edited: the footer says templates and styling are saved together, and Save is off. |
| Fields | In order, each with where it shows ("Shown on Recognition (back)") or "Not shown on any card"; drag to reorder (`noteType.field.move`), Rename (templates follow; `noteType.field.rename`), Remove (off while a card shows it; a confirmation; notes keep the value out of sight; `noteType.field.remove`); **Add field**. Each applies at once, and undo takes it back. |
| Colours | Three switches, each on by default and applied at once (`noteType.update`): **Theme background and text** (a plain white background and black text become the theme's paper and ink), **Readable coloured text** (other colours keep their hue with a lightness that reads on the theme), **Invert drawings on the dark theme** (pictures drawn on white turn light on dark; off, pictures show as they are). |
| Review | **Play audio automatically**: **Review setting** (the default: each device's own switch decides) · **Off** (its cards' sounds wait for their play button on every device, whatever that device's setting), applied at once and undoable (`noteType.update`). A duplicate keeps it. |
| Danger zone | **Delete note type**, once no note uses it (otherwise its description says how many do); a confirmation (`noteType.delete`), then the list. |

**The preview** shows a card of the template being edited, drawn from the templates and styling as edited (saved or not) and the colour choices. A picker searches the type's cards by their fields (`noteType.card.list`), with previous, next and another at random; **Front · Back** (it follows the side being edited); **Light · Dark**, the preview's own theme, whatever the app's: the light theme and the dark one Match system switches between (a theme chosen outright stands for its own side). A note type with no notes yet shows a SAMPLE note: sample words in its fields, a picture in a field named like one (picture, image, diagram…), a sound in one named like a sound.

## 11. History

This device's undo history (`app.history.list`), as `nav.settings.open` with `history` opens it; the toast of an undo that left an old step has **History** to come here.

| Group | Contents |
|---|---|
| Undone | Shown once something was undone: the steps Redo does again, the next one first, the first with **Redo** (`app.redo`). |
| Can be undone | The steps Undo takes back, the latest first: the command's title, what it changed when it's one deck, note type, preset, topic, material or note (its name, a note's first field), and how long ago ("3 hours ago"). The latest has **Undo** (`app.undo` naming it), however old. "Nothing to undo." when empty. |

The subtitle says ⌘Z only undoes the changes of the last 10 minutes, older ones here.

## 12. Mobile

Settings index (M11): Scheduling and Review groups inline, an **AI assistant** row (On · Anthropic), an **App** group linking General, Appearance, Note types, Sync & account, Connected apps, Import & export, History. Sub-pages use grouped lists with switches and value rows. No shortcuts page (More → Keyboard & shortcuts covers iPad).

## 13. Actions

Every row is a setting, so every row is a command of the form `settings.<section>.<key>.set`, e.g.:

| Action | Candidate command |
|---|---|
| Change language / week start / day start | `settings.general.language.set`, `…weekStart.set`, `…dayStart.set` |
| Reminders | `settings.general.dailyReminder.set`, `settings.general.streakReminder.set` |
| Scheduler / retention / steps / max interval / bury | `settings.review.*.set` (one reaching 500 cards or more asks first, then shows its progress: §15) |
| AI master switch | `settings.ai.enabled.set` |
| Connect / disconnect provider | `ai.provider.connect`, `ai.provider.disconnect` |
| Model per feature | `settings.ai.model.set` |
| Open / filter / export request log | `nav.aiLog.open`, `ui.aiLog.filter.set`, `ai.log.export` |
| Theme / accent / text size / font / density / motion | `settings.appearance.*.set` |
| Rebind shortcut | `shortcut.update`, `shortcut.reset` |
| Undo / redo a change (History) | `app.undo`, `app.redo` |
| Sync now / toggles / remove device / sign out / delete account | `sync.run`, `settings.sync.*.set`, `device.remove`, `account.signOut`, `account.delete` |
| Connected apps: list, disconnect, time zone | `connection.list`, `connection.remove`, `settings.connectedApps.timeZone.set` |
| Download from server / Upload this device | `sync.local.discard`, `sync.remote.overwrite` |
| Import / export / earlier versions | `import.inspect`, `import.run`, `import.abort`, `export.run`, `library.export`, `library.import`, `library.version.list`, `library.version.restore` |
| Library file | `library.export`, `library.import` |
| Note types | `noteType.create`, `noteType.rename`, `noteType.update`, `noteType.delete`, `noteType.field.add` / `.rename` / `.remove`, `noteType.template.add` / `.remove` |

## 14. Open questions

1. Request detail view (prompt, sources, response, timing).
2. Interface language vs AI response language (decided: AI language belongs in AI assistant; not yet added).
3. ~~Delete account confirmation flow~~: type `delete`, then a fresh sign-in (a passkey, or the account's provider) if the session is older than ten minutes.

## 15. Decisions log

- Settings split into seven sections; AI moved out of Review into its own section with a master switch, providers, models, behaviour and usage.
- Keyboard shortcuts moved out of Review into its own section; ⌘P added.
- Model names show versions (Claude Haiku 5.5, Claude Sonnet 5.5).
- Note types section added (import.md §2): note types are data, built-in ones can only be duplicated.
- Anki import flow: inspect, choose decks, progress with Cancel; Resume or Abort while unfinished (no undo once finished); a report at the end. Anki's day rollover isn't imported.
- The import flow moved to its own inventory (15); Recent imports keeps Resume, Abort and the report.
- Learn ahead limit added to Review (Anki's Preferences setting, 20 minutes by default).
- Backups are manual only: no automatic daily backups, whose server round could prune a backup while it was being restored. A user keeps as many as they like and deletes them (Delete); nothing goes on its own. An upload or a restore keeps the library it replaced as a backup.
- Interface language follows the device's preferred languages by default (System), and lists the ten launch languages by their own names; Arabic mirrors the whole interface (architecture/i18n.md).
- A passkey account can make a new recovery key here (one shown once, replacing the last): the way back when sign-up couldn't make one, or the key shown at sign-up was lost.
- Several accounts can be signed in on one device, each with its own library; Sign out ends the open account's session only. Switching between them is in the sidebar's account menu (14).
- Built (W7, 2026-10-13): General, Review, Appearance, Keyboard shortcuts, Sync & account and Import & export, each a page at `/settings/<section>` (`nav.settings.open` takes the section); a phone shows the index (M11), the review settings inline, then each section on its own page. Not yet: AI assistant and the request log (`packages/ai`), Note types (needs its mockups first), reminders (notifications), "Open material after Again" (Review's material panel), the retention slider's workload estimate, the media storage bar (the server doesn't report usage) and Export (`export.run`).
- Card text size (−2 to +3, 10% a step) and card font apply to review cards; Compact tightens every spacing step a little; Reduce motion stops animations and transitions; "Open on" (Home, Decks, Topics or the last screen) applies when the app starts on Home's address; with "Resume unfinished session" off, Home doesn't offer the session left open.
- Keyboard shortcuts lists every command with a key by where it works; the pencil records the next combination (Esc cancels), refused with the other command's name when it's taken there; a changed one shows Custom with its reset, and Reset all.
- Deleting the account signs this device out. **Keep this library on this device** (checked by default) keeps its copy, on this device only (`library.detach`): the account switcher lists it by the account's name, "On this device only". Unchecked, a warning says the library is deleted from this browser too, for good, with **Export library** (a .keiko file) to keep a copy first; the app then opens the library opened last, or a new one. A new recovery key, like deleting, needs a fresh sign-in: "Confirm it's you" signs in again with a passkey (then the action runs) or the account's provider (then the user tries again).
- Backups (Import & export) list the server's with Restore and Delete, both confirmed; Back up now is always available. Signed out, they say they need an account.
- Built (M3b · F3, 2026-10-14): in a browser tab (not the installed app), Keyboard shortcuts says the browser takes ⌘1–⌘5 (switching tabs) first, and to install Keiko or record other keys; the defaults stay.
- Changed (M3b · F7, 2026-10-14): Sign out is only here, in its own row with a line saying the library stays on this device and stops syncing; the account menu no longer has it (signing out there turned the account into a local library with nothing seeming to happen).
- Built (M3b · F4, 2026-10-14): Export (an Anki package with the review history if asked, or CSV; of everything, a deck or a topic), and the profile picture in Edit profile (shown by the account menu and other devices).
- Changed (M3b · F4, 2026-10-14, owner's request): a backup always says when it's done ("Backed up"), wherever it started (here, the palette); a failure says so where it was asked for.
- Changed (M3b · F4, 2026-10-14): Edit profile and New recovery key open over any screen (`ui.profileEditor.open`, `ui.recoveryKey.replace`), from here or the palette; a preset's settings too (`ui.presetEditor.open`).
- Built (2026-10-14, owner's request): no limit on backups, the list scrolls past about eight on a wide screen; one backup per point (Back up now with nothing new returns the last one); restoring the backup the library is at says so and changes nothing; a backup kept by a restore or an upload says what replaced it ("Before restoring the backup of …", "Before overwriting from <device>").
- AI assistant follows architecture/ai.md (2026-10-14, with the owner): keys per device, Anthropic and OpenAI only (Ollama out until a local model can search the web and read documents); no prices, estimates or spending limit, as the providers' APIs don't report costs (usage in tokens; costs in the provider's dashboard); "Ground answers in topic material" and "Use review history for insights" removed: grounding is a rule of every answer, and with AI on, the AI can read everything, said when it's turned on.
- Built (M4 · A1, 2026-10-14): AI assistant (08b) and its request log (08c). AI features is the master switch, turned on only after the notice; Anthropic and OpenAI each connect with a key (checked with the provider, kept on this device), then show the key's end with Test (a tiny request to the provider's cheapest model) and Disconnect; Models picks each kind of work's model among the connected providers' (Claude Haiku 5.5 and GPT-6 Luna by default, the cheapest); Behaviour keeps Preview every change (locked on), explanation depth and card style; Usage is the last 30 days in requests and tokens, with View request log. The request log (a page of AI assistant, opened by `nav.aiLog.open`) has the range (7 days to All), requests with errors and stopped ones, input, output and cached tokens, the requests by day, and Export CSV; it keeps 12 months.
- Long changes (milestone 6, step 0, 2026-10-15; `architecture/storage.md` §5): the scheduler, retention, learning steps, maximum interval and the day's start recalculate schedules. Set here or from the palette, one that reaches 500 cards or more asks first (how many cards, in how many decks; **Recalculate** or **Cancel**), then shows its progress with Cancel, which keeps nothing. Fewer cards: it applies at once. Any command still running after 300 ms shows a thin bar along the top of the window (filling when it reports progress); imports, restores and syncs keep their own screens.
- What follows the user (milestone 6, step 2, 2026-10-15; storage.md §6): Appearance (theme, accent, card font, with the rest), the interface language, keyboard shortcuts and the AI model chosen for each feature stay on the device they were set on. The other settings follow the user to every device; set on two at once, the later change wins.
- No storage bar (milestone 6, step 3, 2026-10-15; storage.md §3): there's no quota, so Sync & account no longer shows what the account stores. The editor still refuses a file over 200 MB (the server's largest), with or without an account.
- Library file (milestone 6, step 10, 2026-10-16; storage.md §7, with the owner): a group of Import & export, between Export and Backups. Export writes the whole library as a `.keiko` file, its media included unless the switch (on by default) leaves them out. Import replaces the library with a file's after the user types `replace`, the library it replaces backed up on the device; signed in, the account's library on the server is replaced in the same step (the server keeps what it replaced as a backup), so it needs a connection.
- Play audio automatically (2026-10-16, owner's request): a switch in Review → Review screen and in the phone's settings index, on by default, kept per device (`review.autoplayAudio`): whether a device plays sound is about where it is.
- Row sync (2026-10-16): Troubleshooting's actions are **Download from server** and **Upload this device**, the same two Y3 offers when the account's library was replaced (14-sync.md).
- Built (2026-10-16, owner's note): Note types, after Appearance, with its first group: whether each note type's cards take the theme's colours over plain white and black. It lives here rather than in the card editor, where a switch read as the card's own.
- Built (2026-10-17, owner's request): Clean up in Import & export: deleting deleted items for good, with their history and the media nothing uses, so a library that deleted a large deck the old way (keeping its history) can free the space; the device and the server then let go of the files nothing refers to.
- Changed (2026-10-17, owner's note): replacing the library with a file and permanently deleting deleted items, neither of which can be taken back, move to a Danger zone at the end of Import & export; the Library file group keeps the export alone.
- Changed (2026-10-17, owner's note): the library file's export is a format of Export (.keiko, first and the default), not a group of its own.
- Changed (2026-10-17, owner's note): a typed confirmation sets its word apart (a monospace chip, no quotes, and the field's placeholder): it stays English in every language and read as part of the sentence. Its button says what it does ("Replace this library"), not the title's question.
- Changed (2026-10-17, owner's note): Import's drop zone fills the group's width (it sat at the start, as wide as its text).
- Changed (2026-10-17, owner's note): Recent imports lists the running imports and the last five that ended: the list grew with every import ever made, other devices' included.
- Changed (2026-10-17, owner's note): deleting the account asks whether to keep the library on this device (checked by default). Kept, it's a library without an account, under the account's name; unchecked, it's deleted from the browser too, after a warning that offers an export. The library stayed tied to the deleted account: signed out, with no way to sign in to it again.
- Changed (2026-10-17, owner's note): while an export runs, its button spins and says Exporting… (in Export, and Export library in Delete account, whose Delete account waits for it): a whole library with its media takes a while, and nothing showed it was under way.
- Changed (2026-10-17, owner's note): a library without an account has a name (Sync & account → Library name; "My library" until given one), and Import & export's Danger zone can remove it from this browser (Remove library…, type `remove`; the app opens the library opened last, or a new one).
- Built (2026-10-17, owner's note): Note types (08i) from its mockups: the list with its filter, and a note type's page, its card templates edited beside a preview of any of its cards (sample content without notes), on a theme of its own. Templates and styling wait for Save, which says first what it does; fields and colours apply at once, like other settings, each undoable. The single "Use the theme's colours" switch became three (background and text, coloured text, drawings): a design can keep its pictures as they are and still take the theme's paper and ink.
- Changed (2026-10-17, owner's note): a finished import in Recent imports opens its report when the row itself is clicked or tapped (a chevron says so), instead of a Report button.
- Changed (2026-10-17, owner's note): without an account signed in (a library on this device only, or one signed out), Sync's switches are off, the group's caption saying they apply once the library is signed in to an account.
- Changed (2026-10-17, owner's decision): no backups on the server any more (Back up now, Restore, Delete gone with them). The Danger zone lists the device's **earlier versions**, the copies it already kept before the library was replaced, to restore one. Exports cover keeping a copy; the earlier versions cover a replacement gone wrong, such as an Upload from a device that was behind (the others still hold the library from before).
- Changed (2026-10-17, owner's note): a library that holds nothing keeps no earlier version when it's replaced: a new library opened from a file listed one, a copy of its empty self, which read as the other library's.
- Changed (2026-10-17, owner's note): on a phone a row keeps its control beside the label and description (switches, dropdowns, fields, buttons, two- and three-option choices), as a phone's settings do; only a control too wide to share the row (the retention slider, an API key field, a wide choice) goes under them.
- Changed (2026-10-17, owner's note): the descriptions in Import & export's Danger zone and in Sync & account's Troubleshooting and Danger zone are a line each (what the action does, what's kept); the details are in each confirmation.
- Changed (2026-10-17, owner's note): on a phone, a provider not yet connected has its API key field and Connect on a line of their own under its name, across the row.
- Changed (2026-10-17, owner's note): with no provider connected, each model row says **Not connected**, beside its label, instead of a sentence under it.
- Changed (2026-10-17, owner's note): on a phone, a section's "← Settings" ("← AI assistant" on the request log, "← Note types" on a note type's page) is in the top bar, not a row of its own above the title.
- Changed (2026-10-17, owner's request): in a note type's template and styling editors, Tab types a tab (indents the selected lines) and Shift-Tab unindents, instead of moving focus; Escape then Tab leaves the editor.
- Added (2026-10-17, owner's request): the template and styling editors have **Format** (a `{}` button with a tooltip at the end of the Front / Back / Styling row): Prettier's HTML or CSS, indented with tabs, a template's `<style>` and `<script>` too; one change Undo takes back. Each `{{…}}` is kept whole and as written (a field name with a space would otherwise be split across lines). Code it can't read (an unclosed tag) stays as it is, and a toast says the first error and where.
- Changed (2026-10-17, owner's request): under the note type preview, a **Windows · macOS · Linux · Mobile** switch (this device's system first) shows the card with that system's Anki classes, so a note type's platform styles can be checked; it replaces the line about picking cards.
- Changed (2026-10-17, owner's request): the template and styling editor grows with its code up to 480 px (60% of the screen's height on a short one), then scrolls inside, so Save and the preview stay in reach.
- Added (2026-10-17, owner's request): Note types shows "N note types have no notes" with **Remove…** while some of the user's have none (as Topics does for its unused topics): it lists them, each ticked, and removes the ticked ones (undoable); built-in ones are never listed.
- Changed (2026-10-17, owner's note): a note type's row says how many cards **each note** makes ("2 cards per note"), not "2 cards", which read as a count of the library's cards.
- Changed (2026-10-17, owner's request): themes replace Light / Dark, the accent and Pure black. A theme sets every colour (light or dark, the palette, the accent, deck colours), Monkeytype-style: Keiko Light, Dark and OLED (Pure black's values), in Fuji, and the most used editor themes, in their authors' colours (Dracula, Catppuccin, Solarized, Gruvbox, Tokyo Night, Nord, Kanagawa, Everforest, Rosé Pine, GitHub, One Dark). Match system picks a light and a dark one. The ⌘P palette lists them under Theme, Light theme and Dark theme, previewed as you move.
- Added (2026-10-17, owner's request): a note type's page has **Review → Play audio automatically**, Review setting or Off, so a type whose sound is a hint (or the answer) stays silent while autoplay is on everywhere else. It only turns autoplay off: the device's own setting is about where the device is, and a synced type shouldn't make a quiet device play.
- Added (2026-10-17, owner's request): **Export…** in the ⌘P palette opens an Export dialog with Import & export's choices (.keiko with or without media; .apkg or CSV of everything, a deck or a topic, with the history or not); one form serves both.
- Fixed (2026-10-17, owner's report): a CSV export (notes, the review log, the AI request log) starts with a UTF-8 byte order mark: without it Excel and Numbers read the file in the system's older encoding (Mac Roman on a Mac), turning kana, kanji and accents into gibberish (墳 as Â¢≥, é as √©).
- Changed (2026-10-18, owner's request): the theme tiles become dropdowns (Light theme and Dark theme, or Theme), searchable by name, so the list can grow to Monkeytype's size. Highlighting a theme previews it as the one theme, so a dark theme shows while the system is light.
- Added (2026-10-18, owner's request): Monkeytype's themes and more editor themes, 187 in all, Keiko's first and the others by name. Monkeytype's keep their colours and contrast as they are; the 32 whose text reads under 4.5:1 on their background are left out for now.
- Added (2026-10-18, owner's request): Steps before an answer pauses (`ai.stepLimit`, account-wide, 5–100, 25 by default), in AI assistant › Behaviour: how many rounds an answer takes before it pauses with Continue. The AI can't change it.
- Removed (2026-10-18, owner's choice): Explanation depth and Generated card style. Nothing read them; they come back if the AI's tasks take them into account.
- Changed (2026-10-18, owner's request): the request log lists requests by chat (`ai.request.group.list`), the chat with the latest request first, 20 a page with Newer and Older: each chat a row with its totals, opening to its requests (each with its task), with a link to it while Ask AI can open it; requests outside a chat, or logged before requests named theirs, go by their context. A Cache hit column (cached input over input; output is never cached), and the range's totals as one strip (requests, input, output, cache hit rate with tokens read and written) in place of six cards. The page takes the screen's width beside the settings menu.
- Added (2026-10-18, owner's request): the request log's estimated cost, at the providers' list prices (kept with each model, dated; Haiku's and OpenAI's higher prices for long prompts, Anthropic's hour-long cache writes at theirs): the range's total with a donut of input, cache writes, cache reads and output and the same as a legend with amounts and shares; a Cost column for each chat and request; `estimated_cost_usd` in the CSV. The Feature column shows only on very wide screens (the context already starts with it). Chart colours are four fixed categorical colours validated for colour-blind separation, one set for light themes and one for dark, as themes set no chart colours.
- Changed (2026-10-18, owner's request): the settings menu stays in place as a section scrolls, as a topic's tree does.
- Added (2026-10-18, owner's request): in a chat's requests, why one couldn't read the cache the one before left: its tools, instructions or model settings changed, a message of the history changed (which), or the cache expired; the request's fingerprint shows on hovering it.
- Changed (2026-10-18, owner's request): the request log's cache notes say only what changed ("Tools changed", "Message 4 changed"), without ": the cache was rewritten", so they fit on one line.
- Added (2026-10-18, owner's request): **History**, the undo history with each change's age, Undo on the latest and Redo on the next undone. ⌘Z (and the palette, a toast) leave a change made more than 10 minutes ago: hit once too often, it took back something done hours before, unnoticed. Its toast names the change and how long ago, and opens History.
- Changed (2026-10-18, owner's request): Format indents code Prettier can't parse (common in Anki templates) by its structure, as typing would, and the toast says it was only indented and Prettier's first error; typing `}` in styling (or a closing tag in a template) takes the line back one level.
- Added (2026-10-19, owner's choices): **Connected apps**, for the MCP server: the address to add to an app, the apps allowed with Disconnect, and the time zone they follow (UTC until set; synced, used by connected apps only, the devices keeping their own clock's zone). Every app is allowed both reading and proposing, in one approval.
- Added (2026-10-19, owner's request): the account's ID under its name in Sync & account, to tell accounts of the same name apart; no copy button (rarely needed).
- Added (2026-10-19, owner's request): the AI assistant page opens with the MCP alternative, for users who'd rather use an AI subscription they have than set up an API key. Keiko's own text names no AI app (owner's choice): any app that supports MCP connects.
- Added (2026-10-20, owner's choices): **Live sync** in Sync & account, under Sync automatically and shown only while that's on, off by default; kept on this device, and not the AI's to change (`architecture/sync.md` §2.2).
- Changed (2026-10-20, owner's request): all of Monkeytype's themes, the 32 left out included (219 themes in all), and every text in every theme reads at 3:1 at least on its background and panels: the body text, faint text, links and status colours of Monkeytype's themes and of the editor themes that were fainter move toward white or black until they do; backgrounds and accents stay. A Monkeytype theme whose light text can't read on its bright background (Darling, Frozen Llama, Menthol, Honey…) gets dark text in its background's tone and becomes a light theme.
- Added (2026-10-20, owner's request): the section list can be hidden and shown again (⌘\, or its toggle), as the topic tree and Ask AI's chat list are; hidden, the section's page keeps its width, centred (the AI log still takes the screen's width). Remembered on this device.
- Changed (2026-10-20, owner's request): a note type's page shows inside Settings as the AI log does: the section list beside it (Note types current), the page taking the screen's width; the list's toggle works there too.
- Removed (2026-10-20, owner's request): the top bar (breadcrumb, search, New …): search is `⌘K`, New card `⌘N`, everything in the `⌘P` palette; a side panel carries its own toggle.
- Changed (2026-10-20, owner's request): on a note type's page, the Cards heading sits above the editor and the preview, so the preview starts level with the template editor's box.
- Changed (2026-10-20, owner's request): the section list is back as it was, beside the page in the content column and always shown (with the sidebar collapsing to icons, hiding it gained little). The AI request log and a note type's page take the screen's width without the list, each with its way back, so the list never moves.
- Changed (2026-10-20, owner's request): the section list starts level with the section's content, under its title and subtitle, and sticks at the top as the page scrolls.
- Removed (2026-10-20, owner's request): the pages' subtitles: with them the section list started at a different height on each page.
