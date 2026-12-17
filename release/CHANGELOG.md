# @keiko/app

## 0.3.3

### Patch Changes

- [#215](https://github.com/Gradigang-Solutions/keiko/pull/215) [`ebf00b4`](https://github.com/Gradigang-Solutions/keiko/commit/ebf00b48578ba323dc0335a32cb23b6d7ee0608f) Thanks [@sleiphir](https://github.com/sleiphir)! - On phones, a bottom sheet opened after the keyboard was shown sits at the bottom of the screen again instead of rising past the top.

- [#215](https://github.com/Gradigang-Solutions/keiko/pull/215) [`ebf00b4`](https://github.com/Gradigang-Solutions/keiko/commit/ebf00b48578ba323dc0335a32cb23b6d7ee0608f) Thanks [@sleiphir](https://github.com/sleiphir)! - On phones, the new topic sheet no longer asks for material; add it from the topic once it exists.

- [#214](https://github.com/Gradigang-Solutions/keiko/pull/214) [`da590c1`](https://github.com/Gradigang-Solutions/keiko/commit/da590c188867474cc63f79de9c0dbd7bcbb661e5) Thanks [@sleiphir](https://github.com/sleiphir)! - Syncing no longer sends a request for each picture the server doesn't have.

- [#213](https://github.com/Gradigang-Solutions/keiko/pull/213) [`1f0bb88`](https://github.com/Gradigang-Solutions/keiko/commit/1f0bb88bd6df7ddc70d7fde52cbddd58eed3010f) Thanks [@sleiphir](https://github.com/sleiphir)! - On phones, syncing no longer shows a toast when it goes well.
- Updated dependencies [[`ebf00b4`](https://github.com/Gradigang-Solutions/keiko/commit/ebf00b48578ba323dc0335a32cb23b6d7ee0608f), [`da590c1`](https://github.com/Gradigang-Solutions/keiko/commit/da590c188867474cc63f79de9c0dbd7bcbb661e5), [`1f0bb88`](https://github.com/Gradigang-Solutions/keiko/commit/1f0bb88bd6df7ddc70d7fde52cbddd58eed3010f)]:
  - @keiko/web@0.2.5

## 0.3.2

### Patch Changes

- The account menu puts Add an account with your accounts, and ends with a Settings shortcut.
- Add an account is shorter: a one-line note, no passkey recovery, and a centred offline option.
- On wide screens, Topics, Stats and Settings no longer repeat their name above the page; Topics starts with its filters, which already count its topics.
- On phones, editing a topic's title and description opens as a bottom sheet, like creating a topic or a deck.
- Home says good morning from 5 a.m. instead of from midnight, and between midnight and 5 a.m. asks if you're burning the midnight oil.
- On phones, Home's greeting is smaller.
- On phones, Home's bar drops its search button.
- On phones, More shows Keiko's version, linked to its release notes.
- On phones, a screen inside a tab (a topic, a deck, a chat, a document) shows a back arrow and where it leads in the top bar, with its own buttons: a deck's new card button, a topic's tree and menu.
- On phones, the back arrow returns to the screen you came from.
- On phones, Browse puts its search field where the top bar was, with a button for filters beside it.
- On phones, Stats and Settings take the whole screen, without the tabs, with a back arrow and their name in place of the large heading.
- On phones, menus and pickers open as a sheet from the bottom of the screen, and a long press on a topic opens its menu there.
- On phones, each tab has its own top bar: Keiko's mark, the tab's name, its own button and your avatar. Home has a sync button showing the sync state and search, Decks a new deck button, Topics a new topic button and AI a new chat button.
- On phones, a topic's colour, name, pin and edit button share one line at the top of its page.
- On phones, the Stats deck and topic pickers share the width of the page.
- Stats no longer repeats its range and scope in a line under its title.

## 0.3.1

### Patch Changes

- On phones, the topic page shows mastery with its Mature / Young / Learning / New bar, and the other figures in a grid instead of a sideways scroll.
- On phones, tapping a topic in the Topics list opens its page, which lists its subtopics, instead of a list of them with an "Open" link.

## 0.3.0

### Minor Changes

- Keiko can be self-hosted with Docker: each release publishes server and web images, and `deploy/compose.yaml` runs them
- Keiko can be hosted on NixOS with the module in its flake (`services.keiko`)

## 0.2.1

### Patch Changes

- Security updates to the server's and the web app's dependencies

## 0.2.0

### Minor Changes

- The sidebar shows which version of Keiko you're running, next to the logo, with a link to its release notes

## 0.2.0-rc.0

### Minor Changes

- The sidebar shows which version of Keiko you're running, next to the logo, with a link to its release notes

## 0.1.1

### Patch Changes

- Keiko builds with Nix again, so this release can be deployed

## 0.1.0

First versioned release.
