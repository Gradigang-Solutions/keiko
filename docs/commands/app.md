# app · nav · ui

Interface-level commands. All `nav.*` and `ui.*` commands are **L** (local) and **H** (hidden from AI/MCP) unless noted. They exist so keyboard shortcuts and the ⌘P palette can reach every part of the interface.

## app

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `app.undo` | Undo | — | `{ undoneId: string }` | L H | ⌘Z | all (02 "Undo last grade") |
| `app.redo` | Redo | — | `{ redoneId: string }` | L H | ⌘⇧Z | all |

## nav

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `nav.home.open` | Go to Home | — | — | L H | ⌘1 | sidebar |
| `nav.decks.open` | Go to Decks | — | — | L H | ⌘2 | sidebar |
| `nav.deck.open` | Open deck | `{ deckId }` | — | L H | | 01, 05, 04 |
| `nav.topics.open` | Go to Topics | — | — | L H | ⌘3 | sidebar |
| `nav.topic.open` | Open topic | `{ topicId }` | — | L H | | 01, 03, 04, 07, 02 |
| `nav.material.open` | Open material | `{ materialId, page?: number, highlightId? }` | — | L H | | 02, 04, 04b |
| `nav.browse.open` | Go to Browse | `{ query?: string, cardId? }` | — | L H | ⌘4 | sidebar, 04, 05, 06 |
| `nav.stats.open` | Go to Stats | `{ section?: 'forecast' \| 'retention' \| 'history' \| 'decks' \| 'topics' }` | — | L H | ⌘5 | sidebar, 01 |
| `nav.ai.open` | Go to Ask AI | `{ chatId? }` | — | L H | ⌘J | sidebar |
| `nav.aiLog.open` | Open AI request log | `{ requestId? }` | — | L H | | 08b |
| `nav.settings.open` | Open Settings | `{ section?: 'general' \| 'review' \| 'ai' \| 'appearance' \| 'shortcuts' \| 'sync' \| 'import' }` | — | L H | ⌘, | sidebar, 08 |
| `nav.back` | Go back | — | — | L H | ⌘[ | all |

## ui — global

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `ui.search.open` | Search | `{ query?: string }` | — | L H | ⌘K | top bar |
| `ui.search.close` | Close search | — | — | L H | Esc | 11 |
| `ui.search.query.set` | Set search query | `{ query: string }` | — | L H | | 11 |
| `ui.search.filter.set` | Filter search results | `{ filter: 'all' \| 'cards' \| 'topics' \| 'decks' }` | — | L H | Tab | 11 |
| `ui.search.result.open` | Open search result | `{ kind: 'card' \| 'topic' \| 'deck', id }` | — | L H | ↵ | 11 |
| `ui.palette.open` | Command palette | `{ query?: string }` | — | L H | ⌘P | everywhere |
| `ui.palette.close` | Close palette | — | — | L H | Esc | 12 |
| `ui.settingPreview.set` | Preview a setting | `{ commandId, value: unknown }` | — | L H | | 12 (S4) |
| `ui.settingPreview.clear` | Stop previewing | — | — | L H | Esc | 12 |
| `ui.sidePanel.toggle` | Toggle side panel | — | — | L H | ⌘\ | 04 (tree), 09 (chat list) |
| `ui.pageFilter.focus` | Focus page filter | — | — | L H | / | 03, 04, 05, 06, 08c, 09 |
| `ui.cardEditor.open` | Edit card | `{ cardId }` | — | L H | ⌘E | 02, 06 |
| `ui.cardEditor.close` | Close card editor | — | — | L H | Esc | 06 |
| `ui.newCard.open` | New card… | `{ deckId?, tags?: string[], front?: string }` | — | L H | ⌘N | top bar, 04b |
| `ui.newTopic.open` | New topic… | `{ parentId? }` | — | L H | | top bar |
| `ui.newDeck.open` | New deck… | `{ parentId? }` | — | L H | | top bar |
| `ui.editor.preview.set` | Set field preview | `{ field: 'front' \| 'back' \| 'summary', mode: 'write' \| 'split' \| 'preview' }` | — | L H | ⌘⇧P | 06, 10a, 04 |

## ui — Home

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `ui.home.deckSort.set` | Sort decks | `{ by: 'due' \| 'name' \| 'lastStudied' \| 'maturity' }` | — | L H | | 01 |

## ui — Review

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `ui.review.panel.toggle` | Toggle review panel | `{ panel: 'explain' \| 'material' }` | — | L H | E / R | 02 |
| `ui.review.panel.close` | Close panel | — | — | L H | Esc | 02 |

## ui — Topics & topic tree

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `ui.topics.filter.set` | Filter topics | `{ query: string }` | — | L H | | 03, 04 |
| `ui.topics.materialFilter.set` | Show topics by material | `{ value: 'all' \| 'with' \| 'without' }` | — | L H | | 03 |
| `ui.topics.sort.set` | Sort topics | `{ by: 'mastery' \| 'name' \| 'cards' \| 'recent' }` | — | L H | | 03 |
| `ui.topics.view.set` | Topics view | `{ view: 'grid' \| 'list' }` | — | L H | | 03 |
| `ui.topicTree.node.toggle` | Expand/collapse topic | `{ topicId }` | — | L H | ← / → | 03, 04 |

## ui — Document viewer

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `ui.doc.page.set` | Go to page | `{ page: number }` | — | L H | ← / → | 04b |
| `ui.doc.zoom.set` | Zoom | `{ zoom: number }` (0.5–3) | — | L H | ⌘+ / ⌘− | 04b |
| `ui.doc.search.set` | Find in document | `{ query: string }` | — | L H | ⌘F | 04b |
| `ui.doc.highlights.toggle` | Toggle highlights panel | — | — | L H | | 04b |

## ui — Decks

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `ui.decks.filter.set` | Filter decks | `{ query: string }` | — | L H | | 05 |

## ui — Browse

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `ui.browse.query.set` | Set card query | `{ query: string }` | — | L H | | 06 |
| `ui.browse.filter.add` | Add filter | `{ field: 'deck' \| 'tag' \| 'status' \| 'due' \| 'flag', value: string }` | — | L H | | 06 |
| `ui.browse.filter.remove` | Remove filter | `{ field }` | — | L H | | 06 |
| `ui.browse.filter.clear` | Clear filters | — | — | L H | | 06 (E3) |
| `ui.browse.sort.set` | Sort cards | `{ column: string, direction: 'asc' \| 'desc' }` | — | L H | | 06 |
| `ui.browse.columns.set` | Choose columns | `{ columns: string[] }` | — | L H | | 06 |
| `ui.browse.selection.set` | Select cards | `{ cardIds: string[] }` | — | L H | Space | 06 |
| `ui.browse.selection.all` | Select all | — | — | L H | ⌘A | 06 |
| `ui.browse.selection.clear` | Clear selection | — | — | L H | Esc | 06 |
| `ui.browse.active.set` | Show card in editor | `{ cardId }` | — | L H | ↑ / ↓ | 06 |
| `ui.browse.editor.toggle` | Toggle card editor | — | — | L H | | 06 |
| `ui.browse.editor.resize` | Resize card editor | `{ width: number }` (360 – 60% of window) | — | L H | | 06 |
| `ui.browse.editor.maximize` | Card editor full screen | — | — | L H | | 06 |

## ui — Stats

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `ui.stats.range.set` | Stats range | `{ range: '1m' \| '3m' \| '1y' \| 'all' }` | — | L H | | 07 |
| `ui.stats.scope.set` | Stats scope | `{ deckId?: string, topicId?: string }` | — | L H | | 07 |

## ui — Ask AI

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `ui.chats.filter.set` | Filter chats | `{ query: string }` | — | L H | | 09 |
| `ui.contextPicker.open` | Add context… | `{ chatId }` | — | L H | | 09 |

## ui — Settings

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `ui.aiLog.filter.set` | Filter request log | `{ query?: string, feature?: string, model?: string, range?: '7d' \| 'month' \| '3m' \| 'all' }` | — | L H | | 08c |
| `ui.shortcuts.filter.set` | Filter shortcuts | `{ query: string }` | — | L H | | 08f |
| `ui.shortcutRecorder.open` | Record shortcut | `{ commandId }` | — | L H | | 08f |

## ui — Sync

| Command | Title | Params | Returns | Flags | Keys | Screens |
|---|---|---|---|---|---|---|
| `ui.syncSummary.open` | View synced changes | `{ syncId? }` | — | L H | | toast, Y2 |
