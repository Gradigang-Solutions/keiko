# admin

The server's administration: its accounts, who may create one, and invite links. Every command acts on the server and writes nothing on the device; the server refuses them from any account but its admin. All are `ai: never`: the AI and MCP don't administer the server.

## admin

| Command | Title | Properties |
|---|---|---|
| `admin.account.signOut` | Sign an account out everywhere | confirm, ai: never |
| `admin.account.delete` | Delete an account | confirm, ai: never |
| `admin.registration.mode.set` | Set who can create an account | ai: never |
| `admin.invite.create` | Create an invite link | ai: never |
| `admin.invite.delete` | Delete an invite link | ai: never |
| `admin.invite.spent.delete` | Delete used invite links | confirm, ai: never |
| `admin.registration.methods.set` | Set the ways to create an account | ai: never |
| `admin.storage.quota.set` | Set the storage limit per account | ai: never |
| `admin.account.quota.set` | Set an account's storage limit | ai: never |

- The first account made on a server is its only admin, and its account can't be deleted.
- `admin.account.signOut` ends every session of the account: its devices sign in again, keeping their pending changes. Repeating it changes nothing.
- `admin.account.delete` deletes the account as its owner's deletion does: its library, files, devices and sign-in records, for good. Deleting one already gone changes nothing.
- `admin.registration.mode.set` sets who can create an account: anyone (`open`), people with an invite link (`invite`), or no one (`closed`). Existing accounts sign in and link sign-in methods whatever the mode. It's refused when the server's configuration (`REGISTRATION`) sets the mode.
- `admin.invite.create` makes an invite link for one account, with a label and when it expires (or never); the server picks its code. Repeating it with the same id returns the link it made. `admin.invite.delete` takes a link back; deleting one already gone changes nothing. `admin.invite.spent.delete` deletes every link that is used or expired; the accounts they made stay, and repeating it changes nothing.
- `admin.registration.methods.set` lists the ways a new account may be made (Google, GitHub, Discord, a passkey); existing accounts sign in with any. It sets the whole list, so repeating it changes nothing.
- `admin.storage.quota.set` sets the storage limit of every account without one of its own (null: none; a new server starts at 10 GB); `admin.account.quota.set` gives one account its own (bytes or `unlimited`) or puts it back on the default (`default`). An account's library counts, and each file at full size from the moment its live notes, note types or materials use it, as `library.deleted.purge` decides. A file that doesn't fit is refused: the account's devices keep syncing their changes, and their media wait on the device until there's room.
