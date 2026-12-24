# Design system - "Quiet Instrument"

Calm density for managing, reading comfort for learning. Warm paper and graphite, one accent (Keiko's own themes; others bring their own palette, the roles stay).

Colour themes live in `packages/tokens`. Sizes, radii, shadows and widths are named in `packages/ui-web/src/styles/globals.css` and used as the Tailwind classes below; no screen writes its own.

## Principles

1. **Tags carry the course.** Material lives on topics, not decks.
2. **Focus never reflows.** Panels overlay margins; the review card never moves.
3. **AI proposes, you decide.** Every AI change is a preview to accept, edit or reject.
4. **One accent, sparingly.** Accent = next action, new cards, selection. Status uses amber and green.
5. **Keyboard first.** Every main action has a visible shortcut; ⌘K finds, ⌘P runs, ⌘J asks. A phone has no keyboard: key hints aren't shown at phone width.

## Colour

Every colour comes from the **theme** (Settings → Appearance), one file of plain values in `packages/tokens/src/themes/`: whether it's light or dark, each token below, the text on the accent and on red, the nine deck colours, and how far a card's drawings invert on it. Nothing in the interface checks which theme is on: a component uses the tokens, and what follows the mode (shadcn's `dark` variant, a card's colours and pictures) follows the theme's mode. Match system switches between a light theme and a dark one.

A theme keeps its authors' colours and so its contrast, low as some keep their comments: Keiko only fills in, from the theme's own colours, the tones it has no word for (a surface between two backgrounds, a second ink between its foreground and comments), and a tone it mixes reads no fainter than the theme's foreground. A test only catches a value set by mistake: body text at 4.5:1, nothing else under 1.8:1.

The tokens, with **Keiko Light**'s values:

| Token | Keiko Light | Use |
|---|---|---|
| `paper` | `#FAFAF8` | App background |
| `sidebar` | `#F3F3F0` | Sidebar, segmented tracks |
| `surface` | `#FFFFFF` | Cards, panels, dialogs |
| `review-card` | `#FFFFFF` | The review card |
| `pane` | `#F7F7F4` | Secondary panes (topic tree, chat list), row hover |
| `line` | `#E6E5E1` | Borders |
| `line-soft` | `#EEEDEA` | Dividers, tracks |
| `ink-1` | `#1A1A1F` | Titles, body |
| `ink-2` | `#3D3D46` | Nav, secondary |
| `ink-3` | `#55555F` | Descriptions |
| `ink-4` | `#6B6B75` | Meta, labels (4.9:1) |
| `muted` | `#A3A3AB` | Zero values only |
| `accent` | `#3A3A43` (Sumi 墨) | Primary actions, new, links, selection |
| `accent-text` | as the accent | The accent as text (on dark, a lighter tint than the fill) |
| `on-accent` | `#FFFFFF` | Text on the accent |
| `accent-soft` | accent 9% on the surface | Selected rows, AI tints |
| `accent-soft-2` | accent 16% on the surface | Avatar, completed streak days |
| `amber` | `#C2620A` | Learning, mastery < 50%, warnings |
| `green` | `#2F7D4F` | Mature, retention, Easy, success |
| `red` | `#B4471A` | Again, destructive |
| `on-red` | `#FFFFFF` | Text on red |
| `brown` | `#8A5A0B` | Hard |
| `warn-tint` | `#FBF0E4` | NOT APPLIED / NOT SAVED pills |
| `ok-tint` | `#E7F2EB` | NEW / NEW TOPIC pills |
| `due-reviews` | as `muted` | Reviews in Home's Due today bar; `ink-1` in a theme that sets none |
| `logo-tile`, `logo-front`, `logo-middle`, `logo-back`, `logo-edge` | `#1A1A1F`, `#FFFFFF`, `#CFCFD3`, `#E8492C`, none | The logo only; a theme that sets none has them worked out from its colours |
| `drawing-invert` | - | On a dark theme, how far a card's drawings on white invert (white lands about on the paper) |

### Keiko's themes

Light and Dark, in a soft Sumi 墨 ink: charcoal `#3A3A43` under white text on light, light grey `#C8C8D0` under `#1A1A1F` text on dark. The accent as text is the same grey.

Six more accents on the same papers and greys (Sumi Dark on black), each as a light and a dark theme (fill, then text on dark): Ai 藍 `#1F4E79` / `#2E6DA4`, `#8DBDE6`; Onando 御納戸 `#0E6670` / `#167782`, `#7CCAD2`; Enji 臙脂 `#96284A` / `#B23A5E`, `#F0A3B7`; Shu 朱 `#C23B22` / `#CC4429`, `#F59A82`; Sumi 墨 at full strength `#1A1A1F` / `#ECECEF`; Fuji 藤 `#5847C2` / `#6553D6`, `#AEA2F2`. Shu has its own red, amber and brown, so "Good" stays apart from "Again" and new cards from learning ones.

**Keiko Dark** (a draft): background `#141417`, surface `#1C1C21`, line `#2A2A30`, ink `#ECECEF` / `#C4C4CC` / `#9A9AA4` / `#85858F`. Status: amber `#E0913F`, green `#5FB383`, red `#E06A4A`. Drawings invert at 0.92.

**Keiko Sumi Dark**, for OLED screens: dark on black - background and sidebar `#000000`, surfaces (the review card too) `#0B0B0D`, pane `#08080A`, line `#26262B`; inks, status and accents as dark; drawings invert at 0.96.

### System colours

In the Android app, from Android 12, "Use system colours" (Settings → Appearance) replaces the chosen themes with a light and a dark one made from the colours Android takes from the phone's wallpaper (Material You). Background, panels and text come from its neutral tones and the accent from its first accent; the other tones are worked out from these, and status and deck colours are Keiko's plain ones. They change with the wallpaper, launch screen included. Elsewhere the setting isn't shown.

### Other themes

The most used colour themes of code editors and terminals, each from its authors' published palette: the roles above mapped to the theme's own (its background, its raised surfaces, its foreground and comment tones, its accent hue), its orange, green, red and yellow for the status colours, and its palette for the deck colours (a palette short of nine hues blends two of its own). By family, most used first: Dracula (Dracula, Alucard), Catppuccin (Latte, Frappé, Macchiato, Mocha), GitHub (Light, Dark), One Dark (One Dark, One Light), Solarized (Light, Dark), Gruvbox (Light, Dark), Tokyo Night (Night, Storm, Day), Nord, Kanagawa (Wave, Dragon, Lotus), Everforest (Dark, Light), Rosé Pine (main, Moon, Dawn).

### Deck colours

Nine names (terracotta, amber, green, teal, blue, violet, purple, rose, grey), each a tint (backgrounds), an ink (text on the tint) and a dot (small marks), from the theme. Keiko Light's pairs (tint / ink): terracotta `#FBE9DF/#9A3A12`, amber `#F5ECD9/#7A4A07`, green `#E2F1E8/#1F5E3A`, teal `#DFEFEF/#1E5F5C`, blue `#E6EAF8/#2E3F73`, violet `#ECE8F8/#4A3A9E`, purple `#F1E6F6/#6A2E8A`, rose `#F8E4E8/#8A2E45`, grey `#ECECE8/#3D3D46`; on Keiko's dark themes the tint is the ink mixed into the surface and the ink the light tint. Another theme gives one colour of its palette per name: on light, the tint is that colour faint on the surface and the ink the colour deepened toward the theme's ink; on dark, the tint is the colour dimmed into the surface and the ink the colour itself.

## Typography

Each role is a class that sets the size; an element adds its weight, line height and tracking. No text size is written in px.

| Role | Class | Size phone / wide | Use |
|---|---|---|---|
| Micro | `text-micro` | 10.5 | status pills, chart ticks, key hints, badges |
| Caption | `text-caption` | 11.5 | column heads, small notes, ids; caps labels with `uppercase tracking-caps` |
| Meta | `text-meta` | 12 | secondary lines, meta |
| UI | `text-ui` | 13 | most interface text, mono paths and counts |
| Body | `text-body` | 14 | row titles, inputs, body (line height 1.45) |
| Lead | `text-lead` | 15 | section titles (600), leads, chat text |
| Reading | `text-reading` | 16.5 | reading and AI answers (Newsreader, `leading-reading` 1.6), large inputs |
| Title | `text-title` | 22 | small titles, deck title on phone |
| Figure | `text-figure` | 26 | figures in strips and panels |
| Page title | `text-page-title` | 32 / 34 | page titles (Newsreader 400) |
| Display | `text-display` | 32 / 42 | the topic title, How to start, Caught up, Session complete (Newsreader 400, 1.1) |
| Jumbo | `text-jumbo` | 56 | Home's Due today figure |

Card front 30 / 1.28 (phone 25) is card content CSS. Logo: three fanned cards, each turned further than the one before, + "Keiko" in Newsreader 500. Its own colours are white, grey and vermilion `#E8492C` cards on Sumi `#1A1A1F`: on the installed icon, and in every Keiko theme (on the dark ones with a `#3A3A43` edge), where Ai, Onando, Enji and Fuji swap the vermilion for a brighter shade of their accent. Every other theme draws it in its own colours, the cards always lighter than the tile: on-accent cards on the accent, each fainter than the one before, or, where the text on the accent is the darker of the two, light cards on a dark tile (`ink-1` on `surface` on dark, `surface` on `ink-1` on light) with the back card in the accent. The browser tab's icon follows the theme too. Android's Keiko RC and Keiko dev keep one set each, on the icon and in every theme: the cards on vermilion, and on a light ground (`iconLogos` in `packages/tokens`). Vermilion stays in the logo: in the interface it would read as Again. Mono (Geist Mono) takes the micro, caption, meta and UI sizes.

Other scripts (Japanese, Chinese, Korean, Arabic) take their own fonts beside these, chosen by the interface language: [Fonts](../architecture/i18n.md#6-fonts).

## Space, shape, depth

- Spacing: 4 px base - 4, 8, 12, 16, 20, 24, 28, 32, 40. Off-grid values use Tailwind's quarter steps (`gap-4.5` = 18); compact density shrinks every step.
- Radius: 2 marks (`xs`) · 3 swatches (`swatch`) · 4 inline chips · 5 kbd · 7 nav, chips · 8 controls (`md`) · 11 grade and sign-in buttons (`lg`) · 14 cards (`xl`) · 16 dialogs, review card (`2xl`) · 20 phone review card (`3xl`).
- Elevation: hairline borders first; shadows only for floating layers (popovers, toasts, dialogs). Named shadows: `raised`, `selected`, `overlay`, `float`, `review-card`; the selected row's accent edge is `mark-start`.
- Scrollbars: thin, a rounded thumb in the theme's faintest ink (`--ink-4` at 45%) on a clear track, everywhere in the app.

## Layout

- Sidebar 232 px (`w-sidebar`), or collapsed to a 56 px rail of its icons (⌘B, or the logo, which is the toggle: on hover its cards gather while the sidebar is open and spread while it's collapsed; each icon named in a tooltip, counts as a badge on its corner, the account as its avatar). No top bar: a screen's content starts at the top; search is ⌘K, New card ⌘N, everything in the ⌘P palette.
- Content max 1240 px (`max-w-content`), 28 px padding. Reading column 760 (`max-w-reading`): chat, material, settings.
- Review column 640 px (`max-w-review`) centred on the window; side panel 392 px overlay (`w-overlay`).
- Dialogs come in four widths: prompts 448 px (`max-w-prompt`: rename, move, short forms), confirmations and messages 512 (`max-w-dialog`, the default), forms 600 (`max-w-form`: new deck, new topic, export, settings), editors 720 (`max-w-editor`: cards, import, proposals). Search and the palette are 640. On a phone a dialog keeps 16 px on each side, or becomes a full-screen sheet.
- Side panels (topic tree, chat list) at the screen's start, 200–480 px, resizable by their end edge: a 48 px header with the page's title and, at its end, the panel's actions and its toggle (panel icon). Closed, the toggle floats at the page's top-start corner (bordered, on the surface) and scrolls with it.
- Mobile: 390 × 844 frames, tab bar (Home, Decks, Topics, Ask AI, More), sheets instead of side panels, 44 px minimum touch targets.

## Stats page

A grid of cards on four columns (two under `lg`, one on a phone) in 120 px rows with 16 px gaps. Cards keep the user's order and never overlap; a figure strip or table takes only the rows it needs.

- Edit mode: dashed borders, and a bar on each card to move, edit or remove it; the corner resizes. Arrows on the grip move a card, Shift + arrows resize it.
- Changes are saved as they are made. Reset puts the page back as it was when editing began, with an Undo in its message; Default layout asks first.
- Dragging: the held card floats, the others dim and make room. Dashed outlines show where it can go, the nearest one filled in the accent; an outline covers empty space or a whole card, never part of one.
- A new card takes the topmost gap it fits. Compact reorders the cards so the page takes the fewest rows it can find, with what stays empty at the bottom.
- Shares (answers, stages) are bars, a donut with its total in the middle, or one split bar, each with every value written out. Rankings (decks, topics) are a table or bars. Zero shares are left out; tiny ones read "<0.01%".
- Figures stay on one line and shrink together to fit the longest.

## Motion

Motion borrows the logo's cards and stays out of reviewing. With the system's or Keiko's Reduce motion on, everything goes straight to its end state.

- Startup: the logo's cards fan out and gather while the app opens. An account's first download on a device shows there too: what it's doing, how far it is and a bar.
- Session complete: the cards gather into a stack and the back one slides in last.
- Streak: today's box fills and its tick draws, the first time it's shown that day.
- Home's Due today: the count runs from the number last shown to the new one as its bar grows in.
- Sidebar: slides over 0.2 s; its labels stay until it's closed.
- Empty states carry a faint, still fan of cards.

## Components

Repeated markup is a structural component in `apps/web/src/shared/ui/`, each option a fixed class list: the page frame (`Page`, `PageHeader`, `BackLink`, `FullScreen`, `HeaderBar`), panels and sections (`Panel`, `PanelTitle`, `PanelHeader`, `PanelRow`, `PanelColumn`, `PanelGrid`, `Section`), rows (`ListRow`, `ItemRow`, `LinkRow`), empty states and notices (`EmptyState`, `EmptyNote`, `Notice`), buttons (`IconButton`, `TextLink`, `CalloutButton`), small controls (`Pill`, `IconTile`, `ColorDot`, `InfoHint`), forms (`FormField`, `FormError`, `FilterField`, selects), dialogs (`FormDialog`, `NameDialog`, `RequiredDialog`), the launcher (search and palette), figures (`Metric`, `MetricStrip`, `Meter`, `StackedMeter`, `LegendItem`), tables (`DataTable`, `SortHeader`, `NumberCell`), nav (`NavItem`, `CountBadge`) and side panels (`OverlayPanel`, `ResizeHandle`).

Buttons (primary 40 / default 32 / compact 28; primary, secondary, ghost, dark, icon) · keyboard hints (⌘ drawn as an icon, same height as the letter) · tag chip (root-tag colour dot + mono path) · nav item (default / hover / active / count / shortcut) · segmented control · switch (on / off / locked "Always on") · search field (top-bar global, page filter with `/`) · mastery bar (green ≥ 70, grey 50–69, amber < 50) · grade buttons · status pills · topic material row · empty-material state · AI proposal item (old struck through, new marked, per-item accept/reject) · Markdown field (Write / Split / Preview, M↓ marker, syntax colours: markers grey, math plum, LaTeX commands umber, HTML teal).
