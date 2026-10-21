# app · nav · ui

Interface-level commands. All `nav.*` and `ui.*` commands write nothing on the device (they hand their action to the interface) and are `ai: never` unless noted. They exist so keyboard shortcuts and the ⌘P palette can reach every part of the interface.

## app

| Command | Title | Properties | Keys |
|---|---|---|---|
| `app.undo` | Undo | ai: never | ⌘Z (Review: also Backspace) |
| `app.redo` | Redo | ai: never | ⌘⇧Z |

Notes:
- Undo and redo say which command they took back or did again (its id, with the run's): the interface names it in a toast, with the other one as its action.
- An undo asked for leaves a step made more than 10 minutes ago: it says which step that is and when it was made, and that it can't be undone. `app.undo` naming the step still takes it back however old it is (no screen offers it while Settings → History is out for rework). A screen's scoped Undo isn't held back: it only reaches that screen's steps.
- A step whose rows were changed since (another device's edit a sync brought, a change that leaves no step) isn't undone or redone: writing it back would overwrite the newer change. It leaves the history, and the undo says so. What a row only follows from another isn't a change to it: a card whose note was retagged since still undoes, and keeps its note's tags.
- An interface may run its commands with an undo scope and undo with that scope: then only its own steps go back. Review's Undo takes back the session's grades and the actions taken from its menus (flag, bury, suspend, reset, due date), never a change made elsewhere; on a revealed card it hides the answer first (`review.answer.hide`).

## nav

| Command | Title | Properties | Keys |
|---|---|---|---|
| `nav.home.open` | Go to Home | ai: never | ⌘1 |
| `nav.decks.open` | Go to Decks | ai: never | ⌘2 |
| `nav.deck.open` | Open deck | ai: never | |
| `nav.topics.open` | Go to Topics | ai: never | ⌘3 |
| `nav.topic.open` | Open topic | ai: never | |
| `nav.material.open` | Open material | ai: never | |
| `nav.noteType.open` | Open note type | ai: never | |
| `nav.browse.open` | Go to Browse | ai: never | ⌘4 |
| `nav.stats.open` | Go to Stats | ai: never | ⌘5 |
| `nav.more.open` | Go to More | ai: never | |
| `nav.ai.open` | Go to Ask AI | ai: never | ⌘J |
| `nav.aiLog.open` | Open AI request log | ai: never | |
| `nav.settings.open` | Open Settings (a section) | ai: never | ⌘, |
| `nav.back` | Go back | ai: never | ⌘[ |

## ui - global

| Command | Title | Properties | Keys |
|---|---|---|---|
| `ui.search.open` | Search | ai: never | ⌘K |
| `ui.search.close` | Close search | ai: never | Esc |
| `ui.search.query.set` | Set search query | ai: never | |
| `ui.search.filter.set` | Filter search results | ai: never | Tab |
| `ui.search.result.open` | Open search result | ai: never | ↵ |
| `ui.search.askAi` | Ask AI about the search | ai: never | ⌘↵ |
| `ui.palette.open` | Command palette | ai: never | ⌘P |
| `ui.palette.close` | Close palette | ai: never | Esc |
| `ui.palette.askAi` | Ask AI from the palette | ai: never | ⌘↵ |
| `ui.settingPreview.set` | Preview a setting | ai: never | |
| `ui.settingPreview.clear` | Stop previewing | ai: never | Esc |
| `ui.sidebar.set` | Expand or collapse sidebar | ai: never | ⌘B |
| `ui.sidePanel.set` | Show or hide side panel | ai: never | ⌘\ |
| `ui.sidePanel.resize` | Resize side panel | ai: never | |
| `ui.pageFilter.focus` | Focus page filter | ai: never | / |
| `ui.cardEditor.open` | Edit card | ai: never | ⌘E |
| `ui.cardEditor.close` | Close card editor | ai: never | Esc |
| `ui.newCard.open` | New card… | ai: never | ⌘N |
| `ui.newTopic.open` | New topic… | ai: never | |
| `ui.pendingChanges.open` | Review pending changes | ai: never | |
| `ui.newDeck.open` | New deck… | ai: never | |
| `ui.import.open` | Import… | ai: never | |
| `ui.export.open` | Export… | ai: never | |
| `ui.editor.preview.set` | Set field preview | ai: never | ⌘⇧P |

## ui - Home

| Command | Title | Properties | Keys |
|---|---|---|---|
| `ui.home.deckSort.set` | Sort decks | ai: never | |

## ui - Review

| Command | Title | Properties | Keys |
|---|---|---|---|
| `ui.profileEditor.open` | Edit profile | ai: never | |
| `ui.recoveryKey.replace` | New recovery key | ai: never | |
| `ui.presetEditor.open` | Edit preset | ai: never | |
| `ui.review.panel.set` | Show or hide review panel | ai: never | R |
| `ui.review.panel.close` | Close panel | ai: never | Esc |

## ui - Topics & topic tree

| Command | Title | Properties | Keys |
|---|---|---|---|
| `ui.topics.filter.set` | Filter topics | ai: never | |
| `ui.topics.materialFilter.set` | Show topics by material | ai: never | |
| `ui.topics.sort.set` | Sort topics | ai: never | |
| `ui.topics.view.set` | Topics view | ai: never | |
| `ui.topicTree.node.set` | Expand/collapse topic | ai: never | |

## ui - Document viewer

| Command | Title | Properties | Keys |
|---|---|---|---|
| `ui.doc.page.set` | Go to page | ai: never | ← / → |
| `ui.doc.zoom.set` | Zoom | ai: never | ⌘+ / ⌘− |
| `ui.doc.search.set` | Find in document | ai: never | ⌘F |
| `ui.doc.highlights.set` | Show or hide highlights panel | ai: never | |

## ui - Decks

| Command | Title | Properties | Keys |
|---|---|---|---|
| `ui.decks.filter.set` | Filter decks | ai: never | |

## ui - Browse

| Command | Title | Properties | Keys |
|---|---|---|---|
| `ui.browse.query.set` | Set card query | ai: never | |
| `ui.browse.filter.add` | Add filter | ai: never | |
| `ui.browse.filter.remove` | Remove filter | ai: never | |
| `ui.browse.filter.clear` | Clear filters | ai: never | |
| `ui.browse.sort.set` | Sort cards | ai: never | |
| `ui.browse.columns.set` | Choose columns | ai: never | |
| `ui.browse.selection.set` | Select cards | ai: never | Space |
| `ui.browse.selection.all` | Select all | ai: never | ⌘A |
| `ui.browse.selection.clear` | Clear selection | ai: never | Esc |
| `ui.browse.active.set` | Show card in editor | ai: never | ↑ / ↓ |
| `ui.browse.editor.set` | Show or hide card editor | ai: never | |
| `ui.browse.editor.resize` | Resize card editor | ai: never | |
| `ui.browse.editor.maximize` | Card editor full screen | ai: never | |

## ui - Stats

| Command | Title | Properties | Keys |
|---|---|---|---|
| `ui.stats.range.set` | Stats range | ai: never | |
| `ui.stats.scope.set` | Stats scope | ai: never | |

## ui - Ask AI

| Command | Title | Properties | Keys |
|---|---|---|---|
| `ui.chats.filter.set` | Filter chats | ai: never | |
| `ui.contextPicker.open` | Add context… | ai: never | |

## ui - Settings

| Command | Title | Properties | Keys |
|---|---|---|---|
| `ui.aiLog.filter.set` | Filter request log | ai: never | |
| `ui.shortcuts.filter.set` | Filter shortcuts | ai: never | |
| `ui.shortcutRecorder.open` | Record shortcut | ai: never | |

