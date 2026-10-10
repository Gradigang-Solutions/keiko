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
| Filtering (S3) | Fuzzy match; matched letters in the accent. Fallback line: "Ask AI to run something that isn't here" ⌘↵. |
| Options (S4) | Selected command becomes a breadcrumb chip in the input ("Accent colour ›"); list of options with the current one checked; moving the highlight **live-previews** the option; note "Previewing Ai-iro. ↵ apply, Esc keep Fuji". |
| Footer | ↑↓ Navigate · ↵ Run · → Open options (S2/S3) · ← Back · ↑↓ Preview · ↵ Apply (S4). Right: "412 commands · also available to Ask AI". |

## 3. Behaviour

- Commands that change data (cards, decks, topics) show the same confirmation/preview as when the AI runs them; settings commands apply instantly.
- Recent commands float to the top.
- Unavailable commands (e.g. "Undo last grade" outside Review) are hidden, not disabled.

## 4. Command model (for the catalog)

Each command defines: `id` · label · location/category · icon · shortcut · parameters · current value (for settings) · options (enumerable or free input) · availability (where it can run) · `mutates` (needs confirmation) · undo.

## 5. Open questions

1. Parameter entry for commands needing free text (e.g. "Rename deck") — inline input step?
2. Mobile equivalent (long-press search? a "Commands" entry in More?).
3. Ranking: recency vs frequency vs context.
