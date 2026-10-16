# 15 · Import (Anki)

Bringing an Anki collection or deck package in, with its progress, notes, media and settings. Full design: [`docs/architecture/import.md`](../architecture/import.md).

Mockups: **none yet**: the flow below is the inventory to design from (milestone 2).

Entry points: Settings → Import & export (08h), Decks → Import .apkg (05), onboarding O2 (13), Home's Resume import card (01).

---

## 1. Flow

| Step | What the user sees | What runs |
|---|---|---|
| Choose a file | A file picker for `.apkg` / `.colpkg`. | The file is uploaded as a blob. |
| Inspect (I1) | What the file holds and what's already here (§2). | `import.inspect` |
| Choose decks (I2) | The decks to bring (§3). | — |
| Importing (I3) | Progress, with Cancel (§4). | The import driver: `import.run` step by step |
| Done (I4) | What came in and how close the schedule is to Anki's (§5). | — |

A modal over the screen it was opened from, like the create modals (10), one step at a time with Back.

## 2. I1 · Inspect

| Element | Behaviour |
|---|---|
| File | Name, size, and its kind ("Anki deck package" / "Anki collection"). |
| Holds | Notes, cards, review history, media (count and size), note types (names, cloze ones marked). |
| Already here | "312 of these notes are already in Keiko": a re-import adds what's missing (new notes, cards, history) and changes nothing already here. |
| Scheduler | "Anki used FSRS" / "SM-2": the presets made from Anki's keep it. |
| Not kept | A short list: filtered decks (their cards go back to their own decks); Anki's day rollover (Keiko keeps your day start). |
| Due dates warning | "Your progress comes with you. Keiko recomputes each card's schedule from its history, so due dates can move a little; you'll see how much at the end." |
| Footer | Cancel · **Choose decks**. |

## 3. I2 · Choose decks

| Element | Behaviour |
|---|---|
| Deck tree | Anki's decks by path with their card counts, every deck with cards checked. Filtered decks aren't listed. |
| Merge note | A deck whose name exists in Keiko shows "merges into your Spanish deck": its cards go there, and that deck keeps its settings. |
| Footer | Back · **Import N cards**. |

Only the decks checked bring cards; a checked subdeck's parent is created (empty if unchecked) to keep the path.

## 4. I3 · Importing

| Element | Behaviour |
|---|---|
| Progress | Bar and "1,240 of 8,912 notes" (media first, then notes). |
| Note | "You can keep using Keiko. Closing the app pauses the import: you can resume it later." |
| Cancel | Stops after the step under way. The import stays unfinished: Resume or Abort (§6). |

The import runs in steps, each saved as it completes, so a crash or a lost connection never leaves half a step; it needs no network (it syncs like any change).

## 5. I4 · Done

| Element | Behaviour |
|---|---|
| Summary | Decks, notes, cards, reviews and media brought; note types and presets made (with their "(Anki)" names when renamed). |
| Drift report | "98% of cards are due close to Anki's date: within a tenth of their interval", and the cards furthest off relative to their interval ("A card 12 days off, on a 400-day interval"; each opens in Browse). Anki fuzzes each interval and a replay doesn't, so a long interval is a few days off however well the replay follows Anki. |
| Footer | **Go to decks** · Done. |

A finished import is ordinary data: there's no undo; delete its decks or notes like any others.

## 6. Unfinished imports

| Situation | What the user sees |
|---|---|
| Cancelled, closed, crashed | Home's Resume import card and Settings' Recent imports: file, progress, **Resume** · **Abort**. |
| Resume | Opens I3 where it stopped. |
| Abort | Confirmation ("Removes the 1,240 notes imported so far, their history, and the decks and presets it made that nothing else uses"), then removal with progress. |
| Another import started meanwhile | Refused: "Finish or abort the import of Spanish.apkg first", with Resume and Abort for that one. One import at a time. |
| Started on another device | Shows as "in progress on MacBook": it resumes there (the file stays on that device), or can be aborted from here. |

## 7. Mobile

Full-screen sheets for I1–I4 with the same content; the deck tree as a grouped list with switches.

## 8. Actions

| Action | Candidate command |
|---|---|
| Inspect a file | `import.inspect` |
| Import (each step) | `import.run`, driven by the import driver |
| Resume | the import driver (from `import.get`) |
| Abort | `import.abort` (destructive: confirmed first), repeated by the driver until done |
| Recent imports | `import.list` |

## 9. Open questions

1. Choosing decks: a tree with checkboxes, or a flat list with search for collections with hundreds of decks?
2. Should the drift report link to a Browse search of the cards furthest off?
3. Media-heavy imports (gigabytes): show media progress separately?

## 10. Decisions log

- The flow is its own inventory (it was a row in Settings 08h).
- No undo once finished; Abort while unfinished; one import at a time.
- Anki's day rollover isn't imported; presets keep Anki's scheduler; existing decks keep their settings.
- Built (W7, 2026-10-13): the flow as a modal (a sheet on a phone) opened with `ui.import.open` from Settings (whose drop zone hands it the file), Decks' Import, More, and to resume from Home's Resume import card or Recent imports. The package is read in the browser with sql.js and stays on the device (it's never uploaded); its media go to the device's files and reach the server with the events that add them. I2's deck tree has checkboxes. An import started on another device shows "started on another device", with Abort only.
- Changed (M3b · F7, 2026-10-14): the drop zone fills the dialog's width (it sat at the start).
- Changed (2026-10-17, owner's note): the drift report measures each card against its interval: a 2,000-card deck reviewed for years showed "1% within a day" and "911 days off" though its schedule followed Anki's within its fuzz.
- Changed (2026-10-17, owner's note): once an import finishes or is aborted, its package is deleted from the device: everything came out of it, and only a running import (to resume) reads it again. A finished import's package stayed, taking as much space as the file (163 MB for a real collection).
- Changed (2026-10-17, owner's note): Import (Decks, More, the empty Home, the palette) opens the browser's file picker; the dialog opens once a file is chosen, at what it holds. Its drop zone stays only for when the browser won't open the picker (no recent click or key). It opened on a drop zone that was one more button to choose the file.
