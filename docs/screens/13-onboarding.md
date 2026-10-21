# 13 · Onboarding & empty states

First-run flow and what screens show before there's any data.

Mockups — desktop: [Welcome](../design/mockups/13-onboarding/desktop/O1-welcome.html) · [How to start](../design/mockups/13-onboarding/desktop/O2-how-to-start.html). Mobile: [Welcome](../design/mockups/13-onboarding/mobile/MO1-welcome.html) · [How to start](../design/mockups/13-onboarding/mobile/MO2-how-to-start.html).

---

## 1. Layout

Full-screen, no app shell. Header: Keiko logo left, step indicator right (pills + "Step N of 2"). Centred column, max 620 px. Footer row: secondary link left, actions right. Background: paper with a soft accent glow at the top.

## 2. Steps

| Step | Content | Actions |
|---|---|---|
| O1 Welcome | "Learn anything, and keep it." + one-line promise. Card with **Sign in with a passkey** (the browser's passkey dialog), then Continue with Google / GitHub / Discord (those set up on the server). Below: "New to Keiko? Create an account with a passkey" (an account with a passkey alone, signed in to at once; then its recovery key, shown once over the app: Copy, Download, and "I've saved my recovery key" before Continue, the only way to close it; then "What should we call you?": a name, Continue or Not now) · "Lost your passkey?" (the recovery key, then a new passkey, signed in to at once, and a new key shown the same way). No email or password sign-in (server.md §3.1). | "Use offline, without an account" · Terms · Privacy (when those pages exist) |
| O2 How to start | Three options (radio cards): **Import from Anki** (default; tags become topics; continues into the import flow, 15, which warns that due dates can move a little) · **Open a Keiko library** (a .keiko file: the library becomes it, an account's on the server too, its progress in a dialog; no word to type, as nothing is replaced) · **Start empty**. | Skip for now · Choose a file… (Start for Start empty) |

## 3. Empty Home (E1)

"Welcome, Simon." + "You don't have any cards yet." Three action cards (Import from Anki — highlighted, Create a deck, Build with AI while AI is on) and "How Keiko works" in three numbered steps.

## 4. Mobile

MO1: logo, headline, passkey and provider buttons, offline link. MO2: back + step pills, three options, "Choose a file…". ME1: large greeting, three action rows, "How Keiko works". AI is set up in Settings.

## 5. Actions

`account.signIn`, `account.useOffline`, `import.run`, `deck.create`, `onboarding.complete`, `onboarding.skip`.

## 6. Open questions

1. ~~Import progress / result screen (how many decks, cards, topics created).~~ The import flow (15).
2. Sample deck for people with nothing to import?

## 7. Decisions log

- Import from Anki continues into the import flow (15), which warns that due dates can move a little.
- Sign-in is passkeys and Google / GitHub / Discord; no Apple, no email sign-in (server.md §3.1).
- Each provider's button shows its mark in its own colours (GitHub's follows the theme) and takes a faint tint of that colour on hover; the buttons stay outlined, as in the mockup.
- The sign-in screen shows until the device has an account or chose to go without one; a device whose library belongs to an account, signed out, gets the same sign-in from the sidebar's account line.
- Signing in with a passkey is the button alone (no passkey autofill, which needs a sign-in field to show its suggestions); a new account with a passkey and recovery are links below, so the main path stays one button.
- Signing in records the account at once; the recovery key follows over the app and can't be dismissed until saved. While a passkey ceremony runs, the screen (and the sign-in dialog) can't be left, and "Use offline" is hidden.
- A passkey account starts with no name of its own ("Keiko"), so sign-up asks for one once the recovery key is saved, in the account's own library; Not now keeps "Keiko", and Settings renames it later.
- Signing in as another account (the sidebar's account menu → Add an account) opens that account's library, attaches the open library when it has no account, or makes a new library; several accounts stay signed in, at most twenty per browser (one more is refused: sign out of one first).
- Built (W8, 2026-10-13): How to start (O2, MO2) after signing in (once the first sync is done: an account's library may come with it) or Use offline, on a library with no decks and no import (signed in, a library that never synced shows "Opening…" while its first sync runs or is about to run on its own, then decides once for the session, so neither screen replaces the other while in use): Import from Anki (choosing a file opens the import flow on it) or Start empty; Skip for now. Either ends setup on this device (`onboarding.complete` / `onboarding.skip`, the device-only `general.onboarded`); a library that already has something counts as set up. "Step 2 of 2" until the AI tutor (O3) and "Build a deck with AI" come with `packages/ai`.
- Built (M3b · F3, 2026-10-14): in a browser without WebAuthn, the passkey sign-in, "Create an account with a passkey" and "Lost your passkey?" (recovery saves a new passkey) are hidden, here and when an action asks to sign in again; providers and "Use offline" remain.
- The language chosen during onboarding stays on this device (milestone 6, step 2, 2026-10-15): another device follows its own languages until one is chosen there.
- When How to start shows after signing in (2026-10-16, owner's report: on a new device it showed, then vanished as the first sync brought the account's library): a library that never synced first asks the server whether the account holds anything, the loading screen showing meanwhile. An empty account gets How to start at once; one with data never does: the app waits for the first sync to bring it, or shows (empty, filling in) when that sync can't run. Offline, with no answer, How to start shows. What was decided for the library under the sign-in page is decided again once it's the account's.
- Changed (2026-10-17, owner's note): How to start offers **Open a Keiko library** (.keiko), between Import from Anki and Start empty: a new browser, a restored export or a shared copy opened it only through Settings' Danger zone, typing `replace` though nothing was there to replace.
- Changed (2026-10-17, owner's note): starting, and switching libraries, show one splash throughout (a spinner and "Opening Keiko", on the page's colour): the page draws it before the app loads, from the theme and words the app last used; the app draws the same while the library opens and over the first screen until its reads have answered (1.5 s at most); a switch covers the app with it before reloading. The screen flickered between blank frames, the system's theme, the splash and a half-drawn first screen.
- Built (A6a, 2026-10-18): the empty Home's Build with AI, while AI is on. How to start's Build a deck with AI comes with the AI tutor (O3, A6b), which connects the provider it needs.
- Built (A6b, 2026-10-18): the AI tutor (O3), step 3 of 3 on a wide screen (phones keep 2 steps and have no AI option): what AI does, Anthropic and OpenAI each connected with a key, and the notice turning AI on means (the same as Settings'), so Finish turns AI on once a provider is connected; Back, Skip for now. No "On this device" option: local models don't meet the bar (architecture/ai.md §3). How to start's **Build a deck with AI** goes on to the tutor, then into a new deck chat (at once when AI is on with a provider); Start empty goes on to the tutor too. Importing or opening a library finishes setup there, the tutor left to Settings.
- Changed (2026-10-20, owner's note): How to start keeps three ways in, Import from Anki, Open a Keiko library and Start empty, on every screen size; Build a deck with AI and the AI tutor (O3) are gone, so onboarding is two steps everywhere and AI is set up in Settings. Start empty finishes setup at once.
- Changed (2026-10-21, logic-quirks audit F24h): whether the library is set up comes from one query, `onboarding.state.get`; the screen no longer runs Finish setup by itself when it sees a library with something in it (a library that holds a deck or an import is set up as it is). The server's answer and the sign-in being looked up stay the screen's to weigh.
