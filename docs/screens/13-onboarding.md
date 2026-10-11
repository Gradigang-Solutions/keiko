# 13 · Onboarding & empty states

First-run flow and what screens show before there's any data.

Mockups — desktop: [Welcome](../design/mockups/13-onboarding/desktop/O1-welcome.html) · [How to start](../design/mockups/13-onboarding/desktop/O2-how-to-start.html) · [AI tutor](../design/mockups/13-onboarding/desktop/O3-ai-tutor.html). Mobile: [Welcome](../design/mockups/13-onboarding/mobile/MO1-welcome.html) · [How to start](../design/mockups/13-onboarding/mobile/MO2-how-to-start.html).

---

## 1. Layout

Full-screen, no app shell. Header: Keiko logo left, step indicator right (pills + "Step N of 3"). Centred column, max 620 px. Footer row: secondary link left, actions right. Background: paper with a soft accent glow at the top.

## 2. Steps

| Step | Content | Actions |
|---|---|---|
| O1 Welcome | "Learn anything, and keep it." + one-line promise. Card with **Sign in with a passkey** (also creates an account with a passkey alone), then Continue with Google / GitHub / Discord / Pocket-ID (those configured on the server). No email or password sign-in (server.md §3.1). | "Use offline, without an account" · Terms · Privacy |
| O2 How to start | Three options (radio cards): **Import from Anki** (default; tags become topics; continues into the import flow, 15, which warns that due dates can move a little) · **Build a deck with AI** (needs a provider) · **Start empty**. | Back · Choose a file… |
| O3 AI tutor | Optional. What AI does (Explain, Build decks, Spot patterns); providers (Anthropic key field, OpenAI, On this device); keys stay on device; changes are previews. | Back · Skip for now · Finish |

## 3. Empty Home (E1)

"Welcome, Simon." + "You don't have any cards yet." Three action cards (Import from Anki — highlighted, Create a deck, Build with AI) and "How Keiko works" in three numbered steps.

## 4. Mobile

MO1: logo, headline, passkey and provider buttons, offline link. MO2: back + step pills, three options, "Choose a file…". ME1: large greeting, three action rows, "How Keiko works". (AI setup is skipped on mobile; available in Settings.)

## 5. Actions

`account.signIn`, `account.useOffline`, `import.run`, `ai.deck.draft`, `deck.create`, `ai.provider.connect`, `onboarding.skip`.

## 6. Open questions

1. ~~Import progress / result screen (how many decks, cards, topics created).~~ The import flow (15).
2. Sample deck for people with nothing to import?

## 7. Decisions log

- Import from Anki continues into the import flow (15), which warns that due dates can move a little.
- Sign-in is passkeys and Google / GitHub / Discord / Pocket-ID; no Apple, no email sign-in (server.md §3.1).
