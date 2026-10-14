# app · nav · ui

Interface-level commands. All `nav.*` and `ui.*` commands are **L** (local) and **H** (hidden from AI/MCP) unless noted. They exist so keyboard shortcuts and the ⌘P palette can reach every part of the interface.

## app

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `app.undo` | Undo | L H | ⌘Z (Review: also Backspace) | all (02 "Undo last grade") |
| `app.redo` | Redo | L H | ⌘⇧Z | all |

## nav

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `nav.home.open` | Go to Home | L H | ⌘1 | sidebar |
| `nav.decks.open` | Go to Decks | L H | ⌘2 | sidebar |
| `nav.deck.open` | Open deck | L H | | 01, 05, 04 |
| `nav.topics.open` | Go to Topics | L H | ⌘3 | sidebar |
| `nav.topic.open` | Open topic | L H | | 01, 03, 04, 07, 02 |
| `nav.material.open` | Open material | L H | | 02, 04, 04b |
| `nav.browse.open` | Go to Browse | L H | ⌘4 | sidebar, 04, 05, 06 |
| `nav.stats.open` | Go to Stats | L H | ⌘5 | sidebar, 01 |
| `nav.more.open` | Go to More | L H | | tab bar (phone) |
| `nav.ai.open` | Go to Ask AI | L H | ⌘J | sidebar |
| `nav.aiLog.open` | Open AI request log | L H | | 08b |
| `nav.settings.open` | Open Settings (a section) | L H | ⌘, | sidebar, 08 |
| `nav.back` | Go back | L H | ⌘[ | all |

## ui — global

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `ui.search.open` | Search | L H | ⌘K | top bar |
| `ui.search.close` | Close search | L H | Esc | 11 |
| `ui.search.query.set` | Set search query | L H | | 11 |
| `ui.search.filter.set` | Filter search results | L H | Tab | 11 |
| `ui.search.result.open` | Open search result | L H | ↵ | 11 |
| `ui.palette.open` | Command palette | L H | ⌘P | everywhere |
| `ui.palette.close` | Close palette | L H | Esc | 12 |
| `ui.settingPreview.set` | Preview a setting | L H | | 12 (S4) |
| `ui.settingPreview.clear` | Stop previewing | L H | Esc | 12 |
| `ui.sidePanel.set` | Show or hide side panel | L H | ⌘\ | 04, 04b (tree), 09 (chat list) |
| `ui.pageFilter.focus` | Focus page filter | L H | / | 03, 04, 05, 06, 08c, 09 |
| `ui.cardEditor.open` | Edit card | L H | ⌘E | 02, 06 |
| `ui.cardEditor.close` | Close card editor | L H | Esc | 06 |
| `ui.newCard.open` | New card… | L H | ⌘N | top bar, 04b |
| `ui.newTopic.open` | New topic… | L H | | top bar |
| `ui.newDeck.open` | New deck… | L H | | top bar |
| `ui.import.open` | Import… | L H | | 08h, 05, 01, More |
| `ui.editor.preview.set` | Set field preview | L H | ⌘⇧P | 06, 10a, 04 |

## ui — Home

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `ui.home.deckSort.set` | Sort decks | L H | | 01 |

## ui — Review

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `ui.profileEditor.open` | Edit profile | L H | | 08g, palette |
| `ui.recoveryKey.replace` | New recovery key | L H | | 08g, palette |
| `ui.presetEditor.open` | Edit preset | L H | | 05, palette |
| `ui.review.panel.set` | Show or hide review panel | L H | E / R | 02 |
| `ui.review.panel.close` | Close panel | L H | Esc | 02 |

## ui — Topics & topic tree

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `ui.topics.filter.set` | Filter topics | L H | | 03, 04 |
| `ui.topics.materialFilter.set` | Show topics by material | L H | | 03 |
| `ui.topics.sort.set` | Sort topics | L H | | 03 |
| `ui.topics.view.set` | Topics view | L H | | 03 |
| `ui.topicTree.node.set` | Expand/collapse topic | L H | | 03, 04 |

## ui — Document viewer

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `ui.doc.page.set` | Go to page | L H | ← / → | 04b |
| `ui.doc.zoom.set` | Zoom | L H | ⌘+ / ⌘− | 04b |
| `ui.doc.search.set` | Find in document | L H | ⌘F | 04b |
| `ui.doc.highlights.set` | Show or hide highlights panel | L H | | 04b |

## ui — Decks

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `ui.decks.filter.set` | Filter decks | L H | | 05 |

## ui — Browse

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `ui.browse.query.set` | Set card query | L H | | 06 |
| `ui.browse.filter.add` | Add filter | L H | | 06 |
| `ui.browse.filter.remove` | Remove filter | L H | | 06 |
| `ui.browse.filter.clear` | Clear filters | L H | | 06 (E3) |
| `ui.browse.sort.set` | Sort cards | L H | | 06 |
| `ui.browse.columns.set` | Choose columns | L H | | 06 |
| `ui.browse.selection.set` | Select cards | L H | Space | 06 |
| `ui.browse.selection.all` | Select all | L H | ⌘A | 06 |
| `ui.browse.selection.clear` | Clear selection | L H | Esc | 06 |
| `ui.browse.active.set` | Show card in editor | L H | ↑ / ↓ | 06 |
| `ui.browse.editor.set` | Show or hide card editor | L H | | 06 |
| `ui.browse.editor.resize` | Resize card editor | L H | | 06 |
| `ui.browse.editor.maximize` | Card editor full screen | L H | | 06 |

## ui — Stats

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `ui.stats.range.set` | Stats range | L H | | 07 |
| `ui.stats.scope.set` | Stats scope | L H | | 07 |

## ui — Ask AI

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `ui.chats.filter.set` | Filter chats | L H | | 09 |
| `ui.contextPicker.open` | Add context… | L H | | 09 |

## ui — Settings

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `ui.aiLog.filter.set` | Filter request log | L H | | 08c |
| `ui.shortcuts.filter.set` | Filter shortcuts | L H | | 08f |
| `ui.shortcutRecorder.open` | Record shortcut | L H | | 08f |

## ui — Sync

| Command | Title | Flags | Keys | Screens |
|---|---|---|---|---|
| `ui.syncSummary.open` | View synced changes | L H | | toast, Y2 |
