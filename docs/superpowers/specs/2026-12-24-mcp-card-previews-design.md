# Card previews over MCP

Third of three pieces that make deck building fast for AI agents, after looser card rules and bulk notes with images.

## Why

An agent that writes a note type can't see its cards. It reads their text, so a map drawn off the card, black lines on a dark background or a tag Keiko removes reach the user first. In the session that started this work, the agent rebuilt Keiko's rendering in its own browser and asked the user to look at two cards.

## Goals

- An agent sees front and back, light and dark, at phone width, before the user accepts anything.
- What it sees is what Keiko draws: the same component, styles, fonts and themes.
- Problems a program can find are told in words, so clients that can't open a page (the phone app) get them too.
- An image a template shows, such as a blank map, can be sent like any other.

Not goals: pictures drawn by the server, which would need a browser there (it can be added later over the same page); type-in answers, sound and review buttons in the preview; snippets shared between templates, since a shared image does that job.

## Approaches

- **A, chosen: a page of the web app behind a short-lived link.** The server sends the cards' data, the app draws them. Nothing to keep in step with the app, nothing new to run. The agent needs a browser to look.
- **B: a page rendered by the server.** Works without JavaScript, but the themes, fonts and styles live in the web app and would be copied.
- **C: a picture from the server.** Works in every client, but the server would run Chromium.

## What an agent sees

**`card_preview`** takes one of `proposalId`, `deckId` (with its subdecks) or `cardIds` (up to 20). With a `proposalId`, `cardIds` picks among the proposal's cards. It answers with:

- **`url`**, good for 15 minutes, and how to take a picture of it from a shell.
- **`cards`**, those the page shows, at most 20, each with its id, note type, template, and the text of its front and back. Chosen when not named: for each template, the first card, the one with the longest text and one with a problem, so 1,000 notes are judged on a handful of cards.
- **`problems`**, over every card of the proposal or deck, grouped: what is wrong, how many cards have it, and up to 5 of their ids.

**Problems found:**

- a front with nothing on it, or a back that adds nothing to its front
- an image or sound that is neither sent nor in the library
- a template naming a field its note type doesn't have
- tags, attributes or styles Keiko removes from a template or its CSS, by name

The first two are read from every card without drawing it. The last two are read once per template. None refuses anything.

**The template reference**, a tool of its own (`template_guide`), says what templates can use: fields and conditions, `{{FrontSide}}`, hints, a field inside an attribute, inline SVG, the dark mode class, the colour settings, how to show an image, and what is removed. It is short, and every example in it is checked by a test that renders it.

## The page

`/preview#<token>`, outside the app's router like the connect page: no sign-in, and no library opened on the device. The token sits after the `#`, so it stays out of server logs and referrers.

- One block per card: its note type and template, then front and back side by side, in light and in dark, each 390 pixels wide. Everything shows at once, so one full-page picture has it all.
- `?theme=dark`, `?width=600` and `?card=<id>` narrow it, for a closer look at one.
- The body gets `data-ready` once the images and fonts are in, for a script to wait on.
- It reads the cards again at each load: after a correction, the same link shows the new state.
- An expired link says so, and to ask for another.

## How it works

- **The cards of a pending proposal** come from the rows its dry run already keeps in each item, laid over the library's: notes, cards, note types, decks and media. Items the user left out are skipped. Nothing is written.
- **The link's data** comes from two public routes under `/mcp/preview/<token>`: the cards as the app's card component takes them, and an image by its hash, only one those cards show. The token is signed for this purpose alone, names the user, the client and what to show, and stops working when the client is disconnected.
- **Images** are sent with headers that keep an SVG from running script when opened by itself.
- **The tool and the routes** run on the user's library as every MCP call does, with its rate limit. A page load counts as one call.

## Images in templates

An image counts as used when a template or the CSS of a note type in the batch names it, not only a field. It travels with the first note of that type. Under a name the library already uses for another file, it can't be renamed as a note's can, since the template would still name the old one: the batch is refused, saying to pick another name in both places.

## Safety

- Whoever has the link can read the cards it names, for 15 minutes, and nothing else.
- Fields and templates go through the same sanitising as in the app.

## Testing

Through the bus and the MCP endpoint: a pending proposal's cards with a proposed note type and images, each problem found, what the link gives and refuses (expired, disconnected, another purpose, an image it doesn't show), an image only a template names. The benchmark's 3,000 cards must be read in under a second, as the server answers no one else meanwhile. The page is checked by eye, in both themes, with the original flags and maps deck.
