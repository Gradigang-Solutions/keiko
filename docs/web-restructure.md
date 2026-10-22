# Web app restructure

Design for restructuring `apps/web/src` in three stacked PRs. It comes from an inventory of every file, one report per slice of the app, plus one on tokens. Line counts are from commit `8517681c`; paths are relative to `apps/web/src` unless they start with `packages/` or `docs/`.

> **Final layout (PR d).** After the three PRs below, a fourth reshaped `apps/web/src` into `shared/` (`ui/`, `hooks/`, `lib/`; what several pages or features use) → `features/` (each domain's shared pieces) → `pages/<page>/` (each page with the pieces only it uses) → `app/`, with `theme/` beside them, and the same `components/`, `hooks/`, `lib/` split in shared, features and pages. CLAUDE.md's "Web app layout" describes it; the trees below are the earlier plan.

## 1. Summary

Today the web app has 201 files and 32,931 lines. 62 files are over 200 lines; the four largest are the topic page (852), the note type editor (843), the proposal review (764) and the stats screen (762). The same markup is written by hand again and again: the white bordered panel 51 times, the uppercase label 31 times, the divided list row 31 times. Text sizes are written as `text-[13px]` and the like 735 times, in 27 different sizes.

- **PR (a), tokens and structural components.** 12 type roles replace every hand-written text size, display sizes included. Off-grid spacing moves to Tailwind's quarter steps, so compact density shrinks it. 30 other tokens cover radius, tracking, line height, shadows, widths, safe-area padding and flag colours, all named in `globals.css`. 77 new structural components in `components/` replace the repeated markup, with at most three options per prop; 4 existing pieces move there, and `Placeholder` becomes `page/NotFound`. A configured `cn` learns the new names. `packages/ui-web` gets two Button variants and a Kbd tone. Fewer sizes and options means some text and spacing change slightly, on purpose: §3 and §4 list every change, and the PR shows them before and after.
- **PR (b), features by domain, and pages.** 16 domain features replace 19 screen folders: `home`, `browse`, `editor`, `create`, `export`, `import` and `shell` go away, and `library` is new. A new `pages/` layer holds 16 pages, one per route plus three that App renders outside the router. The app shell moves to `app/shell/`. The 126 feature files become 454, averaging 56 lines: a component and the hook only it uses share a file. The six small inconsistencies are fixed, and the three sync choices report failures the standard way.
- **PR (c), folder grouping.** `lib/` (28 files) becomes 11 areas, `components/` 21 groups, `app/` (9 files, 1,382 lines) 7 areas. The worker-only code now in `lib/` (files, library registry, Anki, AI, library file) moves next to the worker in `app/worker/`.
- **After:** about 720 files. No file is over 200 lines and no page is over 80.

## 2. Rules

These go into `CLAUDE.md` (Web app layout and UI) and `docs/design/design-system.md`.

### Layers

`apps/web/src` has six folders. Each imports only from the ones before it: `lib/` → `theme/` → `components/` → `features/` → `pages/` → `app/`.

### Pages

- One page per route, in `pages/<Name>Page.tsx`. App also renders three pages outside the router: `SignInPage`, `ConnectPage` and `OnboardingPage`.
- A page only arranges. It reads route params and search, picks the phone or wide arrangement with `usePhone`, and places feature pieces and structural components.
- A page never calls `useQuery`, `useQueries`, `usePages`, `useRun`, `useDevice` or the bus. To run a command, it hands the command id to a piece that runs it (`LinkRow command`). It calls a feature hook only for a decision the arrangement depends on: `useLibraryEmpty`, `useTopic`, `useTopicCounts`, `useDeckSelection`, `useReviewSession`, `useMaterialItem`, `useChatRoute`, `useBrowseLayout`, `useTopicTreePanel`.
- Inside the app, a page imports only structural components (`@/components/…`), feature indexes, `usePhone` and `useT`.
- A page may keep arrangement state with `useState`, for example the phone's Edit/Preview switch on the note type page.
- Pieces that a page places apart sometimes share screen state that isn't in the store (the Browse query and selection, a note type draft, the Stats filter). Then the feature exports a provider, and the page wraps the pieces in it: `BrowseProvider`, `NoteTypeDraft`, `StatsFilterProvider`.
- A page imports a feature only through its `index.ts`. Features, components, lib and theme never import pages.
- Strings in a page come from `useT`, as everywhere.
- A page file aims for 80 lines or fewer.

### Features

- Features are split by domain, by the data a piece shows and acts on, not by screen: `review`, `decks`, `topics`, `material`, `cards`, `noteTypes`, `stats`, `ai`, `account`, `sync`, `importExport`, `library`, `settings`, `onboarding`, `search`, `palette`.
- A component draws. Its data reading and derived figures go in a hook: in the component's own file, below it, when only that component uses it (`useStreak` in `Streak.tsx`); in its own file when two or more files use it, when a page calls it, or when it is over about 60 lines.
- A feature piece may read its own data through its hook and run commands with `useRun`. A page places it without passing data in.
- `index.ts` at the feature's root exports what pages and other features use. Nothing else in the feature is reached from outside.
- Features import each other only through `index.ts`, in one direction, with no cycles. The edges are: decks → review; review → material, ai, cards, stats; topics → material; material → ai; sync → account; account → library; onboarding → importExport; search → topics; palette → review.
- Once a folder passes about 8 files, it splits into subfolders by area (`cards/browse`, `cards/editor`, `ai/chat`, `ai/proposals`). Subfolders of one feature import each other with relative paths.

### Files and folders

- A page is 80 lines at most. Any other file aims for 60–150 lines, 200 at most.
- One exported component per file, named like the file. A hook or a small part (under about 30 lines) with one user sits in that user's file; a pure helper under about 20 lines with one user too.
- A subfolder holds at least 3 files. A folder splits into subfolders by area once it passes about 8.
- Folder names are camelCase (`noteTypes`, `importExport`). Components are `PascalCase.tsx`, hooks `useX.ts`, plain modules camelCase `.ts`. A hook or module that returns JSX is `.tsx` (`useDrastic.tsx`, `providers.tsx`).
- In `lib/`, `components/` and `app/`, files are grouped by area (`lib/read`, `components/panel`, `app/worker`). `lib/` folders have no `index.ts`; imports name the file.
- A file with one user lives next to that user.

### Tokens

- No hand-written text sizes. Use a type role (`text-meta`, `text-ui`, `text-body`…). Only relative and fluid sizes (`text-[0.92em]`, `clamp(…)`) stay written, marked `type-ok: <reason>`.
- An arbitrary value that repeats (radius, shadow, width, tracking, line height) becomes a token. Off-grid spacing uses Tailwind's quarter steps (`gap-4.5`), so compact density shrinks it. A one-off stays as written.
- Tokens are named in `packages/ui-web/src/styles/globals.css` (`@theme` and `@utility`). `packages/tokens` holds the colour themes.
- Class lists are merged with `cn` from `@keiko/ui-web/lib/utils`, which knows the token names, never from the `cn` package directly.

### Structural components

- Repeated markup is a structural component in `components/`, named for what it is on screen (`Panel`, `Section`, `ListRow`), never a generic `Stack` or `Box`.
- Before writing a panel, a row, a title or an empty line by hand, use the component.
- Variants are props that map to fixed class lists, at most three options per prop; a status tone may have four. Differences that are accidental don't become options. `className` is only for placement: margin, flex share, width, position.
- A piece that two features need goes to `components/` (markup) or `lib/` (logic). A domain piece that two screens of one feature share stays in the feature (`decks/cells/DeckCount`).


## 3. Tokens (PR a)

### Type roles

Twelve roles replace every hand-written text size, display sizes included. Each role is a Tailwind `--text-*` token that sets only the font size, in px (compact density shrinks spacing, not text), as `text-[13px]` did; elements keep their own line height, tracking and weight classes, or inherit the body's 1.45. Caps labels are `text-caption uppercase tracking-caps` with their weight; the components that draw them carry that list.

Fewer sizes is the aim, so neighbouring sizes join one role and some text changes size. Every change is in the drift column and in the table at the end of this section.

| Role (class) | Size phone / wide | Line height | Tracking | Weight | Replaces | Drift |
|---|---|---|---|---|---|---|
| `text-micro` | 10.5 | inherited | – | – | 10 ×3 (mono badges), 10.5 ×12 (status pills, chart ticks, M↓ marker), 11 ×12 not caps (mono counts, key hints, sidebar badges, review eyebrow) | 10 +0.5, 11 −0.5 |
| `text-caption` | 11.5 | inherited | – (column heads add `tracking-column`, caps labels `tracking-caps`) | – | 11.5 ×54: column heads, small notes, mono ids, avatar initial, caps labels; the caps labels at 11 ×6 and 12 ×10 | 11 +0.5, 12 −0.5 |
| `text-meta` | 12 | inherited | – | – | 12 ×110 | 0 |
| `text-ui` | 13 | inherited | – | – | 13 ×157; 12.5 ×135 (secondary lines, mono paths, panel links, metric labels) | 12.5 +0.5 |
| `text-body` | 14 | 1.45 (body) | – | – | 14 ×50; 13.5 ×53 (row titles, filter inputs, empty lines, radio labels, table rows) | 13.5 +0.5 |
| `text-lead` | 15 | inherited | – | – (Section adds 600) | 15 ×54; 14.5 ×13 (AI chat text, composer, Connect) | 14.5 +0.5 |
| `text-reading` | 16.5 | running text adds `leading-reading` | – | – | 16 ×6, 16.5 ×2, 17 ×11 (reading, phone section headings, palette input); 18 ×3 (topic description on wide, search field, palette prompt) | 16 +0.5, 17 −0.5, 18 −1.5 |
| `text-title` | 22 | inherited | – | – | 22 ×5 (deck title on phone, compact metric values, card front in the editor); 20 ×3 (small serif titles) | 20 +2 |
| `text-figure` | 26 | `leading-none` with figures | `tracking-heading` with figures | – | metric values: 24 (topic page), 26 (Stats, Home's retention), 28 (Spend); the empty Topics title 26; the AI welcome titles 24 / 28 and 28 | 24 +2, 28 −2 |
| `text-page-title` | 32 / 34 | 1.25 | – | – | the page titles 32 / 34; sub-page titles 30 / 34 (note type editor, a settings section on phone); the material and More titles 32; SignIn 34; Connect 30; Home's greeting and the not-found title 36 (1.1, −0.015em); the AI chat's main welcome 26 / 32; Home's streak figure 34 | see the table below |
| `text-display` | 32 / 42 | 1.1 | −0.01em | – | the topic page title 32 / 42; How to start 34 / 42; Caught up and Session complete 32 / 38 | How to start −2 on phone; Caught up, Session complete +4 on wide |
| `text-jumbo` | 56 | `leading-none` | −0.035em | 500 | Home's Due today figure | 0 |

The phone/wide roles switch at 40rem, the breakpoint `usePhone` uses.

Mapped onto the design system's roles: Topic title → `text-display`; Page title → `text-page-title`; Card front stays as it is (card content CSS); Reading → `text-reading`; Section title → `text-lead` + 600; UI body → `text-body`; Meta → `text-meta`; Mono → micro, caption, meta or ui.

### Spacing

Off-grid spacing moves to Tailwind's quarter steps on the 4 px base, so compact density shrinks it like the rest. At normal density nothing moves.

| Today | Step | Where |
|---|---|---|
| 3 px | `0.75` | small gaps in chips and bars |
| 5 px | `1.25` | key hint padding, small gaps |
| 7 px | `1.75` | recent topic rows, legends |
| 9 px | `2.25` | small gaps |
| 15 px | `3.75` | the settings column's start padding |
| 18 px | `4.5` | the create dialogs' and export form's gap; the summary tiles' padding (Home, Caught up, Session complete) |
| 22 px | `5.5` | Due today's padding, a few gaps |

### Other tokens

| Token (class) | Value | Replaces | Drift |
|---|---|---|---|
| `rounded-swatch` (new `--radius-swatch`) | 3px | `rounded-[3px]` ×7: colour swatches, Home's progress track, the search highlight | 0 |
| `rounded-3xl` (`--radius-3xl`, overrides Tailwind's unused 24 px) | 20px | the review card on phone | 0 |
| existing `rounded-lg` 11, `rounded-md` 8, `rounded` 4, `rounded-xs` 2 | – | `rounded-[11px]` ×6, `[8px]` ×1, `[4px]` ×3, `[2px]` ×4 | 0 |
| `tracking-caps` | 0.04em | `tracking-[0.04em]` ×31 (24 caps labels, 7 in `Pill`) | 0 |
| `tracking-column` | 0.02em | ×6: column heads, sidebar group label, Home's date line | 0 |
| `tracking-heading` | −0.01em | ×12: section headings, metric values, two h1, the wordmark | 0 |
| `tracking-display` | −0.015em | ×5: SignIn, Connect, How to start titles | 0 |
| `leading-reading` | 1.6 | ×3: AI answers, material reading, topic summary | 0 |
| `leading-prose` | 1.55 | ×4: AI explanation, proposal field, topic description. PR (b) moves these to `leading-reading` and drops the token (decision 4). | 0 in (a) |
| existing `leading-normal` | 1.5 | `leading-[1.5]` ×3 | 0 |
| `shadow-raised` | 0 1px 2px rgba(20,20,30,.04) | composer, grade buttons | 0 |
| `shadow-selected` | ring 1px `--line` + raised | active nav item, active chat | 0 |
| `shadow-overlay` | −12px 0 32px rgba(20,20,30,.06) | the two overlay panels (explain, review material) | 0 |
| `shadow-float` | 0 12px 40px rgba(20,20,30,.06) | sign-in and connect cards | 0 |
| `shadow-review-card` | 0 1px 2px rgba(…,.03), 0 12px 32px rgba(…,.04) | the review card | 0 |
| `mark-start` (`@utility`, flips in RTL) | inset 2px accent on the start edge | the `shadow-[inset_2px…] rtl:shadow-[inset_-2px…]` pair ×2: selected deck row, active card row | 0 |
| `max-w-reading` | 760px | ×7: chat column, material, settings column, pending changes, proposal review | 0 |
| `max-w-review` | 640px | ×4: review card, answer bar, Session complete, topic summary | 0 |
| `w-overlay` | 392px | the two overlay panels | 0 |
| existing `max-w-xs` | 320px | `max-w-[320px]` ×3 | 0 |
| `px-safe`, `pt-safe` (`@utility`) | the safe-area insets | ×8: full-height screens and the shell | 0 |
| `pt-safe-frame`, `pb-safe-bar`, `pb-safe-sheet`, `pb-safe-page` (`@utility`) | inset, at least 1.25 / 0.5 / 0.75 / 2 rem | ×7: onboarding frame, tab bar, bulk bar, review answer bar, done screens | 0 |
| `--color-flag-*`, 7 flag colours | today's hex values | the values in `components/flags.ts`, which now name them (review flag menu, custom session flag select) | 0 |
| existing `accent-brand` | `--accent` | `accent-[var(--accent)]` ×2 (sliders) | 0 |

The sidebar width (232) and content width (1240) already exist in `globals.css` and stay there.

### What stays arbitrary

- **Relative and fluid sizes:** `text-[0.92em]` (inline code), `text-[clamp(17px,2.9cqi,26px)]` (Stats figures).
- **Device and viewport values:** `calc`, `min` and `dvh` heights of dialog frames and sheets, each inside its one frame component.
- **Layout shares:** grid templates and flex bases (`flex-[2_1_560px]`…). They stay inside `PanelColumn`, `Metric` and the table rows, which a page passes as props.
- **Values that disappear into one component:** `h-[58px]` (deck row; launcher bar), `h-[46px]` (sign-in buttons → Button `xl`), `size-[26px]` (Avatar), `size-[52px]` (done hero icon), `w-[96px]` (MasteryBar width), `max-w-[85%]` (chat bubble), `max-w-[440px]` (AuthFrame), the WeekStrip's `h-[22px]` and `rounded-[5px]`, the settings frame's `ps-[232px]` and `max-w-[992px]`, and dialog widths (520–760) passed per dialog.
- **True one-offs:** the bulk bar's floating shadow, the PDF page shadow, the show-answer button's inset shadow, Home's .03 shadow, border widths, chart heights, `z-[60]`, `scale-[…]`, the Google and Discord brand colours, `color-mix` tints, the onboarding gradient, the highlight yellow. Home's 9 px radius goes in PR (b) (decision 4).
- Tailwind scale values (`text-2xl`, `text-lg`) and card content CSS (`components/card.css`) stay.

### Where tokens are defined

- **All in `packages/ui-web/src/styles/globals.css`.** The type roles (size, and the bundled line height, tracking and weight), radius, tracking, line heights, shadows and widths are named in `@theme`. The roles whose size differs between phone and wide (`text-page-title`, `text-display`) sit in a non-inline `@theme` block, so Tailwind reads them through their variable, and a `@media (width >= 40rem)` rule on `:root` gives them their wide size.
- The safe-area paddings and `mark-start` are `@utility` rules in the same file. The flag colours are `--color-flag-*` there too.
- `packages/tokens` keeps only the colour themes. Nothing new is set at boot.
- **Class merging.** The `cn` package (clsx with tailwind-merge's rules) doesn't know the new names. It reads `text-meta` as a text colour and drops it when a colour comes in the same call: `cn('text-meta text-ink-3')` gives `text-ink-3`, and `cn('shadow-raised', 'shadow-black/5')` gives `shadow-black/5`, where `text-[12px]` survives today. So `packages/ui-web/src/lib/utils.ts`, which shadcn's components already import `cn` from, exports a configured one: `createCn` from `cn/config`, with `extend.classGroups` for font size (the 12 roles), shadow (`raised`, `selected`, `overlay`, `float`, `review-card`), tracking (`caps`, `column`, `heading`, `display`), leading (`reading`, `prose`), max-w and w (`reading`, `review`, `overlay`) and rounded (`swatch`). Every file imports `cn` from `@keiko/ui-web/lib/utils`; a lint rule forbids importing the `cn` package directly, which also catches a shadcn component added later.
- Naming rules: a role name never equals a colour name (`text-*` resolves colours first), and never reuses a Tailwind default that shadcn relies on (`text-sm`, `rounded-md`).

### The `design-system.md` change

- **Intro:** tokens are named in `packages/ui-web/src/styles/globals.css` and used as the Tailwind classes in the tables; `packages/tokens` holds the colour themes.
- **Typography:** one row per role, with class, font, size phone / wide and use, as in the table above. Card front 30 / 1.28 (mobile 25) and Logo stay. Page title "34–36" becomes 32 phone / 34 wide; Topic title "42 / 1.05" becomes `text-display`, 32 / 42 at 1.1; Reading "16–17" becomes 16.5; "Mono 11–13" becomes "mono takes the micro, caption, meta and ui sizes". Add: UI roles take their line height from the body or the parent; Section title is `text-lead` + 600; caps labels are `text-caption uppercase tracking-caps`; no text size is written by hand.
- **Space:** keep the 4 px base; off-grid values use quarter steps, and compact density shrinks every step.
- **Radius:** 2 marks (xs) · 3 swatches · 4 inline chips · 5 kbd · 7 nav, chips · 8 controls · 11 grade and sign-in buttons (lg) · 14 cards (xl) · 16 dialogs, review card (2xl) · 20 phone review card (3xl).
- **Elevation:** keep "hairline borders first". List the named shadows: raised, selected, overlay, float, review-card, and `mark-start`.
- **Layout:** add the class names (`w-sidebar`, `max-w-content`, `max-w-review`, `w-overlay`) and "Reading column 760 (`max-w-reading`): chat, material, settings".
- **Components:** status pill = `text-micro`, 600, `tracking-caps`, uppercase. Add the structural components of §4 by name.

### Visible changes from tokens

| What | Where | From → to |
|---|---|---|
| Half-pixel steps join their role | everywhere | 12.5 → 13 (135 places), 13.5 → 14, 14.5 → 15, 10 and 11 → 10.5, caps 11 and 12 → 11.5, 16 and 17 → 16.5 |
| Large inputs and prompts | topic description on wide, search field, palette prompt | 18 → 16.5 |
| Small serif titles | 3 places | 20 → 22 |
| Figures | topic page, Spend; the AI welcome titles | 24 → 26, 28 → 26 |
| Page titles that differed | note type editor and settings sections on phone (30 → 32); material and More on wide (32 → 34); SignIn on phone (34 → 32); Connect (30 → 32 / 34) | |
| Home's greeting and the not-found title | Home, any unknown address | 36 → 32 / 34, line height 1.1 → 1.25 |
| The AI chat's main welcome | AI chat | 26 / 32 → 32 / 34 |
| Home's streak figure | Home on phone | 34 → 32 |
| How to start title | onboarding on phone | 34 → 32 |
| Caught up and Session complete titles | on wide | 38 → 42 |
| Off-grid spacing | compact density only | now shrinks with the rest |
| Stats and topic page titles | Stats, the topic page | the line height their classes ask for (1.25, 1.1); `cn` used to drop it beside a px size |

## 4. Structural components (PR a)

Each option of a prop maps to one fixed class list, and a prop has at most three options. Where call sites differ by accident (a padding of 12 here and 16 there), they take the most used value; where the difference means something (phone and wide, a danger tone, a status colour), it stays an option. Every visible change this causes is listed at the end of this section. The notes under each table name the local components in today's files that a new one replaces. The new files go straight into their final group folders, so PR (c) moves only the files that already exist. Uses are counted across the whole app.

### Page frame — `components/page/`

| Component | File | Props | Replaces (uses) | Screens |
|---|---|---|---|---|
| `Page` | `page/Page.tsx` | `width: 'content' \| 'reading' \| 'workspace'`, `layout: 'responsive' \| 'wide' \| 'phone'`, `gap: 'normal' \| 'tight'`, `top: 'normal' \| 'bar' \| 'tight'`, `bottom: 'normal' \| 'roomy'`, `className` | the centred column of a screen, with phone and wide padding (11) | Home, Stats, Decks, Topics, topic page, material (reading), Browse (workspace), More, Settings on phone, not found |
| `PageHeader` | `page/PageHeader.tsx` | `title`, `size: 'page' \| 'display'` (the two title roles of §3), `overline?`, `lead?`, `aside?`, `actions?`, `titleDir?` | the serif title with its date line, its lead line, figures or actions at the end (14) | Home, Stats, Topics, Decks, Settings, More, material, note type editor, How to start, AI chats |
| `BackLink` | `page/BackLink.tsx` | `label`, `onBack`, `tone: 'quiet' \| 'brand'` | the "← back to …" link on wide screens (5) | note type editor, AI log, material, a topic level on phone |
| `FullScreen` | `page/FullScreen.tsx` | `row?`, `className` | the full-height paper screen with safe-area padding (4) | review, caught up, session complete, the shell frame |
| `HeaderBar` | `page/HeaderBar.tsx` | `edge: 'top' \| 'bottom'`, `border?`, `sticky?`, `className` | the 48 px bar on top of a pane, or its 56 px footer (7) | card editor, modal frame, document toolbar, topic bar, side panel |
| `LogoMark` | `page/LogoMark.tsx` | `size: 'sm' \| 'md' \| 'lg'`, `className` | the 稽 square (4) | sidebar, onboarding, sign-in, connect |
| `LabeledDivider` | `page/LabeledDivider.tsx` | `children`, `className` | a line with a word in its middle (2) | sign-in ("or"), the review card's answer divider |

`PageHeader` replaces the hand-written `h1` titles; with `Page` and `BackLink` it replaces the local `Frame` in `material/MaterialScreen.tsx`. `components/Placeholder.tsx` moves here in this PR as `page/NotFound.tsx`, since its title becomes `text-page-title` anyway; the pages of PR (b) render it.

### Panels and sections — `components/panel/`

| Component | File | Props | Replaces (uses) | Screens |
|---|---|---|---|---|
| `Panel` | `panel/Panel.tsx` | `as`, `pad: 'none' \| 'compact' \| 'normal'`, `tone: 'plain' \| 'brand'`, `clip: 'hidden' \| 'x'`, `size: 'md' \| 'sm'`, `raised?`, `className` | the white bordered rounded box (51), including Home's and Stats' local `Card`, the topic page's `RailCard` and settings' `GroupBox` | nearly every screen |
| `PanelTitle` | `panel/PanelTitle.tsx` | `title`, `detail?`, `count?`, `hint?`, `end?`, `size: 'lead' \| 'body' \| 'ui'` | the title line inside a padded panel: title, count or detail, an info hint (12) | Stats panels, topic page rail, caught up, session complete, document highlights |
| `PanelHeader` | `panel/PanelHeader.tsx` | `title`, `count?`, `look: 'title' \| 'label'`, `children` (end) | the bordered strip on top of a list panel (4) | Home decks and recent topics, note type preview |
| `PanelRow` | `panel/PanelRow.tsx` | `align?: 'start'`, `gap`, `children` | panels side by side that wrap under each other (8) | Home, Decks, topic page, note type page |
| `PanelColumn` | `panel/PanelColumn.tsx` | `grow`, `basis`, `min?`, `gap?`, `className` | one column of a `PanelRow`, with its flex share (19 shares) | same |
| `PanelGrid` | `panel/PanelGrid.tsx` | `cols: 2 \| 3`, `at?: 'sm' \| 'lg'`, `gap: 3 \| 4 \| 5` | panels in equal columns (4) | Home, empty Home, Stats |
| `Section` | `panel/Section.tsx` | `title`, `count?`, `note?`, `end?`, `heading: 'title' \| 'label' \| 'small'` (`title` takes the phone heading by itself), `tone?: 'danger'`, `gap?` | a titled block: heading, count, note, an action at the end, then content (about 30) | topic page, material, Home and Stats on phone, Topics on phone, deck detail, settings index, AI deck proposal |
| `SectionHeading` | `panel/SectionHeading.tsx` | `title`, `caption?`, `heading`, `tone?`, `end?` | the heading alone, used by `Section` and on its own above two columns (3) | note type page, settings |
| `Pending` | `panel/Pending.tsx` | `height`, `framed?` | the blank box holding a block's place while it loads (9) | Home, Stats |

`PanelRow` holds panels side by side; a row inside a panel is `ListRow` (below). `Section` replaces the exported `Section` in `topics/Material.tsx` (`heading: 'title'`), the local `Section` in `decks/DeckDetail.tsx` (`'label'`) and the hand-written `h3` blocks in `ai/DeckProposal.tsx` (`'small'`). `SectionHeading` replaces settings' `GroupHeading` in `settings/rows.tsx` (`'title'` on wide, `'label'` on phone).

### Rows — `components/rows/`

| Component | File | Props | Replaces (uses) | Screens |
|---|---|---|---|---|
| `ListRow` | `rows/ListRow.tsx` | `as: 'li' \| 'tr' \| 'div' \| 'section'`, `onClick?` (adds the hover tint), `className` | a row in a panel with a soft line under it and none under the last (31) | lists and tables everywhere |
| `ItemRow` | `rows/ItemRow.tsx` | `icon?`, `title`, `meta?`, `badge?`, `end?`, `onClick?`, `chevron?`, `mono?`, `density: 'normal' \| 'compact'` | a list row: icon tile, title over a meta line, actions at the end (about 12) | connected apps, devices, recent imports, sync status, note types, shortcuts, note type fields, the phone list of ways to start |
| `LinkRow` | `rows/LinkRow.tsx` | `icon?`, `label`, `value?`, `valueTone: 'count' \| 'plain'`, and `command` (an id and its params, run with `useRun` inside) or `onClick` | a phone row that opens another screen, with a chevron (8) | More, Settings index |
| `ChevronForward` | `rows/ChevronForward.tsx` | `className` | the chevron pointing forward in the reading direction, flipped in RTL (about 20) | rows, sheets, menus |
| `ChevronBack` | `rows/ChevronBack.tsx` | `className` | the chevron back, flipped in RTL (about 6) | sheet and drawer headers |

`LinkRow` replaces `IndexRow` in `settings/Settings.tsx` and the `row` helper in `shell/More.tsx`. A list panel is a `Panel as="ul" clip="hidden"`.

### Empty states and notices — `components/feedback/`

| Component | File | Props | Replaces (uses) | Screens |
|---|---|---|---|---|
| `EmptyState` | `feedback/EmptyState.tsx` | `icon?`, `title`, `body?`, `actions?`, `look: 'hero' \| 'plain'` | the large empty panel: icon, title, a line, buttons (3) | Topics with no topics, Browse with no results, AI chat |
| `EmptyNote` | `feedback/EmptyNote.tsx` | `children`, `align: 'center' \| 'start'`, `space: 'normal' \| 'roomy'`, `inset?`, `dashed?`, `icon?` | the muted line saying there is nothing to show (about 25) | Stats, Topics, topic page, Decks, search, palette, pending changes, highlights, settings lists |
| `Notice` | `feedback/Notice.tsx` | `children`, `action?`, `className` | an inline note box on the pane colour (3) | unused note types, shortcuts, palette |
| `Banner` | `feedback/Banner.tsx` | `tone: 'plain' \| 'brand'`, `title`, `detail`, `detailTruncate?`, `children` (actions) | a notice bar with a title, a line and buttons (2) | Home: resume session, unfinished import |
| `Shimmer` | `feedback/Shimmer.tsx` + `shimmer.css` | `active?`, `className`, `children` | AI working text that shimmers (5); `features/ai/ai.css` moves here | AI chat, highlights |

### Buttons — `components/buttons/`

| Component | File | Props | Replaces (uses) | Screens |
|---|---|---|---|---|
| `IconButton` | `buttons/IconButton.tsx` | `label`, `size: 'sm' \| 'md' \| 'lg'`, `shape: 'square' \| 'round'`, `tone: 'normal' \| 'muted'`, `inkOnHover?`, `reveal?: 'hover'`, `pressed?`, ref | a button holding only an icon (about 30) | toolbars, menus, rows, the phone top bar |
| `TextLink` | `buttons/TextLink.tsx` | `onClick` or `href`, `tone: 'brand' \| 'muted' \| 'danger'`, `size: 'meta' \| 'ui'`, `icon?: 'out'`, `className` | a text button that looks like a link (17 brand, plus the muted and red ones) | Home, Stats, topic page, deck detail, AI, sign-in |
| `AskAiButton` | `buttons/AskAiButton.tsx` | `onClick`, `size: 'sm' \| 'md'`, `children` | the brand-tinted "Explain with AI" button with a sparkle (3) | Stats, topic page, session complete |
| `CalloutButton` | `buttons/CalloutButton.tsx` | `icon`, `title`, `hint?`, `dense?`, `onClick` | a brand-tinted button row: icon tile, title, hint, chevron (3) | AI welcome, pending changes link, explain start |
| `PhoneTextButton` | `buttons/PhoneTextButton.tsx` | `strong?`, button props | the plain brand text button of a phone bar: Cancel, Save, Done (9) | Browse, card editor, modal frame, search, phone shell, material |

`IconButton` replaces the exported `IconButton` in `material/DocumentToolbar.tsx`.

### Small controls — `components/controls/`

| Component | File | Props | Replaces (uses) | Screens |
|---|---|---|---|---|
| `Pill` | `controls/Pill.tsx` | `tone: 'neutral' \| 'brand' \| 'ok' \| 'warn'` (statuses: the one kind of prop that keeps four options, since each is a meaning), `caps?`, `mono?`, `radius: 'sm' \| 'md'` | a small label on a tint: a status (NOT SAVED, BUILT-IN, NEW TOPIC) or a count (about 10) | proposals, note types, devices, AI log |
| `IconTile` | `controls/IconTile.tsx` | `icon`, `size: 'sm' \| 'md' \| 'lg'`, `tone: 'muted' \| 'brand' \| 'ok' \| 'warn'`, `shape: 'square' \| 'round'` | the rounded square holding a row's icon (12) | empty Home, How to start, search, connected apps, imports, sync, drop zone, AI, Connect |
| `ColorDot` | `controls/ColorDot.tsx` | `color`, `size: 2 \| 2.5 \| 3`, `shape: 'square' \| 'round'` | a small colour mark (10) | topic dot, deck select, legends, highlights, flags, grades |
| `InfoHint` | `controls/InfoHint.tsx` | `text` | the ⓘ that explains a panel: a popover on phone, a tooltip elsewhere (4) | topic page rail; moves out of `TopicPage.tsx` |

### Forms — `components/forms/`

| Component | File | Props | Replaces (uses) | Screens |
|---|---|---|---|---|
| `FormField` | `forms/FormField.tsx` | `label`, `htmlFor?`, `hint?`, `gap: '1.5' \| '2'`, `children` | the small caps label above its control (about 15) | new card, deck and topic, card editor, note type dialog, AI deck proposal |
| `FormError` | `forms/FormError.tsx` | `children`, `className` | the red alert line under a form (6) | sign-in, connect, fresh sign-in, import, shortcuts |
| `OptionText` | `forms/OptionText.tsx` | `title`, `body`, `size: 'sm' \| 'md'` | a title over a line inside a radio or a choice card (6) | custom session, empty Home, How to start |
| `RadioOption` | `forms/RadioOption.tsx` | `value`, `children` | one radio with its label (4) | delete deck, bulk reposition |
| `FilterField` | `forms/FilterField.tsx` | `value`, `onChange`, `label`, `placeholder`, `inputRef?`, `frame: 'boxed' \| 'soft' \| 'bar'`, `size`, `mono?`, `end?` | a search icon and a bare input that filters a list (7) | Decks, Browse, Topics, topic tree, shortcuts, document search, chat list, note types |
| `NullableSelect` | `forms/select/NullableSelect.tsx` | `value: string \| null`, `onChange`, `none`, `placeholder?`, `id?`, `children` | a select with a "none" choice, through the `NONE` sentinel (6) | deck select, note type dialog, new topic, Stats scope, presets |
| `SearchSelect` | `forms/select/SearchSelect.tsx` (+ `useScrollToChosen.ts`) | `value`, `trigger`, `groups`, `placeholder`, `empty`, `onSelect`, `onHighlight?` | a select whose list opens with a search box (2) | theme picker, time zone |

The existing `Field` in `components/StudyField.tsx` is an input that parses its text, not a labelled field; it becomes `ParsedInput` in PR (c).

### Dialogs — `components/dialogs/`

| Component | File | Props | Replaces (uses) | Screens |
|---|---|---|---|---|
| `FormDialog` | `dialogs/FormDialog.tsx` | `open`, `onClose`, `title`, `description?`, `hideDescription?`, `width: 'sm' \| 'md'`, `submitLabel`, `submitDisabled?`, `onSubmit`, `gap?`, `children` | a dialog with a title, a form, Cancel and a main button (about 14) | topic rename, merge and edit, material rename, deck move, bulk retag, move and reposition, new note type, note type change |
| `DialogActions` | `dialogs/DialogActions.tsx` | `onCancel`, `action`, `disabled?`, `submit?`, `onAction?` | Cancel plus the main button in a dialog footer (about 20 of the 29 footers) | `FormDialog`, preset dialog |
| `NameDialog` | `dialogs/NameDialog.tsx` | `open?`, `title`, `description?`, `label`, `initial`, `submitLabel`, `onSubmit(name)`, `onClose` | a dialog with one name field; it closes when the call succeeds (8) | deck rename, preset new and rename, note type rename, card and field add and rename |
| `RequiredDialog` | `dialogs/RequiredDialog.tsx` | `title`, `description?`, `choices?`, `children` | a dialog the user must answer: no close button, Escape ignored (4) | sync attach, another account, replaced library, recovery key |
| `ChoiceOption` | `dialogs/ChoiceOption.tsx` | `title`, `hint`, `onSelect`, `disabled?`, `titleDir?` | a large bordered choice in a required dialog (6) | sync dialogs |
| `ModalForm` | `dialogs/modal/ModalForm.tsx` | `id`, `onSubmit`, `formRef?`, `children` | the form inside a create dialog, with the 18 px gap as `gap-4.5` (4) | new card, deck, topic; export |
| `ModalFooter` | `dialogs/modal/ModalFooter.tsx` | `note`, `option?`, `onCancel`, `children` | the wide footer: a grey note, Cancel, the submit button (3) | new card, deck, topic |
| `SheetBar` | `dialogs/modal/SheetBar.tsx` | `title`, `titleAs?`, `onCancel`, `action`, `onAction?` or `form?`, `canSubmit?` | the phone sheet's top bar: Cancel, title, action (2) | modal frame, card editor |

`NameDialog` replaces `RenameDialog` in `decks/DeckDetail.tsx` and the local `NameDialog` in `settings/NoteTypeEditor.tsx`. The AI drawer's own header stays in `ai` as `DrawerHeader`.

### Search and palette — `components/launcher/`

| Component | File | Props | Replaces (uses) | Screens |
|---|---|---|---|---|
| `LauncherDialog` | `launcher/LauncherDialog.tsx` | `open`, `onClose`, `phone`, `title`, `description`, `width: 'search' \| 'palette'`, `overlayClassName?`, `onEscapeKeyDown?` | the frame: full screen on phone, near the top on wide (2) | search, palette |
| `LauncherBar` | `launcher/LauncherBar.tsx` | `compact?`, `children` | the top bar around the big input (2) | search, palette |
| `LauncherInput` | `launcher/LauncherInput.tsx` | `size: 'phone' \| 'palette' \| 'search'`, ref, input props | the borderless big input (2) | search, palette |
| `LauncherOption` | `launcher/LauncherOption.tsx` | `active`, `onHover`, `onClick`, `className`, `children` | one selectable row (2) | search, palette |
| `LauncherHeading` | `launcher/LauncherHeading.tsx` | `children`, `className` | a group heading in small caps (3) | search, palette |
| `KeyHints` | `launcher/KeyHints.tsx` | `children` | the strip of key hints under the list (2) | search, palette |
| `KeyHint` | `launcher/KeyHint.tsx` | `keys`, `end?`, `children` | one hint in that strip (10) | search, palette |

### Cards, charts and figures — `components/cards/`, `components/charts/`, `components/figures/`

| Component | File | Props | Replaces (uses) | Screens |
|---|---|---|---|---|
| `MarkdownView` | `cards/MarkdownView.tsx` | `source`, `className`, `clamp?` | rendered Markdown in the card-face style (6) | AI answers and thinking, proposal fields, topic summary and description, material note |
| `ChartFrame` | `charts/ChartFrame.tsx` | `color`, `height`, `width?`, `className`, `children`; exports `axisTick` | the chart container with its one series colour and tooltip (7) | bar and line series, sparkline, AI spend |
| `TooltipBox` | `charts/TooltipBox.tsx` | `children`, `className`, `style?`, ref | the small floating box over a hovered value (3) | chart tooltip, heatmap day, card history |
| `Metric` | `figures/Metric.tsx` | `label`, `value`, `detail?`, `tone?`, `size: 'title' \| 'figure' \| 'fluid'`, `look: 'strip' \| 'boxed' \| 'cell'` | a figure with a label and a detail line (about 25 cells) | Stats, topic page, session complete, deck detail, Topics header, AI usage and spend |
| `MetricStrip` | `figures/MetricStrip.tsx` | `columns?`, `padding: 'snug' \| 'normal'`, `children` | figures side by side with thin lines between (5) | Stats, topic page, deck detail, AI log, session complete |
| `BigNumber` | `figures/BigNumber.tsx` | `value`, `unit?`, `size: 'jumbo' \| 'page' \| 'figure'` (the type roles) | a large figure with a small unit on its baseline (3) | Home: due today, streak, retention |
| `Meter` | `figures/Meter.tsx` | `value` (0–1), `fill`, `height: 'hairline' \| 'thin' \| 'thick'`, `round: 'sm' \| 'full'`, `className` | a thin track with a fill (7) | mastery bars, deck mature share, recent topics, answer shares, review progress |
| `StackedMeter` | `figures/StackedMeter.tsx` | `segments: {key, value, className}[]`, `className` | a track split into coloured parts (3) | Home's queue, session complete grades, topic mastery states |
| `LegendItem` | `figures/LegendItem.tsx` | `swatch`, `label`, `value` | a colour square, a label and a number (6) | Home, session complete, AI spend |

`MarkdownView` replaces `Markdown` in `ai/ProposalReview.tsx`, and `Metric` replaces `Stat` in `review/SessionComplete.tsx`. The phone's sideways-scrolling figure cards on the topic page have one user, so they stay private in `TopicStats`.

### Tables — `components/table/`

| Component | File | Props | Replaces (uses) | Screens |
|---|---|---|---|---|
| `DataTable` | `table/DataTable.tsx` | `minWidth`, `framed?`, `maxHeight?`, `footer?`, `children` | a table in a scrolling panel; inside a padded panel it reaches the panel's edges (6) | Stats by deck and topic, Topics table, topic cards, AI log |
| `TableHead` | `table/TableHead.tsx` | `className` | the table's small grey head row (6) | same |
| `SortHeader` | `table/SortHeader.tsx` | `label`, `active`, `descending`, `onSort`, `align`, `strong?` | a column head that sorts (about 12); moves from `stats/sorting.tsx` | Stats, Topics |
| `useSorting` | `table/useSorting.ts` | `(descendingByKey, initial)` | the sort state of a table; moves from `stats/sorting.tsx` | Stats, Topics |
| `NumberCell` | `table/NumberCell.tsx` | `edge?`, `nowrap?`, `warn?` | a right-aligned mono figure (about 12) | Stats, Topics |
| `ColumnHead` | `table/ColumnHead.tsx` | `columns`, `children` | the column label row above a grid list (3) | Home decks, Decks, Browse card table |

A table row is `ListRow as="tr"`.

### Topics and settings — `components/topics/`, `components/settings/`

| Component | File | Props | Replaces (uses) | Screens |
|---|---|---|---|---|
| `TopicChip` | `topics/TopicChip.tsx` | `path`, `surface?`, `truncate?` | a topic's colour dot and mono path in a small bordered chip (3) | topic page, empty Topics, review material panel |
| `TopicRow` | `topics/TopicRow.tsx` | `name`, `detail?`, `dot?`, `mastery`, `onOpen`, `chevron?` | a phone row that opens a topic, with its mastery bar (4) | Topics on phone, subtopics, Stats weakest topics |
| `MaterialIcon` | `topics/MaterialIcon.tsx` | `kind`, `className` | the icon of a material kind: document, note, link, image (4) | review material panel, search, Topics |
| `SettingsGroup` | `settings/SettingsGroup.tsx` | `title`, `caption?`, `tone?: 'danger'`, `children` | a `Section` over a `Panel` of settings rows (26); moves out of `settings/rows.tsx` | every settings section |

### Navigation and side panels — `components/nav/`, `components/sidePanel/`

| Component | File | Props | Replaces (uses) | Screens |
|---|---|---|---|---|
| `NavItem` | `nav/NavItem.tsx` | `href?` (a link) or a button, `run`, `active?`, `icon`, `rail`, `label`, `count?`, `title?` | a sidebar row; it gains the button form with a count that Review and Pending changes write by hand (about 10); moves from `features/shell/NavItem.tsx` | sidebar |
| `NavGroup` | `nav/NavGroup.tsx` | `rail`, `label?`, `end?`, `children` | a group of sidebar rows with its heading, or a hairline on the rail (3) | sidebar |
| `CountBadge` | `nav/CountBadge.tsx` | `count`, `place: 'inline' \| 'rail' \| 'tab'` | the brand pill with a number (4) | sidebar, tab bar |
| `OverlayPanel` | `sidePanel/OverlayPanel.tsx` | `label`, `closeLabel`, `phone`, `onClose`, `className`, `drawerClassName?` | a panel that slides over the content from the end edge, a drawer on phone (2) | review material and explain panels, document explain |
| `ResizeHandle` | `sidePanel/ResizeHandle.tsx` | `resize`, `edge: 'start' \| 'end'` | the thin draggable edge of a pane (2) | side panel, Browse docked editor |

`CountBadge` replaces `RailCount` in `shell/Sidebar.tsx`. The overlay panel is `OverlayPanel` because `SidePanel` (`components/SidePanel.tsx`) is already the resizable panel at the screen's start.

### `packages/ui-web`

- `Button variant="dangerOutline"`: the red outline button of danger zones (5).
- `Button size="xl"`: the 46 px sign-in buttons with the 11 px radius (6).
- `Kbd tone="onBrand"`, passed through `CommandKeys`: the key hint inside a primary button (3). PR (b) moves the two hand-made Space hints onto it (decision 4).

### Counts

77 new components, each with two or more uses. `NavItem`, `SortHeader`, `useSorting` and `InfoHint` move into `components/`, and `Placeholder` moves within it to `page/NotFound`.

Logic shared by several features (`useAccount`, `useSettled`, `useCommandTitle`, `launcherKey`…) is not markup, so it moves in PR (b), §5.

### Visible changes from components

The rule above settles each value; the exact screens are known once the components are built, and the PR lists each with before and after screenshots.

| What | From → to |
|---|---|
| Panel padding | 12 and 16 px join `compact` (16); 20 × 18 is `normal`, and Due today's 24 × 22 becomes `normal` too |
| Page gaps | 4 is `tight`; 5, 6 and 7 become `normal` (5, and 7 on wide), so Topics and the topic page on wide go from 24 to 28 |
| Page titles | the six title sizes become the two roles of §3 |
| Icon buttons | the extra-small size joins `sm`; the compact and padded shapes join `square`; ink 1 and 2 become `normal`, ink 3 and 4 `muted` |
| Icon tiles | 28 px tiles join 32 |
| Empty lines | four spacings become two |
| Filter fields | the pane frame joins `soft` |
| Status pills | muted joins neutral, amber joins warn |
| Metric figures | 24, 26 and 28 become `text-figure` (§3) |

## 5. Domain features (PR b)

> **As built.** The trees below were the plan; the code is the reference where they differ. The larger departures: the app shell landed in `app/shell/` with a `sidebar/` subfolder and `screens.ts`, and `/more` is `pages/MorePage`; some pieces planned for `lib/` in (c) moved already in (b) (`lib/sync/`, `lib/account/`, `lib/read/useServiceQuery`).

Sizes are estimates in lines. Each tree lists every file; `index.ts` exports are listed under it. A hook or small part with a single user sits in that user's file, so most files hold a component with its reading hook below it.

### Decisions

- **TopicsInput goes to `cards`**, not `topics`: it edits a note's tags, and its users are the card editor, bulk retag and the new card form.
- **The sync controller and account flow go to `lib/`** (`lib/sync/`, `lib/account/`), not to the `sync` and `account` features: they have no UI, and as features they would import each other (account's status menu needs the sync view, sync's dialogs need account).
- **Proposals stay in `ai`** (`ai/proposals/`): the chat places the proposal card and the deck panel, Pending changes opens from AI surfaces, and MCP proposals use the same pieces.
- **The library as a whole is its own feature, `library`**: rename, replace from a `.keiko` file, restore a version, clean up deleted items, remove from this device. These act on the library itself (one database per library), not on importing or exporting content. Settings › Data places importExport's groups and library's danger zone. Switching to another library stays in `account`, since switching can also change the signed-in account.
- **Component names stay unique across the app**, so a name always means one thing:
  - Home's `DecksTable` becomes `TodayDeckTable` (`decks/today/`), apart from the Decks screen's `decks/list/DeckTable`.
  - The Browse grid's row and header are `CardTableRow` and `CardTableHeader`, apart from `components/table`.
  - The proposal's local `CardTable` becomes `AffectedCards`, apart from Browse's `CardTable`.
  - Account's `NameDialog` (the "what's your name" step after sign-up) becomes `NameStepDialog`; `NameDialog` is the shared one-field dialog.
  - The custom session's preset radios are `SessionPresetPicker`, apart from the deck's `decks/settings/PresetPicker`.
  - The deck proposal's topics are `ProposedDeckTopics`, apart from deck detail's `DeckTopics`.
  - The document's search bar is `DocumentSearchBar`, apart from the search dialog's `SearchBar`.
  - A topic's next flashcards are `TopicNextCards`, apart from the topic tiles (`TopicCard`, `RecentTopicCards`).
  - Stats' tables are `DeckStatsTable` and `TopicStatsTable`, apart from the topic page's `TopicStats` strip.
- **Shortcut capture is written once**, in `lib/keys/useKeyRecorder.ts`: the shortcuts settings and the palette each record keys with their own effect today.
- **Each piece reads its own data**, even where Home then reads the deck list in three pieces: the reads are local, and the device shares an identical query asked at the same time.
- **Where a piece's hook lives.** A hook with one user goes in that user's file, below the component. It gets its own file when two or more files use it, when a page calls it for a decision, or when it is over about 60 lines. A pure helper under about 20 lines with one user goes in its user's file too.
- **The six small inconsistencies are fixed here**, each where its piece lands, marked "(fixes …)" in the trees: the hand-made Space hints (Home, review), the phone's always-green recent-topic bar, Hard's colour (session complete vs Stats), the settings menu's active shadow, line height 1.55 vs 1.6, and Home's 9 px radius.
- **The three sync choices report failures with `reportFailure`** (Download/Upload, attach, another account), as CLAUDE.md asks, instead of the raw error text.

### Shared logic created in PR (b)

New files go in at their final paths, so PR (c) doesn't move them again. Until (c), two new folders sit next to old files of the same name: `lib/read/` next to `lib/read.ts`, and `lib/ai/` next to `lib/ai.ts`, the worker's AI service. `@/lib/read` and `@/lib/ai` still name the old files, so the new hooks are always imported by their file (`@/lib/read/useServiceQuery`). (c) splits `lib/read.ts` into its folder and moves `lib/ai.ts` to `app/worker/services/deviceAi`.

| What | File | Replaces |
|---|---|---|
| `useAccount()` → `{account, signedIn, known}` | `lib/account/useAccount.ts` | `useQuery('account.get')` + `userId` check (13) |
| `useServiceQuery(id, params)` → `{data, failed, reload}` | `lib/read/useServiceQuery.ts` | hand-made `bus.query` effects for server and AI reads (5) |
| `useSettled(value, ms)` | `lib/screen/useSettled.ts` | typing debounce (4) |
| `useCommandTitle()` | `lib/i18n/useCommandTitle.ts` | command title with English fallback (5) |
| `useKeyRecorder()` | `lib/keys/useKeyRecorder.ts` | shortcut capture in settings and the palette (2) |
| `useAiEnabled()` | `lib/ai/useAiEnabled.ts` | `useSettingValue('ai.enabled') === true` (10) |
| `useProposalToast()` | `lib/ai/useProposalToast.ts` | loading toast that turns into "proposed" or "nothing to change" (2) |
| `messageOf`, `useRunAndClose`, `useBusy` | added to `lib/errors.ts`, which PR (c) moves to `lib/device/errors.ts` | `error instanceof Error ? …` (12), close-then-run (3), `setBusy(true)…finally` (18) |
| `metaLine(parts)` | `lib/i18n/metaLine.ts` | parts joined with " · " (6) |
| `gradeColors` | `components/figures/gradeColors.ts` | each grade's colour as text and fill, used by the review's grades, session complete and Stats' answers (fixes Hard's colour) |
| `launcherKey`, `useScrollActive` | `components/launcher/launcherKeys.ts`, `useScrollActive.ts` | arrow, Enter and Mod+Enter keys in search and the palette (2) |
| `useModalReady(ready)` | `components/dialogs/modal/useModalReady.ts` | each create form's `canSubmit`/`onReady` pair (3) |
| `useSetting`, `SettingSwitch`, `SettingChoice`, `SettingSegmented`, `SettingNumber`, `Choice` | `components/settings/` | a control bound to one setting (about 20) |
| `codeTheme`, `useCodeMirror` | `components/code/` | the CodeMirror theme and value sync shared by the Markdown field and the template editor |
| `MarkdownField` and its parts | `components/markdownField/` | used by cards, topics and material |
| `firstPlainLine` | `packages/markdown` | `plainLine` in Topics and proposals |

### review — the review screen, today's figures on Home, custom sessions

```
features/review/
  index.ts                      20
  useStartReview.ts             40  start a review for a scope, or say there's nothing due; reviewPath, caughtUpPath
  today/
    Greeting.tsx                70  date line, "Good morning", what's due across how many decks
    DueToday.tsx                95  the Due today panel: big count, the review / learning / new bar and its legend, Start (fixes the hand-made Space hint: shared key hint), Custom session, week forecast on wide
    useDueToday.ts              10  today's due count, for DueToday, the sidebar and the tab bar
    ReviewNavItem.tsx           30  the sidebar's Review row with its count
    StartReviewShortcut.tsx     15  Space starts a review on Home; draws nothing
    ResumeSession.tsx           55  the "resume your session" banner, when a session can be resumed
  custom/
    CustomSessionDialog.tsx    120  the custom session dialog with its form state, preset hints and start
    customSession.ts            25  sessionScope, sessionPreset, clampDays
    ScopePicker.tsx             55  scope kind and its deck, topic or search field
    SessionPresetPicker.tsx     50  preset radios, days, flag
  session/
    useReviewSession.ts         30  loading, studying (the current card) or complete
    Studying.tsx               140  the review screen: bar, card, panels, answer bar; one review id per showing; its keys
    SessionBar.tsx              95  the bar on top: exit (round × on phone, "Back" on wide), preview chip, panel toggles
    Progress.tsx                50  deck name, progress meter, done of total
    ReviewPanels.tsx            30  the material or explain panel for the shown card
    useReviewPanel.ts           35  which side panel is open, for which card
    useStudyActions.ts          65  reveal, grade, end, undo, one at a time
    reviewUndo.ts               15  the session's undo scope for the menus
  card/
    ReviewCard.tsx             130  the scrolling stage (tap to reveal on phone), the card's meta line, sides, flag
    CardSides.tsx               50  question, divider, answer
    AnswerBar.tsx              100  Show answer (fixes the hand-made Space hint) or the four grades with their intervals
    useAutoplay.ts              70  plays the card's audio
    CardPreload.tsx             35  renders the next cards ahead; moves from components/CardFace.tsx
  actions/
    FlagMenu.tsx                30  flag the card
    FlagItems.tsx               25  the flag colours, in both menus
    MoreMenu.tsx               130  bury, suspend, forget, edit, due date, info (in a dialog), AI fix
  done/
    DoneScreen.tsx              90  the end-of-session layout: icon, big title, summary line, the bar, the phone Done button
    CaughtUp.tsx                65  "All caught up", when the next card is due, the coming week
    SessionComplete.tsx        135  the session summary screen: summary, scope label, ends the session, this week
    SessionSummary.tsx          70  three figures and the grade split (fixes Hard's colour)
    SlippedTopics.tsx           31  topics that slipped this session
```

`index.ts` exports `useStartReview`, `useReviewSession`, `Studying`, `SessionComplete`, `CaughtUp`, `Greeting`, `DueToday`, `ResumeSession`, `StartReviewShortcut`, `ReviewNavItem`, `useDueToday`.

### decks — deck list and tree, deck detail, presets and study settings, new deck, the deck table on Home

```
features/decks/
  index.ts                      15
  deckTree.ts                   45  findDeck, subtreeIds, useSubtree, useDeckNode
  useDeckToday.ts               10  a deck's queue today (takes the minute, so a long list shares one timer)
  cells/
    DeckCount.tsx               25  one of new, learning, due, dimmed at zero; the count colours
    MatureShare.tsx             20  the mature-share meter with its percent
    StudyDeckButton.tsx         20  the square play button of a deck row
    Swatch.tsx                  13  a deck colour swatch; moves from components/
  today/
    TodayDeckTable.tsx          90  Home's Decks panel: header, sort menu (saved per device), New deck, rows
    TodayDeckRow.tsx            45  one deck with today's counts
    PhoneTodayDecks.tsx         55  Home's deck list on phone, with its rows
    useTodayDecks.ts            15  decks with today's counts, read again each minute
  list/
    DeckList.tsx               140  the Decks screen's list panel: filter bar ("/" hint, Import), filter text, collapsed set, keys
    DeckTable.tsx               55  column head and rows
    DeckRow.tsx                 70  one deck: collapse toggle, counts, mature share, Study
    deckRows.ts                 35  visible rows after filter and collapse, the deck to show first, the grid templates
    useDeckSelection.ts         15  which deck the side panel shows
  detail/
    DeckDetail.tsx             130  the deck's panel (wide) or screen (phone): today's four figures, Study and Browse
    DeckHeader.tsx              35  tile, name, meta line, menu
    DeckTopics.tsx              65  the deck's top topics with mastery, matched to known topics
    DeckNoteTypes.tsx           30  the deck's note types
    DetailRow.tsx               25  a tappable line in those two lists
  menu/
    DeckMenu.tsx                60  colour, rename, move, delete
    MoveDeckDialog.tsx          50  move under another deck
    DeleteDeckDialog.tsx       120  delete or purge, where its cards go, with its state and run
  settings/
    studySettings.ts            20  types and editedSettings (shared by deck and preset drafts)
    StudySettingRow.tsx         35  a setting row with "inherited" or "use inherited"
    StudySettings.tsx           95  limits, scheduler, retention, order
    AdvancedStudySettings.tsx   65  steps, max interval, FSRS weights or SM-2
    DeckStudySettings.tsx       55  study settings with the deck's draft, Cancel and Save
    PresetPicker.tsx           125  preset select and its edit, rename, delete, new
    PresetDialog.tsx           130  edit a preset: its draft, recalculation warning, save
  newDeck/
    NewDeckDialog.tsx           35  the New deck dialog
    NewDeckForm.tsx            150  name, colour, parent, empty or AI, what the deck inherits; its state and create
    DeckColorPicker.tsx         45  the colour choice
    StartChoice.tsx             25  Empty or Build with AI
```

`index.ts` exports `DeckList`, `DeckDetail`, `useDeckSelection`, `TodayDeckTable`, `PhoneTodayDecks`, `NewDeckDialog`, `PresetDialog`.

### topics — topic list and tree, topic page, topic menu, new topic, recent and pinned topics

```
features/topics/
  index.ts                      30
  useTopic.ts                   10  one topic (found, missing or loading)
  useTopicEdits.ts              55  rename, merge, delete, update, save summary, with navigation after
  PinnedTopicsNav.tsx           45  the sidebar's pinned topics
  list/
    useTopicList.ts             30  topics with sort and filter (paged), useTopicCounts
    TopicsHeader.tsx            25  title, subtitle, two figures
    TopicsToolbar.tsx          120  filter tabs (all, studied, unstudied), the deck the list is limited to, grid sort, grid or table
    NoTopics.tsx                38  the empty Topics screen
  results/
    TopicResults.tsx            45  the grid or the table, then Show more
    topicMeta.ts                30  sort orders; the cards, decks, due line
    TopicCard.tsx               77  one grid tile with its documents, links and images
    TopicTable.tsx              90  the table and its rows
  phone/
    PhoneTopicsHeader.tsx       15  title and New topic on phone
    PhoneTopicBrowser.tsx      110  search, filter, matches or drill-down along the trail through the tree
    TopicLevel.tsx              70  one level of the tree with back and open links
    Subtopics.tsx               35  a topic's subtopics on phone
  recent/
    RecentTopics.tsx            75  Home's recent topics panel (wide), with its rows and mastery
    RecentTopicCards.tsx        70  "Continue" cards on phone (Home and Topics) (fixes the always-green bar: coloured by mastery)
    useRecentTopics.ts          12  the most recently studied topics
  tree/
    TopicTree.tsx               45  the topic tree with its filter
    TopicTreeRow.tsx            64  one tree row
    useTopicTree.ts             50  current node, open set, rows
    treeNodes.ts                50  findInTree, rowsOf, byMastery, counts, ancestors
    TopicTreePanel.tsx          38  the tree as a resizable side panel
    useTopicTreePanel.ts        18  whether the panel is open, its width, peek
    TopicTreeButton.tsx         35  the tree in a drawer on phone
  menu/
    TopicMenu.tsx               28  the … menu
    TopicContextMenu.tsx        20  the right-click menu
    TopicMenuItems.tsx          70  the shared items, with pin and unpin
    TopicDialogs.tsx            17  the open dialog
    RenameTopicDialog.tsx       40  rename
    MergeTopicDialog.tsx        50  merge into another topic
    DeleteTopicDialog.tsx       30  delete
  header/
    TopicBar.tsx                15  the sticky bar on wide
    TopicMeta.tsx               25  chip, pin, menu, counts, updated
    TopicHeader.tsx             55  title, description, actions
    EditTopicDialog.tsx         55  edit title and description
    TopicBackBar.tsx            25  back to the parent topic on phone
  main/
    TopicStats.tsx              85  the figure strip (sideways cards on phone): retention, minutes, goal, week change
    MasteryStates.tsx           30  the mastery split
    TopicSummary.tsx           105  the summary section: editor, text with "read full", or empty note
    TopicNextCards.tsx          85  the topic's five next cards
    TopicBrowseLink.tsx         15  "Browse N cards" on phone
  rail/
    WeakSpots.tsx               45  weak spots with "ask why"
    InDecks.tsx                 32  decks holding the topic
    ReviewBars.tsx              31  reviews this month
  newTopic/
    NewTopicDialog.tsx          35  the New topic dialog
    NewTopicForm.tsx           125  parent, name, path preview, title, summary, material; its state and create
    TopicParentSelect.tsx       25  the parent select
    PendingMaterials.tsx        55  files and links picked before the topic exists
```

`index.ts` exports `useTopic`, `useTopicCounts`, `TopicsHeader`, `TopicsToolbar`, `TopicResults`, `NoTopics`, `TopicTree`, `PhoneTopicsHeader`, `PhoneTopicBrowser`, `TopicTreePanel`, `useTopicTreePanel`, `TopicTreeButton`, `TopicBar`, `TopicHeader`, `TopicBackBar`, `TopicMenu`, `TopicStats`, `Subtopics`, `TopicSummary`, `TopicNextCards`, `TopicBrowseLink`, `WeakSpots`, `InDecks`, `ReviewBars`, `RecentTopics`, `RecentTopicCards`, `useRecentTopics`, `PinnedTopicsNav`, `NewTopicDialog`.

### material — a topic's materials, the document viewer, highlights

```
features/material/
  index.ts                      15
  useMaterialItem.ts            15  one material: viewer, reading page or not found
  useFileUrl.ts                 25  a stored file as a URL; moves from lib/media.ts
  CardMaterialPanel.tsx        107  the review's material panel: each of the card's topics with its materials
  list/
    TopicMaterials.tsx          60  documents, links and images on the topic page
    PhoneTopicMaterials.tsx     40  the same on phone
    useMaterial.ts              10  a topic's materials
    MaterialMenu.tsx            70  rename (in a dialog), remove
    DocumentCards.tsx           40  document tiles
    LinkRows.tsx                32  link rows
    ImageFigure.tsx             28  an image
  add/
    useAddMaterial.ts           45  add files and links (also used by New topic)
    materialFiles.ts            20  kindOf, titleOf, MATERIAL_TYPES, isWebUrl
    AddLinkForm.tsx             31  add a link
    UploadButton.tsx            20  Upload with its hidden file input
  reader/
    BackToTopic.tsx             25  back bar on phone, back link on wide
    NoteMaterial.tsx            88  a note, with Edit, its editor and draft
    ImageMaterial.tsx           10  an image
    LinkMaterial.tsx            16  a link
  document/
    DocumentViewer.tsx         122  toolbar, search, page, highlights; a tree slot the page fills; opens the PDF; its keys
    types.ts                    30  ViewedDocument, PageMark, PageSelection
    useSelection.ts             36  the selected text
    usePageView.ts              50  page, zoom, page width
    DocumentSurface.tsx         45  the grey surface with the page and selection menu
    PhonePager.tsx              25  previous, page, next on phone
    DocumentToolbar.tsx        134  tree toggle, back, title, pager with its page field, zoom, search, open original
    useDocumentSearch.ts        83  search state, every page's text once a search opens, the matches
    DocumentSearchBar.tsx       54  the search bar
  document/page/
    PdfPage.tsx                142  canvas, marks, text layer; renders the page and places the marks
    selectionRange.ts           32  a selection as offsets in the page text
    pageMarks.ts                22  highlights and the current match on a page
    pdf.ts                      45  openPdf, pageText, documentService
    pdfPage.css                 93  the text layer and marks
  highlights/
    useHighlights.ts            15  the document's highlights and counts
    useHighlightActions.ts      45  highlight, make a card, explain
    Highlights.tsx              70  the highlights panel on wide, the drawer on phone, the list or its empty note
    HighlightItem.tsx          110  one highlight with its menu and its note
    SelectionMenu.tsx           50  the toolbar over selected text
    DraftCards.tsx              25  draft cards from highlights with AI
```

`index.ts` exports `useMaterialItem`, `DocumentViewer`, `BackToTopic`, `NoteMaterial`, `ImageMaterial`, `LinkMaterial`, `TopicMaterials`, `PhoneTopicMaterials`, `CardMaterialPanel`, `useAddMaterial`, `AddLinkForm`, `MATERIAL_TYPES`, `documentService`.

### cards — browsing, the card editor, new card, card info

```
features/cards/
  index.ts                      25
  browse/
    CardList.tsx                85  the phone card list
    DockedEditor.tsx            70  the editor docked beside the table
    SelectionBar.tsx            40  Select all, count, Done on phone
    SelectButton.tsx            20  "Select" on phone
    PhoneEditor.tsx             20  the full-screen editor on phone
    useVirtualRows.ts           30  virtual rows that load more near the end
    BrowseNavRow.tsx            15  More's Browse row with the card count
  browse/state/
    BrowseProvider.tsx         160  the shared Browse state: typed text, query, debounce, pages of 200 and the query error, open card, editor
    useBrowse.ts                25  useBrowse for the pieces, useBrowseLayout for the page
    useBrowseSelection.ts       50  selection and select all
    useBrowseKeys.ts            35  Browse's keys
  browse/filters/
    QueryField.tsx              35  the query input
    FilterBar.tsx               80  pills (one per filter), add filter, count or error
    filters.ts                  25  the filters in a query
    AddFilter.tsx               60  add a deck, topic or note type filter
    NoResults.tsx               40  nothing matches
  browse/table/
    CardTable.tsx               90  the table panel with virtual rows and the columns that fit
    columns.ts                  55  widths, which columns fit, grid template
    ColumnsMenu.tsx             45  choose columns
    CardCell.tsx                65  one cell per column
    CardTableHeader.tsx         50  select all and sort
    CardTableRow.tsx            45  one row
  bulk/
    useBulkBar.ts               50  the selected cards and the open dialog
    useBulkActions.ts           90  the bulk actions
    MoreActionsMenu.tsx         35  the "more" menu
    PhoneBulkBar.tsx            40  the bottom bar on phone
    FloatingBulkBar.tsx         60  the floating bar on wide
  bulk/dialogs/
    BulkDialogs.tsx             55  the open bulk dialog
    RetagDialog.tsx             40  add and remove topics
    MoveDialog.tsx              35  move to a deck
    RepositionDialog.tsx        40  reposition new cards
  editor/
    CardEditor.tsx             120  the editor: header, fields or the card as in review, info, footer
    useCardDraft.ts            120  draft, dirty, save, discard, save on leave; the update it makes
    CardEditorHeader.tsx        50  sheet bar on phone, header bar on wide
    CardFields.tsx              55  note type, fields, topics, deck
    CardEditorFooter.tsx        35  unsaved hint, Discard, Save
    CardEditorDialog.tsx        35  the editor in a dialog: full screen or centred
    NoteTypeSelect.tsx          30  choose a note type
    TopicsInput.tsx            140  the topics a note is tagged with, and suggestions for the typed text
  card/
    CardInfo.tsx                70  the card's figures and history
    CardHistory.tsx             85  the review marks
    DueDateDialog.tsx           73  set the due date
    NoteTypeDialog.tsx         155  change the note type: the field and template maps
    MapRows.tsx                 45  the mapping rows
  newCard/
    NewCardDialog.tsx           30  the New card dialog
    NewCardForm.tsx             85  deck, note type, fields, topics, keep open
    useNewCardForm.ts           95  defaults, values, submit
```

`index.ts` exports `BrowseProvider`, `useBrowseLayout`, `QueryField`, `FilterBar`, `SelectButton`, `ColumnsMenu`, `CardTable`, `CardList`, `NoResults`, `SelectionBar`, `PhoneBulkBar`, `FloatingBulkBar`, `DockedEditor`, `PhoneEditor`, `BrowseNavRow`, `CardEditorDialog`, `NewCardDialog`, `NewCardRequest`, `CardInfo`, `DueDateDialog`.

### noteTypes — note type list, editor, templates, preview

```
features/noteTypes/
  index.ts                      15
  NewNoteTypeDialog.tsx         70  name and "start from"
  NoteTypeDraft.tsx            120  the provider the page wraps the pieces in: draft, dirty, template and side, save, discard
  draft.ts                      55  the draft, its changes, the type as edited
  editor/
    NoteTypeHeader.tsx          70  back, name, rename, Duplicate, notes count
    PaneSwitch.tsx              20  Edit / Preview on phone
    ColorsSection.tsx           35  paper, text, drawings
    AutoplaySection.tsx         25  autoplay
    DeleteSection.tsx           50  delete the note type
    DraftPreview.tsx            20  the preview of the type as edited
  templates/
    TemplatesHeading.tsx        12  the "Cards" heading
    TemplatesPanel.tsx          65  tabs, toolbar, code, insert bar (insert a field), save bar
    TemplateTabs.tsx            65  card tabs, add, card menu
    TemplateDialog.tsx          85  add, rename, remove a card
    TemplateToolbar.tsx         65  front, back, styling; Format
    SaveBar.tsx                110  not saved, what saving would change, Discard, Save
  templates/code/
    TemplateCode.tsx           105  the template editor
    codeExtensions.ts           60  highlight, field marks, keys
    formatCode.ts               21  Prettier
  fields/
    FieldsSection.tsx           40  the fields
    FieldRow.tsx                60  one field, draggable
    FieldDialog.tsx             55  add, rename, remove a field
    fieldUses.ts                25  where a field shows
  preview/
    NoteTypePreview.tsx        125  the preview panel and which card it shows
    PreviewNav.tsx              40  card picker, previous, next, shuffle
    CardPicker.tsx              85  the card picker and its query
    PreviewCard.tsx             85  the card rendered in the chosen theme
    sample.ts                   65  the sample note
  list/
    NoteTypeList.tsx           125  the note types settings section: filter and New, mine and built-in
    NoteTypeRow.tsx             60  one note type
    UnusedNotice.tsx           100  the unused note types notice; moves from components/
```

`index.ts` exports `NoteTypeList`, `NoteTypeDraft`, `NoteTypeHeader`, `PaneSwitch`, `TemplatesHeading`, `TemplatesPanel`, `FieldsSection`, `ColorsSection`, `AutoplaySection`, `DeleteSection`, `DraftPreview`.

### stats — the Stats screen, streak and retention on Home

```
features/stats/
  index.ts                      20
  filter/
    StatsFilterProvider.tsx     35  range, scope (with the deleted-scope fallback), goal, read once
    useStatsFilter.ts           15  the filter for the pieces
    StatsHeader.tsx             88  title, range (1m, 3m, 1y, all), AI, export the review log
    ScopeSelects.tsx            58  deck or topic, the choices and the current one
  panels/
    StatsKpis.tsx              110  the five figures (2×2 on phone) and their changes
    HistoryPanel.tsx            65  the heatmap panel: day counts and labels
    Heatmap.tsx                130  the heatmap: shades, weeks, month labels, a day's tooltip
    RetentionPanel.tsx          65  retention over time
    TimePanel.tsx               40  time studied
    AnswersPanel.tsx            50  answer shares and their bars (fixes Hard's colour)
  forecast/
    ForecastPanel.tsx           75  the forecast panel with its total and chart
    useForecast.ts              15  the forecast
    WeekForecast.tsx            30  the week on Home's Due today panel
  tables/
    DeckStatsTable.tsx          80  by deck, its rows and sort
    TopicStatsTable.tsx         75  by topic, its rows and sort
    WeakestTopics.tsx           30  weakest topics on phone
    columns.tsx                 30  the retention cell (amber below the goal) and the sorts
  today/
    Streak.tsx                  40  Home's streak panel
    RecentRetention.tsx         55  Home's retention panel, its change and points
    Sparkline.tsx               49  moves from components/
```

`index.ts` exports `StatsFilterProvider`, `StatsHeader`, `StatsKpis`, `HistoryPanel`, `ForecastPanel`, `RetentionPanel`, `TimePanel`, `AnswersPanel`, `DeckStatsTable`, `TopicStatsTable`, `WeakestTopics`, `Streak`, `RecentRetention`, `WeekForecast`.

### ai — chat, composer, proposals and pending changes, explanations, AI settings

```
features/ai/
  index.ts                      25
  AiMark.tsx                    10  the sparkle tile that marks the AI
  chats/
    useChatRoute.ts             25  off, waiting or ready; which chat; the new chat's id
    ChatsPanel.tsx              30  the chat list as a side panel
    ChatsHeader.tsx             28  the phone title with New chat
    ChatList.tsx                77  chats grouped by time (today, this week, older)
    ChatRow.tsx                109  one chat, renamed in place, with its menu (rename, delete)
  chat/
    Conversation.tsx           112  the conversation: welcome or timeline, composer, deck panel; stays at the bottom
    useConversation.ts          98  the chat, live answer, draft, send, stop, resume; analyse a session or topic
    useChatDraft.ts             12  the unsent text, per chat (chat and explanations)
    AiUnavailable.tsx           20  "AI is off" with a link to settings
    Welcome.tsx                120  the empty chat and a task chat's welcome: intro, suggestions, "analyse your last session"
    liveAnswer.ts               77  the answer events folded into segments
    useLiveAnswer.ts            48  the answer as it streams, painted per frame
  timeline/
    Timeline.tsx               139  the chat's entries, status lines, quick replies
    AnswerRun.tsx              107  one answer run, as blocks, with the AI mark
    pieces.ts                   85  answer pieces, tallies, grouping
    Pieces.tsx                 102  text, activity, thinking (as Markdown), "searched the web for …", sources
    Activity.tsx               105  a group of tool calls and searches, one row per call
    UserBubble.tsx              77  your message with its context and what it carried
    UserCharts.tsx              81  a session's or a trend's chart in your message
  composer/
    Composer.tsx               149  chips, textarea, tools; attach, context, search, send; the cold-cache hint
    ComposerTools.tsx           80  the tools on phone and on wide
    SendButton.tsx              22  send and stop (also in explanations)
    ComposerSheet.tsx           75  the phone tools drawer
    DrawerHeader.tsx            16  title, or back and title
    DrawerRow.tsx               28  a drawer row
  composer/model/
    ModelEffort.tsx             35  the drawer on phone, the menu on wide; the trigger's label
    modelEffort.ts              50  models, the chosen one, set; effort names; "recommended"
    ModelSheet.tsx              80  model and effort on phone
    ModelMenu.tsx               65  model and effort on wide
  context/
    ContextChip.tsx             46  an attached item
    ContextPicker.tsx          115  the attach popover: search items, their options, the latest session
    contextOptions.ts           68  results as options
  proposals/
    ProposalCard.tsx            75  a proposal in a chat message
    ProposalReview.tsx          95  review a proposal, and the large changes dialog
    ProposalFooter.tsx          35  log toggle, apply, discard
    ProposalPill.tsx            23  the proposal's status
    useProposal.ts              22  a proposal with its impact, how many changes
    types.ts                    15  Impact, ItemImpact, Facts…
    useDescribe.ts              96  a change's headline, an item's title, its detail line
    CommandLog.tsx              44  the commands a proposal runs
    CommandLogToggle.tsx        24  show the log
  proposals/items/
    ItemList.tsx                50  the changes in order, or a note split's order
    ItemView.tsx                90  one change, with a proposed note's fields
    ItemHeader.tsx              98  number, kind tag, edit, keep or leave out
    NoteEdit.tsx                50  edit a proposed note
    AffectedCards.tsx          111  the cards a change touches, their facts now and after
    NoteTags.tsx                34  tags added or removed
  proposals/pending/
    PendingChanges.tsx          95  the pending changes dialog and its proposals
    PendingSection.tsx          80  one proposal in it, where it came from and when
    usePendingCount.ts           4  how many are pending
    PendingChangesLink.tsx      11  the callout on the phone chat list
    PendingChangesRow.tsx       10  More's row, when AI is off
    PendingNavItem.tsx          26  the sidebar row with its count
  proposals/deck/
    DeckProposal.tsx            72  a proposed deck, its summary line, create and discard
    DeckPanel.tsx               40  the deck panel beside the chat (with its context)
    DeckFields.tsx              70  name and parent; rename, move
    ProposedDeckTopics.tsx      60  the deck's topics
    deckItems.ts                35  cards and other items
    DeckCards.tsx               90  the proposed cards with the unchecked filter, one row each
  explain/
    Explanation.tsx            145  an explanation: its sources, answer, continue in chat, or the call to action; its chat, live answer, propose a card (fixes line height: leading-reading)
    FollowUps.tsx               80  Simpler, Analogy, Propose card, ask a follow-up
    ExplainPanel.tsx            20  the overlay panel holding it
  settings/
    AiSettings.tsx              80  the AI settings section
    McpInstead.tsx              40  "use your own AI through MCP"
    useAiService.ts             30  providers, models, usage
    ModelsGroup.tsx             40  the model per kind
    ProviderRow.tsx            110  a provider: connected or key form; test, connect, disconnect
  settings/log/
    AiLog.tsx                  150  the AI log: range, page, open groups, export, pages
    logFormat.ts                45  ranges, labels, cache notes
    LogTotals.tsx               35  the totals strip
    LogTable.tsx                55  the log table
    LogGroupRow.tsx             80  one group of requests
    LogRequestRow.tsx           65  one request
    Spend.tsx                   90  spend by day
```

The proposal fields use `leading-reading` too (fixes line height 1.55 vs 1.6).

`index.ts` exports `useChatRoute`, `Conversation`, `ChatList`, `ChatsPanel`, `ChatsHeader`, `AiUnavailable`, `PendingChanges`, `PendingChangesLink`, `PendingChangesRow`, `PendingNavItem`, `usePendingCount`, `Explanation`, `ExplainPanel`, `AiSettings`, `AiLog`.

### account — sign in, connect, profile, recovery key, account status, connected apps

```
features/account/
  index.ts                      20
  AccountSurfaces.tsx           35  the profile and recovery key dialogs, opened by ui actions
  AuthFrame.tsx                 40  the sign-in and connect frame: mark, title, card
  Avatar.tsx                    20  moves from components/
  recoveryKey.ts                45  the shown key, download
  RecoveryKeyDialog.tsx         65  "save your recovery key"
  useFreshSignIn.tsx           115  ask to sign in again before a sensitive action, with its dialog
  signIn/
    SignInPanel.tsx             70  passkey, providers, create passkey, lost passkey
    useSignIn.ts                95  every sign-in path and what follows
    SignInButtons.tsx           65  the passkey and provider buttons
    providers.tsx               48  the providers' icons, tints and names
    RecoverForm.tsx             50  sign in with the recovery key
    OfflineLink.tsx             13  "use offline"
    SignInDialog.tsx            54  sign in from inside the app
  connect/
    ConnectFlow.tsx             65  connecting an app: every step
    useConnect.ts               97  the step, allow, switch account; the connect calls (moved from lib/auth.ts)
    connecting.ts               35  CONNECT_PATH, the signed request
    AllowStep.tsx               97  the account and "use another", permissions, Allow
    ConnectSignIn.tsx           40  sign in to connect
  profile/
    ProfileDialog.tsx          109  edit name and picture
    saveProfile.ts              20  the profile save, shared by both dialogs
    squarePicture.ts            25  crop the picture; moves from lib/files.ts
    NameStepDialog.tsx          95  "what's your name" after sign-up, and whether to ask
  status/
    AccountStatus.tsx          106  the account menu and its trigger: name, status line, warn, busy, main action
    StatusTrigger.tsx           68  the sidebar, rail and row triggers, with the sync dot on the avatar
    AccountMenu.tsx             95  the menu, with the other libraries
    AnotherAccountDialog.tsx    58  stay with this library's account or go to the signed-in one (reports failures with reportFailure)
  settings/
    AccountGroup.tsx            55  profile, recovery key, sign out
    SignedOutGroup.tsx          30  library name (library's LibraryNameRow) and sign in
    DeleteAccountGroup.tsx      30  the danger group
    DeleteAccountDialog.tsx    125  type to confirm, keep the library, export first; export and delete
  connectedApps/
    ConnectedAppsSettings.tsx   45  the connected apps section
    McpAddressGroup.tsx         40  the MCP address with copy
    ConnectedAppsGroup.tsx      50  connected apps and disconnect
    TimeZoneRow.tsx             60  the apps' time zone, this device's first
```

`index.ts` exports `AccountSurfaces`, `AuthFrame`, `SignInPanel`, `OfflineLink`, `NameStepDialog`, `RecoveryKeyDialog`, `ConnectFlow`, `CONNECT_PATH`, `AccountStatus`, `AnotherAccountDialog`, `AccountGroup`, `SignedOutGroup`, `DeleteAccountGroup`, `ConnectedAppsSettings`.

### sync — sync screens and dialogs, sync settings

The controller and its status helpers move to `lib/sync/` (see "Decisions").

```
features/sync/
  index.ts                      10
  SyncScreens.tsx               60  the syncing overlay, the dialog the controller asks for, "synced" and notice toasts
  dialogs/
    SyncingDialog.tsx           70  progress of a big sync, shown only for big or watched syncs, after 300 ms
    ReplacedDialog.tsx          30  the library was replaced: Upload or Download (reports failures with reportFailure)
    AttachDialog.tsx            45  merge or replace when attaching (reports failures with reportFailure)
    useDrastic.tsx              40  the typed confirmation for Upload or Download
  settings/
    SyncSettings.tsx            30  the sync section: account groups, sync, devices, troubleshooting
    SyncGroup.tsx               45  status and the sync switches
    SyncStatusRow.tsx           65  last sync and Sync now
    DevicesGroup.tsx            85  devices, one row each, and remove
    TroubleshootingGroup.tsx    35  Upload or Download by hand
```

`index.ts` exports `SyncScreens`, `SyncSettings`.

### importExport — import, export, unfinished imports, the Data section's import and export

```
features/importExport/
  index.ts                      15
  import/
    ImportDialog.tsx            74  drawer on phone, dialog on wide; the footer per step
    useImport.ts               134  open, read, start, cancel, close; the steps and sizes
    ImportSteps.tsx             65  drop zone, reading, inspect, decks, progress, done
    handedFile.ts               45  a file handed to the dialog; ANKI_TYPES
    ResumeImport.tsx            46  Home's "unfinished import" banner, when the import's file is here
    useAbortImport.ts           15  abort it
  import/steps/
    InspectStep.tsx             75  what the package holds
    ChooseDecks.tsx             72  which decks to import, merged where
    DoneStep.tsx                57  what was imported
  export/
    ExportDialog.tsx            47  the export dialog
    ExportForm.tsx             140  what and how to export; its state and run
    ExportScopeSelect.tsx       45  the deck or topic to export
  settings/
    ImportExportSettings.tsx    47  the Data section's import and export groups
    ImportGroup.tsx             80  drop zone and recent imports (running first, then the last five)
    ImportRow.tsx               60  one import
```

`index.ts` exports `ImportDialog`, `ResumeImport`, `handImportFile`, `ANKI_TYPES`, `ExportDialog`, `ImportExportSettings`.

### library — rename, replace, versions, clean up, remove

```
features/library/
  index.ts                       5
  LibraryDangerZone.tsx         22  the library actions in Settings › Data
  ReplaceLibraryRow.tsx         80  replace from a .keiko file: pick, replace, cancel
  VersionsRow.tsx               85  restore a version
  CleanUpRow.tsx                60  clean up deleted items, with progress
  RemoveLibraryRow.tsx          32  remove the library from this device
  LibraryNameRow.tsx            40  rename this library; moves from account's settings
```

`index.ts` exports `LibraryDangerZone`, `LibraryNameRow`.

### settings — the settings frame, general, review and appearance preferences, shortcuts

AI, note type, sync, account, data and library settings live in their own domains; the Settings page places them.

```
features/settings/
  index.ts                      12
  ShortcutSettings.tsx         105  the shortcuts section: commands with keys, grouped and filtered
  ShortcutRow.tsx               55  one command and its keys
  frame/
    sections.ts                 25  the sections, their titles and back targets
    SettingsFrame.tsx           45  the wide frame: title, menu, reading column
    SettingsMenu.tsx            40  the side menu (fixes the active item's shadow)
    PhoneSettingsSection.tsx    35  the phone section: back bar, title, body
    SettingsIndex.tsx           65  the phone settings index
  preferences/
    GeneralSettings.tsx         50  language, week start, day start, start screen, resume
    ReviewSettings.tsx         120  scheduler, retention (slider), steps, limits, order, display
    AppearanceSettings.tsx      80  theme, card text size (slider and sample), density, motion
    ThemePicker.tsx            115  light, dark, system and their themes, each with its swatches
```

`index.ts` exports `SettingsFrame`, `SettingsMenu`, `PhoneSettingsSection`, `SettingsIndex`, `isSettingsSection`, `GeneralSettings`, `ReviewSettings`, `AppearanceSettings`, `ShortcutSettings`.

### onboarding — how to start, the empty library

```
features/onboarding/
  index.ts                      12
  useOpenLibraryFile.ts         50  open a .keiko file; moves from components/OpenLibraryFile.tsx
  OpeningLibrary.tsx            40  its hidden input and progress dialog
  empty/
    useLibraryEmpty.ts          10  whether every deck is empty
    useStartWays.ts             55  the ways to start and their actions
    StartWayList.tsx            30  the ways on phone
    StartWayGrid.tsx            30  the ways on wide
    HowItWorks.tsx              30  the three steps
  start/
    OnboardingFrame.tsx         40  logo, steps, content
    HowToStart.tsx             120  "how do you want to start", one option each
    useNeedsOnboarding.ts       67  whether to show it; whether the account already has a library
```

`index.ts` exports `useLibraryEmpty`, `StartWayList`, `StartWayGrid`, `HowItWorks`, `OnboardingFrame`, `HowToStart`, `useNeedsOnboarding`.

### search — the search dialog

```
features/search/
  index.ts                       3
  SearchDialog.tsx              85  places the bar, filters, results, key hints
  useSearch.ts                 140  open, query, filter, active row, keys, ask AI; results kept while new ones load
  SearchBar.tsx                 45  the input; Cancel on phone, Esc on wide
  SearchFilters.tsx             45  filters with counts
  SearchResults.tsx            112  the grouped list, one row per result, the matched text
  rows/
    row.ts                      25  the row type and group titles
    useSearchRows.ts            35  builds the rows
    recentRows.tsx              50  pinned and recent topics, last decks
    libraryRows.tsx             55  topics and materials
    cardRows.tsx                55  cards, "all N cards", decks
    actionRows.tsx              30  new card, ask AI
```

`index.ts` exports `SearchDialog`.

### palette — the command palette

```
features/palette/
  index.ts                       3
  Palette.tsx                   75  the dialog: bar, body, key hints
  PaletteBar.tsx                50  prompt, back chip, input
  PaletteBody.tsx               95  recording, typing, picking, options or commands
  PaletteRow.tsx                35  one row
  state/
    usePalette.ts              120  the palette's state; titles and locations
    usePaletteActions.ts       100  choose, apply, pick, back, remember
    usePaletteKeys.ts           40  the keys
    useShortcutRecording.ts     40  record a shortcut from the palette
  commands/
    CommandRows.tsx             60  the grouped commands
    groups.ts                   35  groups and their order
    rankRows.ts                 77  fuzzy matching and order
    usePaletteRows.ts           35  rows and recent commands
  values/
    OptionChoices.tsx           80  a setting's options with swatches and labels
    values.ts                   65  setting values, typed text, the choices and the first one
    useSettingPreview.ts        50  preview the highlighted option
    usePickTargets.ts           53  the pickers; decks, topics, presets, note types to pick
```

`index.ts` exports `Palette`.

### The app shell — `app/shell/` (not a feature)

The sidebar, the tab bar and the phone top bar are app layout. They place feature pieces: `ReviewNavItem`, `PinnedTopicsNav`, `PendingNavItem`, `AccountStatus`.

```
app/shell/
  Shell.tsx                     90  the shell frame: sidebar or bars, the outlet, the palette; asks for persistent storage, opens the start screen
  screens.ts                    30  the top-level screens and "is this current"
  PhoneTopBar.tsx               45  the phone's top bar: search, new card, avatar
  TabBar.tsx                    55  the tab bar
  sidebar/
    Sidebar.tsx                 75  the sidebar, expanded or rail
    SidebarHeader.tsx           30  logo toggle and wordmark
    ScreenLink.tsx              35  one screen's row
```


## 6. Pages (PR b)

16 pages. Each reads its params, picks the arrangement and places pieces. "Page", "PanelRow" and the like are the structural components of §4; every other name comes from a feature's index.

Two pages beyond one per route:

- **NoteTypePage.** The note type editor is full width, has no settings menu, and has its own phone and wide layouts. `Settings.tsx` already special-cases it, and keeping it apart keeps SettingsPage under 80 lines.
- **OnboardingPage.** App renders "How do you want to start" outside the router, as it renders sign-in and connect.

A missing route renders `NotFound` (`components/page/NotFound.tsx`) directly; it needs no page.

| Route | Page | Phone | Wide | Lines |
|---|---|---|---|---|
| `/` | `pages/HomePage.tsx` | Calls `useLibraryEmpty` (shows nothing until it knows). `Page` with `StartReviewShortcut`, `Greeting`, `ResumeSession`, `ResumeImport`. Empty library: `StartWayList`, `HowItWorks`. Otherwise: `DueToday` (phone), a 2-column `PanelGrid` with `Streak` and `RecentRetention`, `PhoneTodayDecks`, `RecentTopicCards`. | Same head, `sm:gap-7`. Empty library: `StartWayGrid`, `HowItWorks`. Otherwise a `PanelRow` with `DueToday` (grow 2, basis 460) beside a `PanelColumn` (basis 260) of `Streak` and `RecentRetention`; then a `PanelRow` (top-aligned) with `TodayDeckTable` (grow 2, basis 560) and `RecentTopics` (basis 320). | 60 |
| `/more` | `pages/MorePage.tsx` | `Page` (`bottom="roomy"`), `PageHeader` "More", a `Panel` of `BrowseNavRow`, `LinkRow`s to Stats, Settings and Import, `PendingChangesRow`; then `AccountStatus` (row). Each `LinkRow` gets its command (`nav.stats.open`, `nav.settings.open`, `ui.import.open`) and runs it itself. | The same (only the tab bar links here, but the route renders at every width). | 40 |
| `/decks`, `/decks/$deckId` | `pages/DecksPage.tsx` | Calls `useDeckSelection(deckId)`. With a deck: `DeckDetail` (phone) alone. Without: `Page`, `PageHeader` "Decks", `DeckList` (phone). | `Page` with a `PanelRow`: `DeckList` (main) and a side `PanelColumn` (min 340) holding `DeckDetail` for the selected deck, or `EmptyNote` (dashed) when there are no decks. | 45 |
| `/topics` (`?deck`) | `pages/TopicsPage.tsx` | Calls `useTopicCounts(deckId)`. No topics: `Page`, `PageHeader`, `NoTopics`. Otherwise `Page` (phone, tight gap and top), `PhoneTopicsHeader`, `PhoneTopicBrowser`. | No topics: as phone. Otherwise `Page`, `TopicsHeader`, `TopicsToolbar`, then a row with `TopicTree` (sticky 268 px column) and `TopicResults`. | 65 |
| `/topics/$topicId` | `pages/TopicPage.tsx` | Calls `useTopic`. Loading: nothing; missing: `NotFound`. `Page` (under the phone bar): `TopicBackBar`, `TopicHeader` (actions `TopicTreeButton` and `TopicMenu`), `TopicStats`, `Subtopics`, `TopicSummary`, `PhoneTopicMaterials`, `TopicBrowseLink`. | Calls `useTopicTreePanel`. A row: `TopicTreePanel`, then a column with `TopicBar` and a `Page`: `TopicHeader`, `TopicStats`, and a `PanelRow` with the main column (`TopicSummary`, `TopicMaterials`, `TopicNextCards`) and the rail (`WeakSpots`, `InDecks`, `ReviewBars`). | 80 |
| `/materials/$materialId` | `pages/MaterialPage.tsx` | Calls `useMaterialItem`. Missing: `NotFound`. A PDF: `DocumentViewer` (its phone pager and highlights drawer show). A note, image or link: `Page` (reading), `BackToTopic`, `PageHeader` (title `dir="auto"`), then `NoteMaterial`, `ImageMaterial` or `LinkMaterial`. | Calls `useTopicTreePanel`. A PDF: `DocumentViewer` with `TopicTreePanel` in its tree slot. Others as phone. | 55 |
| `/browse` (`?q`) | `pages/BrowsePage.tsx` | `BrowseProvider` (initial query) around a private arrangement that calls `useBrowseLayout`. A workspace `Page` with `SelectionBar`, `QueryField`, `FilterBar` (end: `SelectButton`), then `NoResults` or `CardList`, then `PhoneBulkBar`; `PhoneEditor` after it. | The workspace `Page` (hidden while the editor is maximized) with `QueryField` (key hint), `FilterBar` (end: `ColumnsMenu`), `NoResults` or `CardTable`, `FloatingBulkBar`; `DockedEditor` beside it when open. | 70 |
| `/stats` | `pages/StatsPage.tsx` | `StatsFilterProvider` around `Page` (tight gap): `StatsHeader`, `StatsKpis`, `HistoryPanel`, `ForecastPanel` (14 days), `WeakestTopics`. | Same head, then a 2-column (at lg) `PanelGrid` of `RetentionPanel`, `ForecastPanel` (30 days), `TimePanel`, `AnswersPanel`; then `DeckStatsTable`, `TopicStatsTable`. | 45 |
| `/ai`, `/ai/$chatId` | `pages/ChatPage.tsx` | Calls `useChatRoute(chatId)`. Waiting: nothing; AI off: `AiUnavailable`. No chat: a column with `ChatsHeader`, `PendingChangesLink`, `ChatList`. A chat: `Conversation` alone, keyed by the chat. | A row: `ChatsPanel`, then `Conversation` keyed by the chat. | 50 |
| `/review/$sessionId` | `pages/ReviewPage.tsx` | Calls `useReviewSession`. Loading: an empty `FullScreen`. A card: `Studying`. Done: `SessionComplete`. | The same; the pieces size themselves. | 25 |
| `/review/caught-up` (`?next`) | `pages/CaughtUpPage.tsx` | `CaughtUp` (with the phone Done button). | The same. | 12 |
| `/settings`, `/settings/$section` | `pages/SettingsPage.tsx` | No section: `SettingsIndex`. A section: `PhoneSettingsSection` around its body. | `aiLog`: `SettingsFrame` at full width with `AiLog`. Otherwise `SettingsFrame` with `SettingsMenu`, around the section's body; no section means General. | 70 |
| `/settings/noteTypes/$noteTypeId` | `pages/NoteTypePage.tsx` | `NoteTypeDraft` (keyed by the id) around a column: `NoteTypeHeader`, `PaneSwitch` (the page holds Edit / Preview), then either `TemplatesHeading`, `TemplatesPanel`, `FieldsSection`, `ColorsSection`, `AutoplaySection`, `DeleteSection`, or `DraftPreview`. | `NoteTypeDraft` around a full-width `Page`: `NoteTypeHeader`, `TemplatesHeading`, and a `PanelRow` with the main column (`TemplatesPanel`, `FieldsSection`, `ColorsSection`, `AutoplaySection`, `DeleteSection`) and a sticky 440 px aside with `DraftPreview`. | 70 |
| App: no account and no offline choice yet | `pages/SignInPage.tsx` | `AuthFrame` with `SignInPanel` in the card; `OfflineLink` under it, hidden while a sign-in runs or on the recovery form (state fed by the panel's `onState`). | The same. | 30 |
| App: `/connect`, before a library opens | `pages/ConnectPage.tsx` | `ConnectFlow`, which draws its frame and steps; they all come from the connect state. | The same. | 10 |
| App: first run | `pages/OnboardingPage.tsx` | `OnboardingFrame` (step 2 of 2) around `HowToStart`. App keeps deciding when to show it (`useNeedsOnboarding`). | The same; the frame's `sm:` classes handle width. | 20 |

The section bodies on SettingsPage are general, review and appearance (settings), shortcuts (settings), ai and aiLog (ai), noteTypes (`NoteTypeList`), sync (`SyncSettings`), connectedApps (account) and data (importExport's import and export groups, then library's danger zone).

Dialogs, the palette, search and the overlay panels are not pages. App and `app/Surfaces.tsx` place the dialogs; the shell places the palette.

### The router after (b)

- The routes render pages.
- Pages read params with `useParams` and `useSearch({ strict: false })`, so they never import the route table.
- The remount keys stay: review by session, topic by topic, material by material.
- A layout route for `/review/*` mounts `useKeyboard` for the screens outside the shell, as the shell does for its own.


## 7. `lib/`, `components/` and `app/` grouping (PR c)

> **As built.** The trees below were the plan; the code is the reference where they differ. The larger departures: `lib/device/` has no `listeners.ts`; `app/router/createAppRouter` is `.tsx`; `flags.ts` stays a module (the dot colours by flag, on the `--color-flag-*` tokens) in `features/review/`, its only user; files are named after their export, so `Row` is `SettingRow`, `Field` is `ParsedInput`, `Face` is `CardFace`, `Hovered` is `PointTooltip` and `useStatus` is `useCardStatus`; `usePhoneBar` sits in `phoneBar/phoneBarContext.ts`. `scripts/check-direction.ts` holds every file in `lib/`, `components/`, `features/` and `app/` to 200 lines.

### `lib/`

No `index.ts`; imports name the file (`@/lib/read/useQuery`).

```
lib/
  device/   DeviceContext.ts, uiActions.ts, errors.ts (useRun, reportFailure, messageOf, useRunAndClose, useBusy),
            undoNotice.ts, types.ts (WebDevice, ReadSource… moved from app/device.ts and lib/remote.ts), listeners.ts (optional)
  read/     useQueries.ts, useQuery.ts, usePages.ts, readsSettle.ts, useSettingValue.ts, useAsync.ts,
            useLastAnswer.ts, useMinute.ts, useServiceQuery.ts
  account/  useAccount.ts, library.ts, openLibrary.ts, deviceName.ts, leaving.ts, finishSignIn.ts,
            switchAccount.ts, resume.ts
  account/auth/  authClient.ts, sessions.ts, startSignIn.ts, passkeyAccount.ts, signOut.ts
  sync/     controller.ts, view.ts, runner.ts, triggers.ts, liveChannel.ts, failure.ts, status.ts, context.ts
  i18n/     LanguageProvider.tsx, useT.ts, useFormat.ts, useNoteTypeName.ts, useCommandTitle.ts, metaLine.ts
  keys/     keyNames.ts, useShortcuts.ts, useScreenKeys.ts, useKeyboard.ts, useKeyRecorder.ts
  screen/   usePhone.ts, pathOf.ts, views.ts, splash.ts, useSettled.ts
  settings/ preview.ts, useSettingOptions.ts
  content/  questionOf.ts, flatDecks.ts
  files/    typedBlob.ts, saveFile.ts, useMedia.ts
  ai/       useAskAi.ts, useAiEnabled.ts, useProposalToast.ts
```

### `components/`

New in PR (a) unless marked "moved".

```
components/
  page/        Page, PageHeader, BackLink, FullScreen, HeaderBar, LogoMark, LabeledDivider, NotFound (moved in a: Placeholder)
  panel/       Panel, PanelTitle, PanelHeader, PanelRow, PanelColumn, PanelGrid, Section, SectionHeading, Pending
  rows/        ListRow, ItemRow, LinkRow, ChevronForward, ChevronBack
  feedback/    EmptyState, EmptyNote, Notice, Banner, Shimmer, shimmer.css
  buttons/     IconButton, TextLink, AskAiButton, CalloutButton, PhoneTextButton, ShowMore (moved)
  controls/    Pill, IconTile, ColorDot, InfoHint, Segmented (moved from SettingRow.tsx), CommandKeys (moved)
  forms/       FormField, FieldLabel (moved), FormError, OptionText, RadioOption, FilterField, DropZone (moved),
               ParsedInput + parse.ts (moved: StudyField)
  forms/select/  NullableSelect, SearchSelect, useScrollToChosen
  markdownField/ MarkdownField, ModeSwitch, KeyBar, editorTheme.ts, editCommands.ts, useAddMedia.ts,
                 useFieldMode.ts, useFieldPreview.ts                  (moved in PR b from features/editor)
  code/        codeTheme.ts, useCodeMirror.ts                         (PR b)
  dialogs/     Confirm (moved), TypedConfirm + WithWord (moved), FormDialog, DialogActions, NameDialog,
               RequiredDialog, ChoiceOption
  dialogs/modal/       ModalFrame (moved), ModalForm, ModalFooter, SheetBar, useModalReady.ts
  dialogs/longChange/  useLongChanges.ts, LongChangesProvider, RecalculateDialog (moved: LongChange)
  launcher/    LauncherDialog, LauncherBar, LauncherInput, LauncherOption, LauncherHeading, KeyHints, KeyHint,
               launcherKeys.ts, useScrollActive.ts
  cards/       MarkdownView, useCardStatus.ts (moved: cardStatus, gains isStruggling)
  cards/face/  CardFace, card.css, scopedCss.ts, renderFaces.ts, useCardFaces.ts, platform.ts,
               useImageKinds.ts, useSoundButtons.ts                   (moved: CardFace, images, sound)
  charts/      ChartFrame, BarSeries, LineSeries (moved: Series), PointTooltip (moved: ChartTooltip), TooltipBox,
               WeekStrip (moved)
  figures/     Metric, MetricStrip, BigNumber, Meter, StackedMeter, LegendItem, gradeColors.ts (b)
  table/       DataTable, TableHead, SortHeader, useSorting.ts, NumberCell, ColumnHead
  topics/      TopicDot, MasteryBar, masteryTone.ts (moved: Topic), TopicChip, TopicRow, MaterialIcon
  decks/       DeckTile, DeckSelect, useDeckOptions.ts (moved)
  settings/    SettingRow (moved), SettingsGroup, Choice, SettingSwitch, SettingChoice, SettingSegmented,
               SettingNumber, useSetting.ts
  nav/         NavItem (moved), NavGroup, CountBadge
  phoneBar/    PhoneBar, PhoneBarProvider, phoneBarContext.ts (moved: PhoneBar)
  sidePanel/   SidePanel, SidePanelToggle, usePeek.ts (moved: SidePanel), useResize.ts (moved: resize),
               ResizeHandle, OverlayPanel
```

Moved out of `components/` because each has one user: `ActivityCue` and `UndoToasts` → `app/notices/`; `Avatar` → account; `Sparkline` → stats; `Swatch` → decks/cells; `UnusedNotice` → noteTypes; `OpenLibraryFile` → onboarding; `CardPreload` → review. `flags.ts` becomes the `--color-flag-*` tokens.

### `app/`

```
app/
  App.tsx                 45  starts the device, then places a startup screen, a page or Running
  Surfaces.tsx            40  the dialogs opened by ui actions
  startup/   boot.ts, tabLock.ts, useStartedDevice.ts, Elsewhere.tsx, Failure.tsx, Rebuilding.tsx, SplashUntilDrawn.tsx
  running/   Running.tsx, useAccountSync.ts, useFirstScreen.ts
  notices/   Notices.tsx, UndoToasts.tsx, ActivityCue.tsx, useSlowActivity.ts
  router/    routes.tsx, searchParams.ts, createAppRouter.ts
  shell/     (PR b, §5)
  device/    startDevice.ts, workerCalls.ts, workerEvents.ts, pageServices.ts, deviceBus.ts, sharedQueries.ts, deviceProxies.ts
  worker/    host.ts, pageCalls.ts, changeForwarder.ts, openWorkerDevice.ts, afterRuns.ts, deviceApi.ts, runCalls.ts
  worker/services/  deviceAi.ts, anki.ts, exports.ts, libraryFile.ts
  worker/files/     fileStore.ts, fileStoreUpkeep.ts, referenced.ts, deviceFiles.ts, transfer.ts
  worker/registry/  openRegistry.ts, registryDb.ts, libraryDatabases.ts, deleteLibrary.ts
  worker/protocol/  messages.ts, errors.ts
```

`main.tsx` stays. Only its CSS paths change (`card.css`, `shimmer.css`, `pdfPage.css`), in the same order, because the order sets the cascade. `theme/` is unchanged.


## 8. Move map (appendix)

All 201 files of `apps/web/src`, in `files.txt` order.

- Targets that start with a domain name are under `features/`. The others start with `pages/`, `components/`, `lib/`, `app/` or `packages/`.
- Extensions are left out: components are `.tsx`, hooks and plain modules `.ts` unless they return JSX (§2).
- "PR" is the PR that moves the content. Screen files also get their classes swapped in (a) before they move in (b).

| Today | Lines | PR | Goes to |
|---|---|---|---|
| `app/App.tsx` | 202 | b, c | `app/App`; `app/startup/{useStartedDevice, Elsewhere, Failure}`; `app/running/{Running, useAccountSync, useFirstScreen}`; `app/notices/Notices`. In (b) it renders `pages/{SignInPage, ConnectPage, OnboardingPage}` |
| `app/boot.ts` | 93 | c | `app/startup/{boot, tabLock}` |
| `app/device.ts` | 327 | c | `app/device/{startDevice, workerCalls, workerEvents, pageServices, deviceBus, sharedQueries, deviceProxies}`; types → `lib/device/types` |
| `app/host.ts` | 389 | c | `app/worker/{host, pageCalls, changeForwarder, openWorkerDevice, afterRuns, deviceApi, runCalls}`; `app/worker/registry/deleteLibrary` |
| `app/persist.ts` | 14 | b | `app/shell/Shell` |
| `app/Rebuilding.tsx` | 57 | c | `app/startup/{Rebuilding, SplashUntilDrawn}` |
| `app/router.tsx` | 205 | b, c | (b) routes render pages, Shell → `app/shell/Shell`, `/review/*` layout route with `useKeyboard`; (c) `app/router/{routes, searchParams, createAppRouter}` |
| `app/startScreen.ts` | 41 | b | `app/shell/Shell` |
| `app/surfaces.tsx` | 54 | b, c | `app/Surfaces`; its card editor dialog → `cards/editor/CardEditorDialog` |
| `components/ActivityCue.tsx` | 71 | c | `app/notices/{ActivityCue, useSlowActivity}` |
| `components/Avatar.tsx` | 20 | c | `account/Avatar` |
| `components/card.css` | 196 | c | `components/cards/face/card.css` |
| `components/CardFace.tsx` | 244 | c | `components/cards/face/{CardFace, scopedCss, renderFaces, useCardFaces, platform}`; `CardPreload` → `review/card/CardPreload` |
| `components/cardStatus.ts` | 14 | b, c | `components/cards/useCardStatus` (+ `isStruggling`, b) |
| `components/ChartTooltip.tsx` | 21 | c | `components/charts/PointTooltip` (box → `TooltipBox`, a) |
| `components/CommandKeys.tsx` | 8 | a, c | `components/controls/CommandKeys` (gains the `onBrand` tone, a) |
| `components/Confirm.tsx` | 70 | c | `components/dialogs/Confirm` |
| `components/DeckSelect.tsx` | 69 | a, c | `components/decks/{DeckSelect, useDeckOptions}`; `NONE` → `components/forms/select/NullableSelect` (a) |
| `components/DeckTile.tsx` | 35 | c | `components/decks/DeckTile` |
| `components/DropZone.tsx` | 62 | c | `components/forms/DropZone` |
| `components/FieldLabel.tsx` | 12 | c | `components/forms/FieldLabel` |
| `components/flags.ts` | 11 | a | `--color-flag-*` in `packages/ui-web/src/styles/globals.css`; file deleted |
| `components/images.ts` | 57 | c | `components/cards/face/useImageKinds` |
| `components/LongChange.tsx` | 202 | c | `components/dialogs/longChange/{useLongChanges, LongChangesProvider, RecalculateDialog}` |
| `components/ModalFrame.tsx` | 108 | c | `components/dialogs/modal/ModalFrame` (uses `SheetBar` and `HeaderBar`, a) |
| `components/OpenLibraryFile.tsx` | 83 | c | `onboarding/{useOpenLibraryFile, OpeningLibrary}` |
| `components/PhoneBar.tsx` | 31 | c | `components/phoneBar/{phoneBarContext, PhoneBarProvider, PhoneBar}` |
| `components/Placeholder.tsx` | 14 | a | `components/page/NotFound` (drops the unused `step` prop; its title becomes `text-page-title`) |
| `components/resize.ts` | 87 | c | `components/sidePanel/useResize` |
| `components/Series.tsx` | 146 | a, c | `components/charts/{BarSeries, LineSeries}`; container and `axisTick` → `components/charts/ChartFrame` (a) |
| `components/SettingRow.tsx` | 79 | c | `components/settings/SettingRow`; `Segmented` → `components/controls/Segmented` |
| `components/ShowMore.tsx` | 29 | c | `components/buttons/ShowMore` |
| `components/SidePanel.tsx` | 202 | c | `components/sidePanel/{SidePanel, SidePanelToggle, usePeek}`; panel state type `SidePanelState` stays there |
| `components/sound.ts` | 51 | c | `components/cards/face/useSoundButtons` |
| `components/Sparkline.tsx` | 49 | c | `stats/today/Sparkline` |
| `components/StudyField.tsx` | 71 | c | `components/forms/{ParsedInput, parse}` |
| `components/Swatch.tsx` | 13 | c | `decks/cells/Swatch` |
| `components/Topic.tsx` | 44 | c | `components/topics/{TopicDot, masteryTone, MasteryBar}` (bar on `Meter`, a) |
| `components/TypedConfirm.tsx` | 89 | c | `components/dialogs/{TypedConfirm, WithWord}` |
| `components/UndoToasts.tsx` | 46 | c | `app/notices/UndoToasts` |
| `components/UnusedNotice.tsx` | 76 | c | `noteTypes/list/UnusedNotice` |
| `components/WeekStrip.tsx` | 32 | c | `components/charts/WeekStrip` |
| `features/account/AccountSurfaces.tsx` | 35 | b | `account/AccountSurfaces` |
| `features/account/Connect.tsx` | 315 | b | `account/connect/{connecting, useConnect, ConnectFlow, AllowStep, ConnectSignIn}`; frame → `account/AuthFrame`; page → `pages/ConnectPage`; `message` → `lib/device/errors` `messageOf` |
| `features/account/flow.ts` | 217 | b | `lib/account/{deviceName, leaving, finishSignIn, switchAccount, resume}` |
| `features/account/fresh.tsx` | 138 | b | `account/useFreshSignIn`; provider loading → `account/signIn/SignInButtons` |
| `features/account/index.ts` | 17 | b | `account/index` (flow functions leave for `lib/account`) |
| `features/account/nameStep.tsx` | 97 | b | `account/profile/{NameStepDialog, saveProfile}` |
| `features/account/ProfileDialog.tsx` | 132 | b | `account/profile/ProfileDialog` |
| `features/account/providerIcons.tsx` | 43 | b | `account/signIn/providers` (with the provider names from `SignIn.tsx`) |
| `features/account/recoveryKey.tsx` | 109 | b | `account/{recoveryKey, RecoveryKeyDialog}` |
| `features/account/SignIn.tsx` | 276 | b | `account/signIn/{useSignIn, SignInPanel, SignInButtons, RecoverForm, OfflineLink}`; frame → `account/AuthFrame`; page → `pages/SignInPage` |
| `features/account/SignInDialog.tsx` | 54 | b | `account/signIn/SignInDialog` |
| `features/ai/ai.css` | 35 | a | `components/feedback/shimmer.css` |
| `features/ai/AskAi.tsx` | 430 | b | `pages/ChatPage`; `ai/chats/{useChatRoute, ChatsPanel, ChatsHeader}`; `ai/chat/{Conversation, useConversation, AiUnavailable}`; `ai/chat/Welcome`; `ai/AiMark`; `ai/proposals/pending/PendingChangesLink`; `ai/context/ContextPicker` |
| `features/ai/Charts.tsx` | 93 | b | `ai/timeline/UserCharts` |
| `features/ai/ChatList.tsx` | 207 | b | `ai/chats/{ChatList, ChatRow}` |
| `features/ai/Composer.tsx` | 240 | b | `ai/composer/{Composer, ComposerTools, SendButton}` |
| `features/ai/ComposerSheet.tsx` | 141 | b | `ai/composer/ComposerSheet`; `ai/composer/{DrawerHeader, DrawerRow}` |
| `features/ai/ContextChip.tsx` | 46 | b | `ai/context/ContextChip` |
| `features/ai/ContextPicker.tsx` | 157 | b | `ai/context/{ContextPicker, contextOptions}` |
| `features/ai/DeckProposal.tsx` | 413 | a, b | `ai/proposals/deck/{DeckProposal, DeckPanel, DeckFields, ProposedDeckTopics, deckItems}`; `ai/proposals/deck/DeckCards`; `TopicItems` → `ai/proposals/items/ItemList`; titled blocks → `components/panel/Section` `heading="small"` (a) |
| `features/ai/draft.ts` | 12 | b | `ai/chat/useChatDraft` |
| `features/ai/Explain.tsx` | 233 | a, b | `ai/explain/{Explanation, FollowUps, ExplainPanel}`; panel frame → `components/sidePanel/OverlayPanel` (a); send button → `ai/composer/SendButton` |
| `features/ai/index.ts` | 4 | b | `ai/index` |
| `features/ai/live.ts` | 131 | b | `ai/chat/{liveAnswer, useLiveAnswer}` |
| `features/ai/Messages.tsx` | 581 | a, b | `ai/timeline/{Timeline, AnswerRun}`; `ai/timeline/{pieces, Activity, Pieces}`; `ai/timeline/UserBubble`; answer text → `components/cards/MarkdownView` (a) |
| `features/ai/ModelEffort.tsx` | 251 | b | `ai/composer/model/{ModelEffort, modelEffort, ModelSheet, ModelMenu}` |
| `features/ai/PendingChanges.tsx` | 175 | b | `ai/proposals/pending/{PendingChanges, usePendingCount, PendingSection}` |
| `features/ai/ProposalCard.tsx` | 99 | b | `ai/proposals/ProposalCard`; its context → `ai/proposals/deck/DeckPanel` |
| `features/ai/ProposalReview.tsx` | 764 | a, b | `ai/proposals/{ProposalReview, ProposalFooter, ProposalPill, useProposal, types}`; `ai/proposals/useDescribe`; `ai/proposals/items/{AffectedCards, NoteTags}`; `ai/proposals/items/{ItemList, ItemView, ItemHeader, NoteEdit}`; `ai/proposals/{CommandLog, CommandLogToggle}`; `Markdown` → `components/cards/MarkdownView` (a) |
| `features/browse/Browse.tsx` | 284 | b | `pages/BrowsePage`; `cards/browse/state/{BrowseProvider, useBrowse, useBrowseSelection, useBrowseKeys}`; `cards/browse/{SelectionBar, SelectButton, PhoneEditor}`; `cards/browse/filters/{QueryField, FilterBar}`; its dialog → `cards/editor/CardEditorDialog` |
| `features/browse/BulkBar.tsx` | 397 | b | `cards/bulk/{useBulkBar, useBulkActions, MoreActionsMenu, PhoneBulkBar, FloatingBulkBar}`; `cards/bulk/dialogs/{BulkDialogs, RetagDialog, MoveDialog, RepositionDialog}` |
| `features/browse/CardList.tsx` | 101 | b | `cards/browse/CardList` |
| `features/browse/cards.ts` | 50 | b | `cards/browse/state/{BrowseProvider, useBrowseSelection}` |
| `features/browse/CardTable.tsx` | 291 | b | `cards/browse/table/{CardTable, columns, ColumnsMenu, CardCell, CardTableHeader, CardTableRow}`; `cards/browse/useVirtualRows` |
| `features/browse/DockedEditor.tsx` | 110 | b | `cards/browse/DockedEditor` |
| `features/browse/Filters.tsx` | 182 | b | `cards/browse/filters/{filters, FilterBar, AddFilter, NoResults}` |
| `features/browse/index.ts` | 1 | b | `cards/index` |
| `features/create/index.ts` | 4 | b | deleted; `app/Surfaces` imports from cards, decks and topics |
| `features/create/NewCard.tsx` | 236 | b | `cards/newCard/{NewCardDialog, NewCardForm, useNewCardForm}`; `cards/editor/NoteTypeSelect` |
| `features/create/NewDeck.tsx` | 253 | b | `decks/newDeck/{NewDeckDialog, NewDeckForm, DeckColorPicker, StartChoice}` |
| `features/create/NewTopic.tsx` | 249 | b | `topics/newTopic/{NewTopicDialog, NewTopicForm, TopicParentSelect, PendingMaterials}` |
| `features/decks/DeckDetail.tsx` | 721 | a, b | `decks/detail/{DeckDetail, DeckHeader, DeckTopics, DeckNoteTypes, DetailRow}`; `decks/menu/{DeckMenu, MoveDeckDialog, DeleteDeckDialog}`; `decks/settings/DeckStudySettings`; `decks/settings/PresetPicker`; `decks/{deckTree, useDeckToday}`; `Section` → `components/panel/Section` (a); rename dialog → `components/dialogs/NameDialog` (a) |
| `features/decks/Decks.tsx` | 331 | b | `pages/DecksPage`; `decks/list/{DeckList, DeckTable, DeckRow, deckRows, useDeckSelection}`; `decks/cells/{DeckCount, StudyDeckButton}` |
| `features/decks/index.ts` | 2 | b | `decks/index` |
| `features/decks/PresetDialog.tsx` | 141 | b | `decks/settings/PresetDialog` |
| `features/decks/StudySettings.tsx` | 212 | b | `decks/settings/{studySettings, StudySettingRow, StudySettings, AdvancedStudySettings}` |
| `features/editor/CardEditor.tsx` | 429 | b | `cards/editor/{CardEditor, useCardDraft, CardEditorHeader, CardFields, CardEditorFooter}`; `cards/editor/NoteTypeSelect`; `cards/card/{CardInfo, CardHistory}` |
| `features/editor/DueDateDialog.tsx` | 73 | b | `cards/card/DueDateDialog` |
| `features/editor/index.ts` | 5 | b | `cards/index` |
| `features/editor/MarkdownField.tsx` | 361 | b | `components/markdownField/{MarkdownField, ModeSwitch, KeyBar, editorTheme, editCommands, useAddMedia, useFieldMode, useFieldPreview}`; editor setup → `components/code/{codeTheme, useCodeMirror}` |
| `features/editor/NoteTypeDialog.tsx` | 201 | b | `cards/card/{NoteTypeDialog, MapRows}` |
| `features/editor/TopicsInput.tsx` | 143 | b | `cards/editor/TopicsInput` |
| `features/export/ExportDialog.tsx` | 47 | b | `importExport/export/ExportDialog` |
| `features/export/ExportForm.tsx` | 160 | b | `importExport/export/{ExportForm, ExportScopeSelect}` |
| `features/export/index.ts` | 2 | b | `importExport/index` |
| `features/home/CustomSession.tsx` | 230 | b | `review/custom/{CustomSessionDialog, customSession, ScopePicker, SessionPresetPicker}`; `flatten` → `lib/content/flatDecks` |
| `features/home/EmptyHome.tsx` | 144 | b | `onboarding/empty/{useStartWays, StartWayList, StartWayGrid, HowItWorks}` |
| `features/home/Home.tsx` | 651 | a, b | `pages/HomePage`; `onboarding/empty/useLibraryEmpty`; `review/today/{StartReviewShortcut, Greeting, DueToday}`; `review/today/ResumeSession`; `stats/forecast/WeekForecast`; `stats/today/{Streak, RecentRetention}`; `decks/today/{TodayDeckTable, TodayDeckRow, PhoneTodayDecks, useTodayDecks}`; `decks/cells/{DeckCount, MatureShare, StudyDeckButton}`; `topics/recent/{RecentTopics, RecentTopicCards, useRecentTopics}`; `Card` → `components/panel/Panel` (a) |
| `features/home/index.ts` | 1 | b | deleted; the router imports `pages/HomePage` |
| `features/import/ImportDialog.tsx` | 532 | b | `importExport/import/{ImportDialog, useImport, ImportSteps, handedFile}`; `importExport/import/steps/{InspectStep, ChooseDecks, DoneStep}`; `importExport/import/useAbortImport` |
| `features/import/index.ts` | 2 | b | `importExport/index` |
| `features/import/ResumeImport.tsx` | 61 | b | `importExport/import/ResumeImport` |
| `features/material/doc.css` | 93 | b | `material/document/page/pdfPage.css` |
| `features/material/DocumentSearch.tsx` | 141 | b | `material/document/{useDocumentSearch, DocumentSearchBar}` |
| `features/material/DocumentToolbar.tsx` | 186 | a, b | `material/document/DocumentToolbar`; `IconButton` → `components/buttons/IconButton` (a) |
| `features/material/DocumentViewer.tsx` | 332 | b | `material/document/{DocumentViewer, types, useSelection, usePageView, DocumentSurface, PhonePager}`; `material/document/page/pageMarks`; `material/highlights/{useHighlightActions, Highlights}` |
| `features/material/Highlights.tsx` | 241 | b | `material/highlights/{useHighlights, DraftCards, SelectionMenu, Highlights, HighlightItem}`; toast → `lib/ai/useProposalToast` |
| `features/material/index.ts` | 2 | b | `material/index` |
| `features/material/MaterialScreen.tsx` | 148 | b | `pages/MaterialPage`; `material/useMaterialItem`; `material/reader/{BackToTopic, NoteMaterial, ImageMaterial, LinkMaterial}` |
| `features/material/pdf.ts` | 45 | b | `material/document/page/pdf` |
| `features/material/PdfPage.tsx` | 192 | b | `material/document/page/{PdfPage, selectionRange}`; types → `material/document/types` |
| `features/onboarding/Frame.tsx` | 44 | b | `onboarding/start/OnboardingFrame` (logo → `LogoMark`, a) |
| `features/onboarding/HowToStart.tsx` | 206 | b | `onboarding/start/{HowToStart, useNeedsOnboarding}`; `pages/OnboardingPage` |
| `features/onboarding/index.ts` | 1 | b | `onboarding/index` |
| `features/palette/index.ts` | 1 | b | `palette/index` |
| `features/palette/items.ts` | 96 | b | `palette/commands/{groups, rankRows}`; `palette/values/values`; `palette/values/usePickTargets` |
| `features/palette/Palette.tsx` | 354 | a, b | `palette/{Palette, PaletteBar, PaletteBody, PaletteRow}`; `palette/values/OptionChoices`; `palette/commands/CommandRows`; frame, bar, rows, headings, hints → `components/launcher/*` (a) |
| `features/palette/usePalette.ts` | 471 | b | `palette/state/{usePalette, usePaletteActions, usePaletteKeys, useShortcutRecording}`; `palette/commands/{usePaletteRows, rankRows}`; `palette/values/usePickTargets`; `palette/values/{values, useSettingPreview, OptionChoices}`; `lib/i18n/useCommandTitle`; `lib/keys/useKeyRecorder`; keys → `components/launcher/{launcherKeys, useScrollActive}` |
| `features/review/autoplay.ts` | 70 | b | `review/card/useAutoplay` |
| `features/review/CaughtUp.tsx` | 70 | b | `review/done/{CaughtUp, DoneScreen}`; `pages/CaughtUpPage` |
| `features/review/index.ts` | 3 | b | `review/index` |
| `features/review/MaterialPanel.tsx` | 134 | a, b | `material/CardMaterialPanel`; kind icons → `components/topics/MaterialIcon` (a); frame → `components/sidePanel/OverlayPanel` (a) |
| `features/review/Review.tsx` | 743 | b | `pages/ReviewPage`; `review/session/{useReviewSession, Studying, ReviewPanels, useReviewPanel, useStudyActions, reviewUndo}`; `review/session/{SessionBar, Progress}`; `review/card/{ReviewCard, CardSides}`; `review/card/AnswerBar`; `review/actions/{FlagMenu, FlagItems, MoreMenu}`; `components/figures/gradeColors`; `useKeyboard` → the router's review layout |
| `features/review/SessionComplete.tsx` | 325 | a, b | `review/done/{SessionComplete, SessionSummary, SlippedTopics}`; `review/done/DoneScreen`; `Stat` → `components/figures/Metric` (a) |
| `features/review/start.ts` | 34 | b | `review/useStartReview` |
| `features/search/index.ts` | 1 | b | `search/index` |
| `features/search/Search.tsx` | 521 | a, b | `search/{SearchDialog, useSearch, SearchBar, SearchFilters, SearchResults}`; `search/rows/{row, useSearchRows, recentRows, libraryRows, cardRows, actionRows}`; `search/SearchResults`; `components/launcher/*` (a); `lib/screen/useSettled` |
| `features/settings/Ai.tsx` | 661 | b | `ai/settings/{AiSettings, McpInstead, useAiService, ModelsGroup, ProviderRow}`; `ai/settings/log/{AiLog, logFormat, LogTotals, LogTable, LogGroupRow, LogRequestRow}` |
| `features/settings/ConnectedApps.tsx` | 228 | b | `account/connectedApps/{ConnectedAppsSettings, McpAddressGroup, ConnectedAppsGroup, TimeZoneRow}`; its loader → `lib/read/useServiceQuery` |
| `features/settings/formatCode.ts` | 21 | b | `noteTypes/templates/code/formatCode` |
| `features/settings/ImportExport.tsx` | 437 | a, b | `importExport/settings/{ImportExportSettings, ImportGroup, ImportRow}`; `library/{LibraryDangerZone, ReplaceLibraryRow, VersionsRow, CleanUpRow, RemoveLibraryRow}`; `dangerButton` → ui-web Button `dangerOutline` (a) |
| `features/settings/index.ts` | 1 | b | `settings/index` |
| `features/settings/NoteTypeEditor.tsx` | 843 | a, b | `pages/NoteTypePage`; `noteTypes/{draft, NoteTypeDraft}`; `noteTypes/editor/{NoteTypeHeader, PaneSwitch, ColorsSection, AutoplaySection, DeleteSection, DraftPreview}`; `noteTypes/templates/{TemplatesHeading, TemplatesPanel, TemplateTabs, TemplateDialog, TemplateToolbar, SaveBar}`; `noteTypes/fields/{FieldsSection, FieldRow, FieldDialog, fieldUses}`; `NameDialog` → `components/dialogs/NameDialog` (a) |
| `features/settings/NoteTypePreview.tsx` | 342 | b | `noteTypes/preview/{NoteTypePreview, PreviewCard, PreviewNav, CardPicker, sample}` |
| `features/settings/NoteTypes.tsx` | 260 | b | `noteTypes/list/{NoteTypeList, NoteTypeRow, UnusedNotice}`; `noteTypes/NewNoteTypeDialog` |
| `features/settings/Preferences.tsx` | 418 | b | `settings/preferences/{GeneralSettings, ReviewSettings, AppearanceSettings}`; `settings/preferences/ThemePicker`; `Choice` → `components/settings/Choice` |
| `features/settings/rows.tsx` | 114 | a, b | `Group` → `components/settings/SettingsGroup` (a); `GroupHeading` → `components/panel/SectionHeading` (a); `GroupBox` → `Panel` (a); `useSetting` → `components/settings/useSetting` (b); `SettingsPage` → `settings/frame/SettingsFrame` (b) |
| `features/settings/Settings.tsx` | 207 | a, b | `pages/SettingsPage`; `settings/frame/{sections, SettingsMenu, PhoneSettingsSection, SettingsIndex}`; `IndexRow` → `components/rows/LinkRow` (a) |
| `features/settings/Shortcuts.tsx` | 184 | b | `settings/{ShortcutSettings, ShortcutRow}`; `lib/keys/useKeyRecorder`; `lib/i18n/useCommandTitle` |
| `features/settings/Spend.tsx` | 101 | b | `ai/settings/log/Spend` |
| `features/settings/SyncAccount.tsx` | 503 | b | `sync/settings/{SyncSettings, SyncGroup, SyncStatusRow, DevicesGroup, TroubleshootingGroup}`; `account/settings/{AccountGroup, SignedOutGroup, DeleteAccountGroup, DeleteAccountDialog}`; `library/LibraryNameRow`; `lib/account/useAccount` |
| `features/settings/TemplateCode.tsx` | 192 | b | `noteTypes/templates/code/{TemplateCode, codeExtensions}`; `components/code/{codeTheme, useCodeMirror}` |
| `features/settings/ThemeSelect.tsx` | 120 | a, b | `settings/preferences/ThemePicker`; the searchable popover → `components/forms/select/{SearchSelect, useScrollToChosen}` (a) |
| `features/shell/AccountStatus.tsx` | 224 | b | `account/status/{AccountStatus, StatusTrigger, AccountMenu}` |
| `features/shell/index.ts` | 3 | b | deleted; the router imports `app/shell/Shell` |
| `features/shell/More.tsx` | 61 | a, b | `pages/MorePage`; `cards/browse/BrowseNavRow`; `ai/proposals/pending/PendingChangesRow`; `row` → `components/rows/LinkRow` (a) |
| `features/shell/NavItem.tsx` | 69 | a | `components/nav/NavItem` |
| `features/shell/PhoneShell.tsx` | 150 | b | `app/shell/{PhoneTopBar, TabBar}`; `app/shell/screens`; `review/today/useDueToday` |
| `features/shell/Sidebar.tsx` | 241 | a, b | `app/shell/sidebar/{Sidebar, SidebarHeader, ScreenLink}`; `app/shell/screens`; `review/today/ReviewNavItem`; `topics/PinnedTopicsNav`; `ai/proposals/pending/PendingNavItem`; `components/nav/{NavGroup, CountBadge}` (a) |
| `features/stats/charts.tsx` | 172 | a, b | `stats/panels/Heatmap`; `stats/panels/AnswersPanel`; tooltip box → `components/charts/TooltipBox` (a) |
| `features/stats/index.ts` | 1 | b | `stats/index` |
| `features/stats/sorting.tsx` | 54 | a | `components/table/{SortHeader, useSorting}` |
| `features/stats/Stats.tsx` | 762 | a, b | `pages/StatsPage`; `stats/filter/{StatsFilterProvider, useStatsFilter, StatsHeader, ScopeSelects}`; `stats/panels/StatsKpis`; `stats/panels/HistoryPanel`; `stats/panels/{RetentionPanel, TimePanel, AnswersPanel}`; `stats/forecast/{ForecastPanel, useForecast}`; `stats/tables/{DeckStatsTable, TopicStatsTable, WeakestTopics, columns}`; `Card` → `Panel` + `PanelTitle` (a); table frame → `components/table/DataTable` (a) |
| `features/sync/Accounts.tsx` | 135 | b | `sync/dialogs/AttachDialog`; `account/status/AnotherAccountDialog` |
| `features/sync/controller.ts` | 414 | b | `lib/sync/{controller, view, runner, triggers, liveChannel, failure}` |
| `features/sync/Drastic.tsx` | 41 | b | `sync/dialogs/useDrastic` |
| `features/sync/index.ts` | 5 | b | `sync/index` |
| `features/sync/status.ts` | 69 | b | `lib/sync/status` (+ `progressLine`) |
| `features/sync/SyncScreens.tsx` | 196 | b | `sync/SyncScreens`; `sync/dialogs/{SyncingDialog, ReplacedDialog}` |
| `features/topics/index.ts` | 5 | b | `topics/index` (material exports leave for `material/index`) |
| `features/topics/Material.tsx` | 344 | a, b | `material/list/{useMaterial, MaterialMenu, DocumentCards, LinkRows, ImageFigure}`; `material/add/{useAddMaterial, materialFiles, AddLinkForm}`; `useDraftMaterial` → `lib/ai/useAskAi` (`draftMaterial`); `Section` → `components/panel/Section` (a) |
| `features/topics/PhoneTopic.tsx` | 166 | b | `pages/TopicPage` (phone arrangement); `topics/header/TopicBackBar`; `topics/tree/TopicTreeButton`; `topics/phone/Subtopics`; `material/list/PhoneTopicMaterials`; `topics/main/TopicBrowseLink` |
| `features/topics/TopicMenu.tsx` | 334 | b | `topics/menu/{TopicMenu, TopicContextMenu, TopicMenuItems, TopicDialogs, RenameTopicDialog, MergeTopicDialog, DeleteTopicDialog}`; `topics/useTopicEdits` |
| `features/topics/TopicPage.tsx` | 852 | a, b | `pages/TopicPage`; `topics/{useTopic, useTopicEdits}`; `topics/tree/{TopicTreePanel, useTopicTreePanel}`; `topics/header/{TopicBar, TopicMeta, TopicHeader, EditTopicDialog}`; `topics/main/{TopicStats, MasteryStates}`; `topics/main/TopicSummary`; `material/list/TopicMaterials`; `material/add/UploadButton`; `topics/main/TopicNextCards`; `topics/rail/{WeakSpots, InDecks, ReviewBars}`; `RailCard` → `Panel` + `PanelTitle` (a); `InfoHint` → `components/controls/InfoHint` (a) |
| `features/topics/Topics.tsx` | 681 | a, b | `pages/TopicsPage`; `topics/list/{useTopicList, TopicsHeader, TopicsToolbar, NoTopics}`; `topics/results/{TopicResults, topicMeta, TopicCard, TopicTable}`; `topics/phone/{PhoneTopicsHeader, PhoneTopicBrowser, TopicLevel}`; `topics/recent/{RecentTopicCards, useRecentTopics}`; `topics/tree/treeNodes`; `plainLine` → `packages/markdown` `firstPlainLine`; phone list → `components/topics/TopicRow` (a) |
| `features/topics/TopicTree.tsx` | 191 | b | `topics/tree/{TopicTree, TopicTreeRow, useTopicTree, treeNodes}` |
| `lib/actions.ts` | 26 | c | `lib/device/uiActions` |
| `lib/ai.ts` | 43 | c | `app/worker/services/deviceAi` |
| `lib/anki.ts` | 78 | c | `app/worker/services/{anki, exports}` |
| `lib/askAi.ts` | 54 | c | `lib/ai/useAskAi` (gains `draftMaterial`, b) |
| `lib/auth.ts` | 371 | c | `lib/account/auth/{authClient, sessions, startSignIn, passkeyAccount, signOut}`; connect calls → `account/connect/useConnect` |
| `lib/cards.ts` | 13 | c | `lib/content/questionOf` |
| `lib/decks.ts` | 4 | c | `lib/content/flatDecks` (drops the `DeckNode` re-export) |
| `lib/deviceContext.ts` | 10 | c | `lib/device/DeviceContext` |
| `lib/errors.ts` | 23 | c | `lib/device/errors` (gains `messageOf`, `useRunAndClose`, `useBusy` in b) |
| `lib/files.ts` | 471 | c | `app/worker/files/{fileStore, fileStoreUpkeep, referenced, deviceFiles, transfer}`; `lib/files/{typedBlob, saveFile}`; `squarePicture` → `account/profile/squarePicture` |
| `lib/format.ts` | 111 | c | `lib/i18n/useFormat` |
| `lib/language.tsx` | 58 | c | `lib/i18n/{LanguageProvider, useT}` |
| `lib/libraries.ts` | 214 | c | `lib/account/library`; `app/worker/registry/{openRegistry, registryDb, libraryDatabases}` |
| `lib/libraryFile.ts` | 150 | c | `app/worker/services/libraryFile` |
| `lib/media.ts` | 70 | c | `lib/files/useMedia`; `useFileUrl` → `material/useFileUrl` |
| `lib/noteTypes.ts` | 15 | c | `lib/i18n/useNoteTypeName` |
| `lib/openLibrary.ts` | 23 | c | `lib/account/openLibrary` |
| `lib/phone.ts` | 17 | c | `lib/screen/usePhone` |
| `lib/preview.ts` | 23 | c | `lib/settings/preview` |
| `lib/read.ts` | 316 | c | `lib/read/{useQueries, readsSettle, useQuery, usePages, useSettingValue, useAsync, useLastAnswer, useMinute}` |
| `lib/remote.ts` | 148 | c | `app/worker/protocol/{messages, errors}`; `ReadSource` → `lib/device/types` |
| `lib/routes.ts` | 30 | c | `lib/screen/pathOf` |
| `lib/settingOptions.ts` | 62 | c | `lib/settings/useSettingOptions` |
| `lib/shortcuts.ts` | 186 | c | `lib/keys/{keyNames, useShortcuts, useScreenKeys, useKeyboard}` |
| `lib/splash.ts` | 62 | c | `lib/screen/splash` |
| `lib/syncContext.ts` | 10 | b | `lib/sync/context` (with the controller) |
| `lib/undoNotice.ts` | 18 | c | `lib/device/undoNotice` |
| `lib/views.ts` | 134 | c | `lib/screen/views` |
| `theme/appearance.css` | 27 | – | unchanged |
| `theme/appearance.ts` | 23 | – | unchanged |
| `theme/fonts.ts` | 21 | – | unchanged |
| `theme/series.css` | 14 | – | unchanged |
| `theme/theme.ts` | 74 | – | stays (the colour themes only) |


## 9. PR plan

The three PRs stack: (b) branches from (a), (c) from (b). Each runs what CI runs before it goes up: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:server`, `pnpm build`.

### PR (a): tokens and structural components

1. **Reference first.** On the base commit, run the Chrome pass below and keep its screenshots and style dumps.
2. **Tokens.** Name the type roles, radius, tracking, line heights, shadows, widths and flag colours in `packages/ui-web/src/styles/globals.css`: the `@theme` names, the phone/wide media rule, the `@utility` rules (`px-safe`…, `mark-start`). Nothing goes in `packages/tokens` and nothing is set at boot.
3. **Class merging.** In `packages/ui-web/src/lib/utils.ts`: the configured `cn` (§3, "Class merging"); every file's `cn` import moves to it, and the lint rule against the `cn` package goes in. This comes before step 5, which is only mechanical once `cn` keeps the new names.
4. **ui-web.** Button `dangerOutline` and `xl`, Kbd `onBrand`.
5. **Swap values.** Replace arbitrary values with tokens, one role family per commit (small text, body, titles and display sizes, radius, spacing steps, shadows, widths). 12.5 px goes to 13 everywhere. This step is mechanical.
6. **Components.** Build the structural components one group at a time, in this order: panel, page, rows, feedback, buttons, controls, forms, dialogs, launcher, figures and charts, table, topics, settings, nav, side panel. Each commit replaces that group's markup on every screen and settles its accidental differences (§4).
7. **A lint check.** Extend `scripts/check-direction.ts`, which `pnpm lint` runs, to fail on `text-[…px]` unless the line is marked `type-ok: <reason>`.
8. **Docs.** The `design-system.md` change (§3), and the Tokens and Structural components rules in `CLAUDE.md`. Its UI line "Components import `cn` from shadcn's `cn` package" becomes "Components import `cn` from `@keiko/ui-web/lib/utils`, which knows the token names".

**Checks**

- **The Chrome pass** (Chrome, not Arc; scripts stay in the scratchpad and wait on conditions, never fixed sleeps). Use the same library on a local server. Cover every screen and dialog at 390×844 and 1440×900, in Keiko Light and Keiko Dark, and once in Arabic for right-to-left. The list:
  - Home, empty and full.
  - Decks: list, detail, phone detail.
  - Topics: grid, table, phone browser, empty.
  - Topic page; material as PDF, note, image and link.
  - Browse: table, list, selection, docked editor, bulk dialogs.
  - Stats.
  - AI: welcome, conversation, deck panel, pending changes, proposal review.
  - Review with its panels and menus; caught up; session complete.
  - Every settings section and the note type editor.
  - Sign-in, connect, onboarding.
  - Sync dialogs.
  - Search, palette, new card, deck and topic, import, export, preset.
- **How the pass compares.** For each view it takes a screenshot and dumps every element's computed style: font size, line height, tracking, weight, padding, margin, gap, radius, shadow, colours and box size. It compares both with the reference.
- **What may differ.** Only the changes in §3's and §4's visible-change tables, and what follows from them (line breaks, heights). Anything else is a bug. The PR description carries those tables, with before and after screenshots of each screen they touch.

### PR (b): features by domain, and pages

1. **Pages and their lint rules.**
   - Add the `pages/` folder and an oxlint override for `pages/**`. It is an allowlist: inside `@/`, a page may import only `@/components/*`, `@/features/<name>` (the index, never `@/features/*/*`), `@/lib/phone` and `@/lib/language`. Everything else, `@/app*` included, is forbidden, so a page can't read or run, and the reading hooks this PR adds (`@/lib/read/useServiceQuery`, `@/lib/account/useAccount`, `@/lib/ai/useAiEnabled`, the `@/lib/sync/*` views) stay out without being listed. In `no-restricted-imports` it is one pattern list: `@/*` with the allowed paths negated.
   - Forbid `@/pages*` in features, components, lib and theme.
   - The rule that stops a feature from reaching another with `../` moves into the structure check: a relative import must resolve inside its own feature, so subfolders can import each other.
2. **Shared logic.** Add the shared logic of §5 at its final paths. Do `lib/sync/` and `lib/account/` (the sync controller and account flow) first, which removes the account ↔ sync cycle.
3. **Shared components.** `components/markdownField/`, `components/code/`, and the setting-bound controls in `components/settings/`.
4. **Domains.** One commit per domain, leaves first so every commit builds: cards, ai, material, stats, review, decks, topics, noteTypes, library, account, sync, importExport, settings, onboarding, search, palette. Each commit:
   - builds the domain's tree;
   - moves its pieces out of the old screen files;
   - writes its `index.ts`;
   - repoints the old features that used them;
   - adds its pages and points the router at them;
   - makes the fixes §5 marks in its tree (decisions 4 and 5).

   HomePage comes with onboarding, the last domain it needs. MaterialPage comes with topics, not material: on wide it calls `useTopicTreePanel` and puts `TopicTreePanel` in `DocumentViewer`'s tree slot, and only the topics commit writes the index that exports them. Until then the material commit keeps `/materials/$materialId` on the old route wrapper and `MaterialScreen`, rebuilt from the new material pieces.
5. **The shell.** `app/shell/` and MorePage. Then delete `features/home`, `browse`, `editor`, `create`, `export`, `import` and `shell`.
6. **CLAUDE.md.** Web app layout with six folders, the page, feature, file and folder rules of §2, and the new paths.
7. **File sizes.** The structure check fails on any file over 200 lines, or a page over 80, unless it is marked `size-ok: <reason>`.

**Checks**

- `pnpm check:catalog`, in case a command id moves (none should).
- A Chrome pass on the same views as (a), compared with (a)'s screenshots. Nothing should change on screen except the six fixes of decision 4 and the sync failure messages of decision 5, each listed in the PR with its screens.
- Live updates still work after the reads moved into hooks and providers:
  - grade a card and watch Home's counts and Stats follow;
  - select, edit and bulk-act in Browse;
  - change the Stats range and scope;
  - edit a note type and watch the preview;
  - sync between two devices;
  - accept an AI proposal.

### PR (c): folder grouping

1. **`lib/` by area.** Split `read.ts`, `shortcuts.ts`, `auth.ts`, `libraries.ts` and `files.ts`. Update the imports, and the paths that `CLAUDE.md` names (`lib/errors.ts` → `lib/device/errors.ts`, `@/lib/read` → `@/lib/read/useQuery`).
2. **The worker.** Move its code into `app/worker/` (services, files, registry, protocol), and split `host.ts` and `device.ts`.
3. **`components/`.** Move the existing files into their groups. Files with one user move to that user's feature or to `app/notices/`.
4. **`app/`.** Group `startup/`, `running/`, `notices/` and `router/`.
5. **Lint paths.** Update the pages allowlist to the new paths (`@/lib/screen/usePhone`, `@/lib/i18n/useT`).

**Checks**

- The usual five; knip catches files and exports left behind.
- A Chrome smoke pass on what the moved worker code runs:
  - first start with a new library, and a reload (the OPFS store);
  - one-tab lock and take-over;
  - sign in, and sync between two devices;
  - import an `.apkg`, open a PDF;
  - export, replace the library from a `.keiko` file;
  - the undo toast, the AI chat streaming.


## 10. Decisions

Settled with the user on 2026-10-22:

1. **Display sizes** snap to type roles in PR (a); none stays written by hand (§3).
2. **12.5 px** goes up to 13 px everywhere: fewer sizes is better.
3. **Off-grid spacing** uses Tailwind's quarter steps, so compact density shrinks it.
4. **The six small inconsistencies** (Space hints, the phone's recent-topic bar, Hard's colour, the settings menu's active shadow, line height 1.55 vs 1.6, Home's 9 px radius) are fixed in PR (b).
5. **The three sync choices** report failures with `reportFailure`, in PR (b).
6. **Screen-state providers** (`BrowseProvider`, `NoteTypeDraft`, `StatsFilterProvider`) are the way pieces a page places apart share state.
7. **NoteTypePage and OnboardingPage** are pages.
8. **The library as a whole** is its own feature, `library` (§5).
9. **The chat's plain logic** stays in `features/ai`.

Also settled:

- **No React Native app for now.** Nothing is shaped for sharing with mobile: tokens are named in `globals.css`, and `packages/tokens` keeps the colour themes. CLAUDE.md no longer mentions mobile.
- **PR (a) may change how things look slightly.** Fewer sizes and fewer options per component; every change is listed and shown before and after.
- **File size.** A component and the hook only it uses share a file; files aim for 60–150 lines, 200 at most, pages 80 at most.

No questions are open.

