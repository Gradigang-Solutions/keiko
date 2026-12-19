# admin

The server's administration: its accounts, who may create one, and invite links. Every command acts on the server and writes nothing on the device; the server refuses them from an account that isn't one of its admins. All are `ai: never`: the AI and MCP don't administer the server.

## admin

| Command | Title | Properties |
|---|---|---|
| `admin.account.signOut` | Sign an account out everywhere | confirm, ai: never |
| `admin.account.role.set` | Set an account's role | confirm, ai: never |
| `admin.account.delete` | Delete an account | confirm, ai: never |
| `admin.registration.mode.set` | Set who can create an account | ai: never |
| `admin.invite.create` | Create an invite link | ai: never |
| `admin.invite.delete` | Delete an invite link | ai: never |
| `admin.invite.spent.delete` | Delete used invite links | confirm, ai: never |
| `admin.files.collect` | Clean up and measure files | ai: never |
| `admin.registration.methods.set` | Set the ways to create an account | ai: never |
| `admin.storage.quota.set` | Set the storage limit per account | ai: never |
| `admin.storage.sharedFiles.set` | Set how shared files count | ai: never |
| `admin.account.quota.set` | Set an account's storage limit | ai: never |

- The first account made on a server is its admin. `admin.account.role.set` makes another account an admin or takes it back; an admin can't take back their own.
- `admin.account.signOut` ends every session of the account: its devices sign in again, keeping their pending changes. Repeating it changes nothing.
- `admin.account.delete` deletes the account as its owner's deletion does: its library, files, devices and sign-in records, for good. An admin deletes their own account from Settings. Deleting one already gone changes nothing.
- `admin.registration.mode.set` sets who can create an account: anyone (`open`), people with an invite link (`invite`), or no one (`closed`). Existing accounts sign in and link sign-in methods whatever the mode. It's refused when the server's configuration (`REGISTRATION`) sets the mode.
- `admin.invite.create` makes an invite link for one account, with a label and when it expires (or never); the server picks its code. Repeating it with the same id returns the link it made. `admin.invite.delete` takes a link back; deleting one already gone changes nothing. `admin.invite.spent.delete` deletes every link that is used or expired; the accounts they made stay, and repeating it changes nothing.
- `admin.files.collect` runs the server's daily file job now: it deletes the files no library refers to any more (once a day old) and measures each account's files: those its live notes, note types and materials use, as `library.deleted.purge` decides, which the storage limits count. A run already underway is joined, not repeated.
- `admin.registration.methods.set` lists the ways a new account may be made (Google, GitHub, Discord, a passkey); existing accounts sign in with any. It sets the whole list, so repeating it changes nothing.
- `admin.storage.quota.set` sets the storage limit of every account without one of its own (null: none); `admin.account.quota.set` gives one account its own (bytes or `unlimited`) or puts it back on the default (`default`). An account over its limit can't sync or upload files until it's under again: its devices keep their changes. `admin.storage.sharedFiles.set` sets how a file several accounts hold counts: whole for each (`full`) or split between them (`split`).
