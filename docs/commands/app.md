# app · nav · ui

Interface-level commands. All `nav.*` and `ui.*` commands write nothing on the device (they hand their action to the interface) and are `ai: never` unless noted. They exist so keyboard shortcuts and the ⌘P palette can reach every part of the interface.

## app

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `app.undo` | Undo | ai: never | ⌘Z (Review: also Backspace) | all (02: the session's steps only) |
| `app.redo` | Redo | ai: never | ⌘⇧Z | all |

Notes:
- Undo and redo say which command they took back or did again (its id, with the run's): the interface names it in a toast, with the other one as its action.
- An undo asked for leaves a step made more than 10 minutes ago: it says which step that is and when it was made, and that it can't be undone. `app.undo` naming the step still takes it back however old it is (no screen offers it while Settings → History is out for rework). A screen's scoped Undo isn't held back: it only reaches that screen's steps.
- A step whose rows were changed since (another device's edit a sync brought, a change that leaves no step) isn't undone or redone: writing it back would overwrite the newer change. It leaves the history, and the undo says so. What a row only follows from another isn't a change to it: a card whose note was retagged since still undoes, and keeps its note's tags.
- An interface may run its commands with an undo scope and undo with that scope: then only its own steps go back. Review's Undo takes back the session's grades and the actions taken from its menus (flag, bury, suspend, reset, due date), never a change made elsewhere; on a revealed card it hides the answer first (`review.answer.hide`).

## nav

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `nav.home.open` | Go to Home | ai: never | ⌘1 | sidebar |
| `nav.decks.open` | Go to Decks | ai: never | ⌘2 | sidebar |
| `nav.deck.open` | Open deck | ai: never | | 01, 05, 04 |
| `nav.topics.open` | Go to Topics | ai: never | ⌘3 | sidebar |
| `nav.topic.open` | Open topic | ai: never | | 01, 03, 04, 07, 02 |
| `nav.material.open` | Open material | ai: never | | 02, 04, 04b |
| `nav.noteType.open` | Open note type | ai: never | | 08i, 12 |
| `nav.browse.open` | Go to Browse | ai: never | ⌘4 | sidebar, 04, 05, 06 |
| `nav.stats.open` | Go to Stats | ai: never | ⌘5 | sidebar, 01 |
| `nav.more.open` | Go to More | ai: never | | tab bar (phone) |
| `nav.ai.open` | Go to Ask AI | ai: never | ⌘J | sidebar, tab bar |
| `nav.aiLog.open` | Open AI request log | ai: never | | 08b |
| `nav.settings.open` | Open Settings (a section) | ai: never | ⌘, | sidebar, 08 |
| `nav.back` | Go back | ai: never | ⌘[ | all |

## ui — global

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `ui.search.open` | Search | ai: never | ⌘K | palette |
| `ui.search.close` | Close search | ai: never | Esc | 11 |
| `ui.search.query.set` | Set search query | ai: never | | 11 |
| `ui.search.filter.set` | Filter search results | ai: never | Tab | 11 |
| `ui.search.result.open` | Open search result | ai: never | ↵ | 11 |
| `ui.search.askAi` | Ask AI about the search | ai: never | ⌘↵ | 11 (a new Ask AI chat with what's typed as its first message) |
| `ui.palette.open` | Command palette | ai: never | ⌘P | everywhere |
| `ui.palette.close` | Close palette | ai: never | Esc | 12 |
| `ui.palette.askAi` | Ask AI from the palette | ai: never | ⌘↵ | 12 (a new Ask AI chat with what's typed as its first message) |
| `ui.settingPreview.set` | Preview a setting | ai: never | | 12 (S4) |
| `ui.settingPreview.clear` | Stop previewing | ai: never | Esc | 12 |
| `ui.sidebar.set` | Expand or collapse sidebar | ai: never | ⌘B | shell |
| `ui.sidePanel.set` | Show or hide side panel | ai: never | ⌘\ | 04, 04b (tree), 09 (chat list) |
| `ui.sidePanel.resize` | Resize side panel | ai: never | | 04, 04b (tree), 09 (chat list) |
| `ui.pageFilter.focus` | Focus page filter | ai: never | / | 03, 04, 05, 06, 08c, 09 |
| `ui.cardEditor.open` | Edit card | ai: never | ⌘E | 02, 06 |
| `ui.cardEditor.close` | Close card editor | ai: never | Esc | 06 |
| `ui.newCard.open` | New card… | ai: never | ⌘N | 04b |
| `ui.newTopic.open` | New topic… | ai: never | | 03, 04 (tree) |
| `ui.pendingChanges.open` | Review pending changes | ai: never | | sidebar, Ask AI (phone), 16 |
| `ui.newDeck.open` | New deck… | ai: never | | 01 |
| `ui.import.open` | Import… | ai: never | | 08h, 05, 01, More |
| `ui.export.open` | Export… | ai: never | | ⌘P |
| `ui.editor.preview.set` | Set field preview | ai: never | ⌘⇧P | 06, 10a, 04 |

## ui — Home

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `ui.home.deckSort.set` | Sort decks | ai: never | | 01 |

## ui — Review

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `ui.profileEditor.open` | Edit profile | ai: never | | 08g, palette |
| `ui.recoveryKey.replace` | New recovery key | ai: never | | 08g, palette |
| `ui.presetEditor.open` | Edit preset | ai: never | | 05, palette |
| `ui.review.panel.set` | Show or hide review panel | ai: never | R | 02 |
| `ui.review.panel.close` | Close panel | ai: never | Esc | 02 |

## ui — Topics & topic tree

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `ui.topics.filter.set` | Filter topics | ai: never | | 03, 04 |
| `ui.topics.materialFilter.set` | Show topics by material | ai: never | | 03 |
| `ui.topics.sort.set` | Sort topics | ai: never | | 03 |
| `ui.topics.view.set` | Topics view | ai: never | | 03 |
| `ui.topicTree.node.set` | Expand/collapse topic | ai: never | | 03, 04 |

## ui — Document viewer

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `ui.doc.page.set` | Go to page | ai: never | ← / → | 04b |
| `ui.doc.zoom.set` | Zoom | ai: never | ⌘+ / ⌘− | 04b |
| `ui.doc.search.set` | Find in document | ai: never | ⌘F | 04b |
| `ui.doc.highlights.set` | Show or hide highlights panel | ai: never | | 04b |

## ui — Decks

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `ui.decks.filter.set` | Filter decks | ai: never | | 05 |

## ui — Browse

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `ui.browse.query.set` | Set card query | ai: never | | 06 |
| `ui.browse.filter.add` | Add filter | ai: never | | 06 |
| `ui.browse.filter.remove` | Remove filter | ai: never | | 06 |
| `ui.browse.filter.clear` | Clear filters | ai: never | | 06 (E3) |
| `ui.browse.sort.set` | Sort cards | ai: never | | 06 |
| `ui.browse.columns.set` | Choose columns | ai: never | | 06 |
| `ui.browse.selection.set` | Select cards | ai: never | Space | 06 |
| `ui.browse.selection.all` | Select all | ai: never | ⌘A | 06 |
| `ui.browse.selection.clear` | Clear selection | ai: never | Esc | 06 |
| `ui.browse.active.set` | Show card in editor | ai: never | ↑ / ↓ | 06 |
| `ui.browse.editor.set` | Show or hide card editor | ai: never | | 06 |
| `ui.browse.editor.resize` | Resize card editor | ai: never | | 06 |
| `ui.browse.editor.maximize` | Card editor full screen | ai: never | | 06 |

## ui — Stats

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `ui.stats.range.set` | Stats range | ai: never | | 07 |
| `ui.stats.scope.set` | Stats scope | ai: never | | 07 |

## ui — Ask AI

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `ui.chats.filter.set` | Filter chats | ai: never | | 09 |
| `ui.contextPicker.open` | Add context… | ai: never | | 09 |

## ui — Settings

| Command | Title | Properties | Keys | Screens |
|---|---|---|---|---|
| `ui.aiLog.filter.set` | Filter request log | ai: never | | 08c |
| `ui.shortcuts.filter.set` | Filter shortcuts | ai: never | | 08f |
| `ui.shortcutRecorder.open` | Record shortcut | ai: never | | 08f |

