# Looser card rules and MCP quick fixes

## Intent

An agent building a deck should be fast: no refusals over style, no rule discovered by hitting it, no reply that hides what a card holds. The checks on proposed cards assume a card is one question and one short answer. Note types with several fields and templates broke that assumption.

This is the first of three pieces. Bulk creation and media (one bulk tool, notes sent in the call or uploaded as a zip, images also by web address) come next, then card previews.

## Goals

- Only a broken note is refused.
- What an agent must know fits in what every client reads.
- An agent can see and find a card's images.

## Non-goals

- Bulk creation, media tools, previews, template snippets, a template reference.
- Changes to stored data or to the proposal review.
- The limits in the in-app assistant's task prompts (about 15 cards per answer, a card split into at most 3): looked at with bulk creation.

## Anti-goals

- Judging a card's style in code, by refusing or by advising. Today's models write good cards, and the user reviews them.
- Instructions that teach a model what it already knows.

## Approaches

- **Check only that a note works (picked).** Nothing stored, no interface. Quality rests on the agent and the user's review.
- **Advise on style in the reply.** Turned down by the owner: the same rules made for older models, only quieter.
- **Refuse unless the agent overrides with a reason.** Needs a synced field and review UI, for rules today's models rarely need.

## Design

Points marked *(my call)* weren't discussed.

### Checks on `note.create` and `note.update`

| Check | Now | Then |
|---|---|---|
| The note makes no card | refused | refused |
| A cloze isn't closed, or is in a note that isn't a cloze | refused | refused |
| Answer over 15 words, answer is a list, question gives the answer | refused | removed |
| Nearly the same as another note | refused | removed (owner's decision) |

- A refusal names its card when there is one (the template's name, or `c1`, `c2` for a cloze), and lists every problem found. A note that makes no card because its only deletion isn't closed is told that.
- Cloze syntax inside code (`` `{{c1::answer}}` ``, a code block) is text about cloze, not a deletion, and is never refused. "Isn't closed" is said only of a field shown through the cloze filter.
- An edit is refused only for a problem it brings. One that was already in the field doesn't count again because the edit adds a card.
- What only served the removed checks goes too (`RenderedCard.clozes`). `similarity.ts` stays: the assistant's digests use it.
- The in-app assistant follows the same rules *(my call)*: it shares the checks and the wording.

### Retries

A change repeated with its `retryId`, while its proposal is pending, returns the item it proposed the first time and that item's own ids and counts, whether or not the call names the proposal. This holds for every proposed change, bulk ones included.

Today the repeat is run again before it's recognised, so its reply describes the new run: a note that isn't in the proposal, a query's matches as they are now, or a refusal as its own duplicate. The id is looked up first instead, and the reply is made from the stored item, with nothing new stored. A dry run always checks, whatever its `retryId`.

### Instructions

- The MCP instructions are about 4,550 characters, and a client was seen cutting them near 4,096. They go under 3,800, with what gets a call refused first. The card rules are only 887 of them, so the rest is cut too: general coaching goes ("read the reason, fix the call and try again"), and paging, stats and search details move to the descriptions of the tools they concern. That tools are the only way to the library stays: it comes from a real incident. A long account name or email is shortened. A test holds the limit.
- The eight card rules go. In their place, one sentence, still headed "The card rules", which the assistant's tasks refer to: write each card so it tests one thing and has one right answer, and follow the user's wishes and the deck's style over any habit. What stays is what a model can't know: how Keiko writes math, cloze, fields, tags and images.
- "Don't write HTML" becomes: Markdown in Markdown fields; HTML in templates and in fields of format `html`; an image is `![](name)` in the first (`![](<my name.svg>)` with a space) and `<img src="name">` in the second.
- A deletion ends at its first `}}`, so LaTeX such as `x^{2}}` cuts it short without an error. The instructions say to put a space between the braces.
- `note_create` and `note_update` say in their own descriptions what is refused. `dryRun` says that it runs the same checks.

### Reading cards

- Wherever the AI reads a card's face, it shows `[image: name]`, `[sound: name]`, and `[drawing]` before an inline SVG's own text. An image on the web shows its address, shortened; one held in the text itself (`data:`) is `[image]`.
- These marks are only in what the AI reads: never on cards, in the web app (a chat's title is made from a card's front too), in sorting or in exports.
- `card_search` with `fields` returns the source as written, as its description already says. Sorting and grouping by a field keep reading its text. The cut at 200 characters a field goes for MCP, whose replies already have a limit of their own; the in-app assistant keeps it, as the user pays for what it reads.
- What a template adds above the answer line is shown apart from the answer. Today the AI never sees it.

### Finding images

- Plain words also search the names of the files a note's fields use (owner's decision): "france" finds a card whose only trace of it is `ug-flag-france.svg`. Files named only by a template or its styling don't count: they'd match every card of the type.
- Each name is matched apart from the text, so `re:Paris$` and phrases work as before. A word is looked for in the name without its extension, or can be the whole name: "svg" doesn't find every drawing. Sounds keep matching as they do now, extension included. The search description, repeated in 13 places in the tool list, gains a few words only.
- It's one search everywhere: Browse, global search, custom sessions and bulk changes given a query.
- `Front:value` and `field:Front:value` match the field's text or the name of a file in it. A field holding only a file isn't empty: `Front:_*` finds it, and `Front:` doesn't.
- `field:Flag:value` searches a note field whose name is also a search key, and the `flag:` error mentions it. `field:` followed by a single value, or by `re:` or `nc:`, still searches a field called "Field".

### Note types

- `noteType.create` takes `colors` and `autoplay`, as `noteType.update` does. Both say what `paper`, `text` and `drawings` do.

## Tests

Through the bus or the MCP tools:

1. Notes the old rules refused are proposed: a long supporting note, an answer that's a list, a question that holds its answer (San Marino), and a twin of an existing note.
2. Cloze syntax inside code is proposed, in a Basic note and in a cloze note's Back Extra; a lone unclosed cloze is refused, saying so.
3. A retried `note_create`, with and without its proposal, returns the first note's id and adds nothing; a retried bulk change reports what it stored, after the library changed.
4. An image-only front: its mark, its source in `fields`, and no mark in the title of a chat about it.
5. A template's text above the answer line reaches the AI.
6. Search: a plain word of a file name, `field:Flag:`, `Front:_*`, `Front:dog` on a field with "dog" and an image, `re:…$` on text beside an image, and "svg" finding nothing.
7. The instructions stay under the limit with a long account name.

One existing test changes, because it asserts the old rule: `agent.test.ts` expects a long answer to be refused, then corrected. It will use an unclosed cloze instead.

## Docs

`docs/commands/proposal.md`, `note.md` and `queries.md`. `docs/architecture/ai.md` (section 10, the card rules and "Checked before it's proposed") also becomes wrong, and changing it needs the owner's agreement.

## Release

Changesets: one for `@keiko/app` (users notice that searches match file names and that proposals are no longer held to the old rules), and one for the packages touched.

## Left to the builder

The exact wording of the instructions, and where the marks are made.
