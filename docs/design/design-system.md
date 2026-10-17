# Design system — "Quiet Instrument"

Calm density for managing, reading comfort for learning. Warm paper and graphite, one accent. Visual reference: [mockups/00-foundations/design-system.html](mockups/00-foundations/design-system.html) and [accent-study.html](mockups/00-foundations/accent-study.html).

Tokens belong in `packages/tokens` and are exported to CSS (web) and React Native.

## Principles

1. **Tags carry the course.** Material lives on topics, not decks.
2. **Focus never reflows.** Panels overlay margins; the review card never moves.
3. **AI proposes, you decide.** Every AI change is a preview to accept, edit or reject.
4. **One accent, sparingly.** Accent = next action, new cards, selection. Status uses amber and green.
5. **Keyboard first.** Every main action has a visible shortcut; ⌘K finds, ⌘P runs, ⌘J asks. A phone has no keyboard: key hints aren't shown at phone width.

## Colour

| Token | Light | Use |
|---|---|---|
| `paper` | `#FAFAF8` | App background |
| `sidebar` | `#F3F3F0` | Sidebar, segmented tracks |
| `surface` | `#FFFFFF` | Cards, panels, dialogs |
| `pane` | `#F7F7F4` | Secondary panes (topic tree, chat list), row hover |
| `line` | `#E6E5E1` | Borders |
| `line-soft` | `#EEEDEA` | Dividers, tracks |
| `ink-1` | `#1A1A1F` | Titles, body |
| `ink-2` | `#3D3D46` | Nav, secondary |
| `ink-3` | `#55555F` | Descriptions |
| `ink-4` | `#6B6B75` | Meta, labels (4.9:1) |
| `muted` | `#A3A3AB` | Zero values only |
| `accent` | `#5847C2` (Fuji 藤) | Primary actions, new, links, selection, logo |
| `accent-soft` | accent 9% on white | Selected rows, AI tints |
| `accent-soft-2` | accent 16% on white | Avatar, completed streak days |
| `amber` | `#C2620A` | Learning, mastery < 50%, warnings |
| `green` | `#2F7D4F` | Mature, retention, Easy, success |
| `red` | `#B4471A` | Again, destructive |
| `brown` | `#8A5A0B` | Hard |
| `warn-tint` | `#FBF0E4` | NOT APPLIED / NOT SAVED pills |
| `ok-tint` | `#E7F2EB` | NEW / NEW TOPIC pills |

Accent alternatives (Settings → Appearance): Ai-iro `#3D5682`, Ruri `#2756C5`, Aotake `#1B6A73`.

### Dark (draft)

Background `#141417`, surface `#1C1C21`, line `#2A2A30`, ink `#ECECEF` / `#C4C4CC` / `#9A9AA4` / `#85858F`. Status: amber `#E0913F`, green `#5FB383`, red `#E06A4A`. Each accent has a fill and a text tint — Fuji: fill `#6553D6`, text `#AEA2F2`.

**Pure black** (Appearance setting, for OLED screens): dark on black — background and sidebar `#000000`, surfaces (the review card too) `#0B0B0D`, pane `#08080A`, line `#26262B`; inks, status and accents as dark; a card's drawings invert at 0.96 (0.92 on dark).

### Deck colours

9 pairs (tint / ink): terracotta `#FBE9DF/#9A3A12`, amber `#F5ECD9/#7A4A07`, green `#E2F1E8/#1F5E3A`, teal `#DFEFEF/#1E5F5C`, blue `#E6EAF8/#2E3F73`, violet `#ECE8F8/#4A3A9E`, purple `#F1E6F6/#6A2E8A`, rose `#F8E4E8/#8A2E45`, grey `#ECECE8/#3D3D46`.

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
| Logo | 稽 in Noto Serif JP 600 on accent + "Keiko" in Newsreader 500 | — |

Other scripts (Japanese, Chinese, Korean, Arabic) take their own fonts beside these, chosen by the interface language: [`architecture/i18n.md`](../architecture/i18n.md) §6.

## Space, shape, depth

- Spacing: 4 px base — 4, 8, 12, 16, 20, 24, 28, 32, 40.
- Radius: 5 kbd · 7 nav, chips · 8 controls · 11 grade buttons · 14 cards · 16 dialogs, review card · 20 mobile card.
- Elevation: hairline borders first; shadows only for floating layers (popovers, toasts, dialogs).

## Layout

- Sidebar 232 px. Top bar 52 px: breadcrumb left; ⌘K search (320 px) + one 112 px "New …" button right, identical on every screen.
- Content max 1240 px, 28 px padding.
- Review column 640 px centred on the window; side panel 392 px overlay.
- Secondary panes (topic tree, chat list) 248–264 px, toggled by the panel icon at the start of the top bar.
- Mobile: 390 × 844 frames, tab bar (Home, Decks, Topics, Ask AI, More), sheets instead of side panels, 44 px minimum touch targets.

## Components

Buttons (primary 40 / default 32 / compact 28; primary, secondary, ghost, dark, icon) · keyboard hints (⌘ drawn as an icon, same height as the letter) · tag chip (root-tag colour dot + mono path) · nav item (default / hover / active / count / shortcut) · segmented control · switch (on / off / locked "Always on") · search field (top-bar global, page filter with `/`) · mastery bar (green ≥ 70, grey 50–69, amber < 50) · grade buttons · status pills · topic material row · empty-material state · AI proposal item (old struck through, new marked, per-item accept/reject) · Markdown field (Write / Split / Preview, M↓ marker, syntax colours: markers grey, math plum, LaTeX commands umber, HTML teal).
