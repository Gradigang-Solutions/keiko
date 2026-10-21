# 10 · Create modals

One modal per "New …" button: **New card**, **New topic**, **New deck**. They share a layout so they feel like one family.

Mockups — desktop: [New card](../design/mockups/10-create/desktop/10a-new-card.html) · [New topic](../design/mockups/10-create/desktop/10b-new-topic.html) · [New deck](../design/mockups/10-create/desktop/10c-new-deck.html). Mobile: [New card](../design/mockups/10-create/mobile/M13-new-card.html) · [New topic](../design/mockups/10-create/mobile/M14-new-topic.html) · [New deck](../design/mockups/10-create/mobile/M15-new-deck.html).

---

## 1. Shared layout

| Region | Behaviour |
|---|---|
| Backdrop | The screen it was opened from, dimmed and lightly blurred. |
| Dialog | Centred horizontally, 56 px from the top; width 720 / 600 / 560 px; 16 px radius; strong shadow. Height comes from its fields only — **dropdowns and comboboxes float above it** and never resize it. |
| Header | Title + one-line description · `Esc` hint · close. |
| Body | Fields stacked with 18 px gaps; labels in small caps. |
| Footer | Left: a helpful note. Right: Cancel (ghost) + primary action. |

## 2. New card (10a)

Opens from **every** screen (`⌘N`, the `⌘P` palette).

| Field | Behaviour |
|---|---|
| Deck | First field. Prefilled with the last-used deck ("last used"). |
| Note type | Basic · Basic and reversed card · Cloze, then the user's note types (last used first). |
| Fields | One per field of the note type (Front / Back for Basic; Text / Back Extra for Cloze): Markdown fields, the first in Write, the others in Split (source + serif preview). |
| Topics | Chip input. Typing filters existing topics in a floating list; pressing Enter on text that isn't a topic **creates it on save** (no "Create topic…" option in the list). |
| Footer | "Markdown · KaTeX · HTML" · Keep open after adding · Cancel · **Add card ⌘↵**. |

## 3. New topic (10b)

| Field | Behaviour |
|---|---|
| Parent | Dropdown of existing topics (mono). |
| Name | Mono; joined with `::`. Live preview of the full tag chip and "0 cards use it yet". |
| Title | Display title (serif) shown on the topic page. |
| Summary | Optional Markdown field. |
| Material | Optional: drop zone (PDFs, images, notes) + "Paste a link…" + Add link. "Shared by every deck using this tag". |
| Footer | "Topics can also be created by tagging a card" · Cancel · **Create topic**. A topic is its cards' tag: one made with only a name opens its page but is listed once a card carries it or it holds a title, summary or material. |

## 4. New deck (10c)

| Field | Behaviour |
|---|---|
| Name | Text input with a **colour dropdown at the end of the row** (closed: soft swatch with a darker dot + chevron). Opens a small grid of 9 deck colours; defaults to the parent deck's colour. |
| Inside | Optional parent deck. |
| Start with | Shown while AI is on: An empty deck · Build with AI. Build with AI creates nothing: Ask AI opens on a chat building the deck, whose first question comes at once; the AI proposes the deck as named, with its cards. Import has its own flow (15). |
| Study settings | Inherited from the parent: preset, new cards/day, desired retention. |
| Footer | "Settings can be changed later" · Cancel · **Create deck**. |

## 5. Mobile

- **New card (M13):** full screen; Cancel / New card / Add; Deck row; card type; Front (Write) and Back (Preview) with Write/Preview toggles; Topics chips.
- **New topic (M14) / New deck (M15):** bottom sheets over their screens with Create in the sheet header; same fields, stacked; deck colour button at the end of the name row.

## 6. Actions

| Action | Candidate command |
|---|---|
| Create card | `note.create` |
| Create topic | `topic.create` |
| Create deck | `deck.create` |
| Set deck colour | `deck.color.set` |
| Start deck from import / AI | `import.run`, `ai.deck.draft` |

## 7. Open questions

1. ~~Cloze editing affordance~~: ⌘⇧C wraps the selection in the next cloze number, ⌘⌥⇧C in the last one (Anki's keys); the phone's key bar has […]. The preview shows the source's deletions as written.
2. Duplicate-card detection on add.
3. Visual "new topic" mark on chips created by typing.

## 8. Decisions log

- Topic suggestions are a floating combobox; no "Create topic" option.
- Deck colour: subtle dropdown at the end of the name row, no initials.
- "Card type" became "Note type", with a field per note-type field (import.md §2).
- Built (W5, 2026-10-13): New card remembers the last deck and note type on the device, its fields are Markdown or HTML by the note type (Split for all but the first), topics typed but not known are dashed until saved; ⌘↵ adds. New deck shows what the deck will inherit (its parent's settings, else the Review settings); "Start with" (import, AI) waits for the import (W7) and `packages/ai`. New topic's Material came with W6: files and links are listed as they're added, and added to the topic once it's made. On a phone: New card full screen, New deck and New topic as bottom sheets, each with Cancel and its action across the top; the note type stays a list (user note types don't fit buttons).
- Built (M3b · F5, 2026-10-14): a picture, sound or video pasted or dropped into a field is stored on the device, kept as the library's media (`media.add`) and named where the cursor is, or where it was dropped (`![](name)`, `[sound:name]`, a video element; a picture in an HTML field as an `img`); a pasted picture's generic name (`image.png`) gets a name of its own when another file has it. With an account, a file larger than the server takes, or than the storage left, is refused with a message: it would hold up every sync.
- Built (A6a, 2026-10-18): Start with (An empty deck · Build with AI) while AI is on; the button reads Build with AI then. Building with AI doesn't create the deck first (owner's choice in the A6a plan): the AI proposes it, so discarding the proposal leaves nothing.
