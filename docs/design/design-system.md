# Design system — "Quiet Instrument"

Calm density for managing, reading comfort for learning. Warm paper and graphite, one accent (Keiko's own themes; others bring their own palette, the roles stay). Visual reference: [mockups/00-foundations/design-system.html](mockups/00-foundations/design-system.html) and [accent-study.html](mockups/00-foundations/accent-study.html).

Tokens belong in `packages/tokens` and are exported to CSS (web) and React Native.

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
| `accent` | `#5847C2` (Fuji 藤) | Primary actions, new, links, selection, logo |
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
| `drawing-invert` | — | On a dark theme, how far a card's drawings on white invert (white lands about on the paper) |

### Keiko's themes

Light, Dark and OLED, in Fuji 藤 `#5847C2`; on dark the accent has a fill and a text tint, fill `#6553D6`, text `#AEA2F2`.

**Keiko Dark** (a draft): background `#141417`, surface `#1C1C21`, line `#2A2A30`, ink `#ECECEF` / `#C4C4CC` / `#9A9AA4` / `#85858F`. Status: amber `#E0913F`, green `#5FB383`, red `#E06A4A`. Drawings invert at 0.92.

**Keiko OLED**, for OLED screens: dark on black — background and sidebar `#000000`, surfaces (the review card too) `#0B0B0D`, pane `#08080A`, line `#26262B`; inks, status and accents as dark; drawings invert at 0.96.

### Other themes

The most used colour themes of code editors and terminals, each from its authors' published palette: the roles above mapped to the theme's own (its background, its raised surfaces, its foreground and comment tones, its accent hue), its orange, green, red and yellow for the status colours, and its palette for the deck colours (a palette short of nine hues blends two of its own). By family, most used first: Dracula (Dracula, Alucard), Catppuccin (Latte, Frappé, Macchiato, Mocha), GitHub (Light, Dark), One Dark (One Dark, One Light), Solarized (Light, Dark), Gruvbox (Light, Dark), Tokyo Night (Night, Storm, Day), Nord, Kanagawa (Wave, Dragon, Lotus), Everforest (Dark, Light), Rosé Pine (main, Moon, Dawn).

### Deck colours

Nine names (terracotta, amber, green, teal, blue, violet, purple, rose, grey), each a tint (backgrounds), an ink (text on the tint) and a dot (small marks), from the theme. Keiko Light's pairs (tint / ink): terracotta `#FBE9DF/#9A3A12`, amber `#F5ECD9/#7A4A07`, green `#E2F1E8/#1F5E3A`, teal `#DFEFEF/#1E5F5C`, blue `#E6EAF8/#2E3F73`, violet `#ECE8F8/#4A3A9E`, purple `#F1E6F6/#6A2E8A`, rose `#F8E4E8/#8A2E45`, grey `#ECECE8/#3D3D46`; on Keiko's dark themes the tint is the ink mixed into the surface and the ink the light tint. Another theme gives one colour of its palette per name: on light, the tint is that colour faint on the surface and the ink the colour deepened toward the theme's ink; on dark, the tint is the colour dimmed into the surface and the ink the colour itself.

## Typography

| Role | Font | Size / line |
|---|---|---|
| Topic title | Newsreader 400 | 42 / 1.05 |
| Page title | Newsreader 400 | 34–36 |
| Card front | Newsreader 400 | 30 / 1.28 (mobile 25) |
| Reading, AI answers | Newsreader 400 | 16–17 / 1.6 |
| Section title | Geist 600 | 15 |
| UI body | Geist 400 | 14 / 1.45 |
| Meta | Geist 400 | 12 |
| Tags, numbers, keys, Markdown source | Geist Mono 400–500 | 11–13 |
| Logo | 稽 in Noto Serif JP 600, in the theme's on-accent colour on accent, + "Keiko" in Newsreader 500 | — |

Other scripts (Japanese, Chinese, Korean, Arabic) take their own fonts beside these, chosen by the interface language: [`architecture/i18n.md`](../architecture/i18n.md) §6.

## Space, shape, depth

- Spacing: 4 px base — 4, 8, 12, 16, 20, 24, 28, 32, 40.
- Radius: 5 kbd · 7 nav, chips · 8 controls · 11 grade buttons · 14 cards · 16 dialogs, review card · 20 mobile card.
- Elevation: hairline borders first; shadows only for floating layers (popovers, toasts, dialogs).
- Scrollbars: thin, a rounded thumb in the theme's faintest ink (`--ink-4` at 45%) on a clear track, everywhere in the app.

## Layout

- Sidebar 232 px, or collapsed to a 56 px rail of its icons (⌘B, or the toggle at the end of the logo's row; collapsed, the logo is the toggle, showing the expand icon on hover; each icon named in a tooltip, counts as a badge on its corner, the account as its avatar). No top bar: a screen's content starts at the top; search is ⌘K, New card ⌘N, everything in the ⌘P palette.
- Content max 1240 px, 28 px padding.
- Review column 640 px centred on the window; side panel 392 px overlay.
- Side panels (topic tree, chat list, Settings' sections) at the screen's start, 200–480 px, resizable by their end edge: a 48 px header with the page's title and, at its end, the panel's actions and its toggle (panel icon). Closed, the toggle floats at the page's top-start corner (bordered, on the surface) and scrolls with it.
- Mobile: 390 × 844 frames, tab bar (Home, Decks, Topics, Ask AI, More), sheets instead of side panels, 44 px minimum touch targets.

## Components

Buttons (primary 40 / default 32 / compact 28; primary, secondary, ghost, dark, icon) · keyboard hints (⌘ drawn as an icon, same height as the letter) · tag chip (root-tag colour dot + mono path) · nav item (default / hover / active / count / shortcut) · segmented control · switch (on / off / locked "Always on") · search field (top-bar global, page filter with `/`) · mastery bar (green ≥ 70, grey 50–69, amber < 50) · grade buttons · status pills · topic material row · empty-material state · AI proposal item (old struck through, new marked, per-item accept/reject) · Markdown field (Write / Split / Preview, M↓ marker, syntax colours: markers grey, math plum, LaTeX commands umber, HTML teal).
