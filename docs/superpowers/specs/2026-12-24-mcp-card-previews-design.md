# Card previews over MCP

Third of three pieces that make deck building fast for AI agents, after looser card rules and bulk notes with images.

## Why

An agent that writes a note type can't see its cards. It reads their text, so a map drawn off the card, black lines on a dark background or a tag Keiko removes reach the user first. In the session that started this work, the agent rebuilt Keiko's rendering in its own browser and asked the user to look at two cards.

## Goals

- An agent sees front and back, light and dark, at phone width, before the user accepts anything.
- What it sees is what Keiko draws: the same components, styles, fonts and default themes.
- Problems a program can find are told in words, in the answer to the change that brings them, so an agent needs no extra call and a client that can't open a page (the phone app) learns them too.
- An image a template shows, such as a blank map, can be sent like any other.

Not goals: pictures drawn by the server, which would need a browser there (possible later over the same page); type-in answers, sound and review buttons in the preview; the user's own theme, card font and text size, which stay on their devices; snippets shared between templates, since a shared image does that job.

## Approaches

- **A, chosen: a page of the web app behind a short-lived link.** The server sends the cards' data, the app draws them. Nothing to keep in step with the app, nothing new to run. The agent needs a browser to look.
- **B: a page rendered by the server.** Works without JavaScript, but the themes, fonts and styles live in the web app and would be copied.
- **C: a picture from the server.** Works in every client, but the server would run Chromium.

It ships as two pull requests: problems and previews, then images in templates, which change what a proposal stores.

## What an agent sees

**Problems in the answers of the write tools.** `noteType_create`, `noteType_update`, `noteType_template_add`, `note_create`, `note_update` and `note_batch_write`, `dryRun` included, add `problems` when the cards they make or change have some: what is wrong, on which template, how many cards, and up to 5 note ids. They never refuse anything.

- A front that draws nothing, or a back that draws the same as its front.
- A Markdown field inside an attribute (`d="{{Path}}"`), which breaks it: the field needs the format `html`.
- Tags and attributes Keiko removes, by name, and an `id`, which Keiko renames, so CSS can't reach it.
- A library image named by `url()`, which doesn't draw: `<img>` does.

What a card draws is compared as sanitised HTML, never as text: a map that only highlights a region reads the same on both sides.

**`card_preview`** takes `proposalId`, `deckId` (with its subdecks) or `noteIds`; `noteIds` also picks among a proposal's notes. It answers with:

- **`cards`**: at most 6, each with its note id, template, and the text of its front and back, shortened. When none are named: for each template the first card, then the longest, then one with a problem.
- **`pages`**: finished links, good for 15 minutes, each showing 2 cards, with a command that takes a picture of one from a shell. An agent without a browser relies on `cards` and `problems`, and can give the user the link.
- **`problems`**, as above, over the cards read, and how many were read: 5,000 at most.

A proposal's cards are those it creates, those of the notes it changes, and those of the note types it changes. A deck that is only proposed is refused, saying to pass the `proposalId`.

**The template reference** goes in `noteType_create`'s description, in about 15 lines: fields and conditions, `{{FrontSide}}`, hints, a field inside an attribute, inline SVG, the dark mode class, the colour settings, how to show an image, what is removed. `noteType_update` and `noteType_template_add` point to it. No tool of its own: an agent wouldn't know to call it.

## The page

`/preview#<token>`, outside the app's router like the connect page: no sign-in, and no library opened on the device.

- Each card is a block: its note type and template, then front and back side by side, in light and in dark, laid out as the review screen does on a phone 390 pixels wide. Two cards to a page keep a picture of it readable.
- A note type's `@media` and `vw` follow the window rather than the 390 pixels. The template reference says so.
- The body gets `data-ready` once images and fonts are in, for a script to wait on.
- It reads the cards again at each load, the same ones: the link names notes and templates, not card ids, which change when a proposal is worked out again. After a correction, the same link shows the new state.
- Once the proposal is applied, the link shows the cards from the library. Once rejected or withdrawn, the page says so. An expired link says to ask for another.
- It is labelled as a preview and shows nothing about any account.

## How it works

- **A pending proposal's cards** are read inside its dry run, after the included items and before it is rolled back, as `proposal.get` works it out. The rows stored with each item aren't enough: an edited item has none, and a template added in the proposal gets a new id each time. Items that fail are told among the problems.
- **The page's data** comes from one public route, `POST /api/mcp/preview`, with the token in its body so no log records it. It answers with what the card component draws from, and the signed download addresses of the images those cards show, as the app gets them. The page turns them into object URLs as the app does.
- **The token** is signed for this purpose alone. It names the user, the client, the proposal or deck, and the notes and templates; it stops working when the client is disconnected.
- **Each load takes from the user's MCP rate limit**, and doesn't look for problems again.
- **The link is built from the web app's address** (`APP_URL`), not the API's.

## Images in templates

The second pull request. `noteType.create` and `noteType.update` take `files`, as notes do: Keiko's own parameter, which no agent sees. `noteType_create` and `noteType_update` take `images` by web address over MCP, and an upload may bring a file only a template names, which gets an item of its own. Leaving notes out leaves the image. Under a name the library has for another file, the image gets a new name, which the answer tells, and the templates follow, as a note's fields do. They keep their picture when the call is about something else: another template, or a note that uses the same name.

## Safety

- Whoever has the link can read the cards it names, for 15 minutes, and nothing else.
- The page draws another account's cards on Keiko's origin, where its reader may be signed in. Fields and templates go through the app's sanitising, and the page carries a Content-Security-Policy that runs no inline script, frame or form.
- Web images in a card still load, as they do in the app.

## Testing

Through the bus and the MCP endpoint: each problem found and not found (a highlighted map isn't one); a pending proposal with an added template, an edited item and one left out; a link's cards before and after a correction, applied, rejected, expired, for a disconnected client, and with a token made for uploads. The benchmark's 3,000 cards are measured by script, under a second, as the server answers no one else meanwhile. The page is checked by eye in both themes.
