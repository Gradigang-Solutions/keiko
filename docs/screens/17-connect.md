# 17 · Connect an app

Where an app (an MCP client such as Claude) sends the user to sign in and allow it to use their library (architecture/server.md §3.3). Better Auth's login and consent page: `/connect`, with the query the server signed. A page of its own, outside the app: it opens no library (Keiko may be open in another tab) and needs only the browser's sessions.

No mockup: the sign-in card of 13 · O1 (the mark, a serif title, one card), on the paper.

---

## 1. Steps

| Step | Shows |
|---|---|
| Loading | "One moment…" while the app's name and the browser's sessions are read. |
| Expired | The signed query expired (10 minutes) or isn't valid: "This link has expired. Go back to the app and connect it again." |
| Sign in | Title "Connect Claude to Keiko", the app's site under it ("claude.ai") when it gave one. "Sign in to Keiko to let Claude use your library." Passkey and the providers set up, as O1's; a provider comes back to this page. No sign-up or recovery here: "No account yet? Open Keiko to make one, then connect the app again."; with passkeys, "Lost your passkey? Recover it with your recovery key in Keiko, then connect the app again." and **Open Keiko**. |
| Allow | The account it connects to (the browser's active one: avatar, name, email; a passkey-only account still without a name, and with no email, reads "Your Keiko account"), and the browser's other accounts, each "Use … instead" (makes it the active one). What the app may do: **read** the library (decks, cards and notes, topics and their material, reviews and stats); **propose** changes, which wait in Pending changes (16) until applied: it can't change anything itself. **Allow** · Cancel. Under the card: it can be disconnected at any time in Settings › Connected apps. |
| Leaving | "Connected. Going back to Claude…" (or "Not connected"), as the browser goes back to the app. |

Errors from the server show under the buttons. Both scopes (read, propose) are asked together: there's no read-only choice (owner's choice).

## 2. Actions

None are commands: allowing an app is a ceremony between the browser and the server (Better Auth's consent), like signing in. Disconnecting is `connection.remove` (08 · Connected apps).

## 3. Decisions log

- Built (2026-10-19): one page for both of Better Auth's steps (login, consent), so the user who's signed in only sees Allow, and one who isn't signs in first on the same page. Read and propose in one approval, no choice (owner's choice).
- A passkey-only account that never got a name is shown as "Your Keiko account", not by its default name, and the MCP client is told it's "the user's Keiko account" (owner's choice, 2026-10-19). The sign-in step points to recovery in Keiko for a lost passkey.
