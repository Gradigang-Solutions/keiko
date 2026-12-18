# admin

The server's administration: its accounts, who may create one, invite links, storage limits and upkeep. Every command acts on the server and writes nothing on the device; the server refuses them from an account that isn't one of its admins. All are `ai: never`: the AI and MCP don't administer the server.

## admin

| Command | Title | Properties |
|---|---|---|
| `admin.account.signOut` | Sign an account out everywhere | confirm, ai: never |
| `admin.account.role.set` | Set an account's role | confirm, ai: never |
| `admin.account.delete` | Delete an account | confirm, ai: never |
| `admin.registration.mode.set` | Set who can create an account | ai: never |
| `admin.invite.create` | Create an invite link | ai: never |
| `admin.invite.delete` | Delete an invite link | ai: never |
| `admin.registration.methods.set` | Set the ways to create an account | ai: never |
| `admin.registration.domains.set` | Set the email domains that can create an account | ai: never |
| `admin.registration.accountCap.set` | Set the most accounts the server takes | ai: never |
| `admin.storage.quota.set` | Set the storage limit per account | ai: never |
| `admin.storage.sharedFiles.set` | Set how shared files count | ai: never |
| `admin.account.quota.set` | Set an account's storage limit | ai: never |
| `admin.notice.set` | Set the notice every device shows | ai: never |
| `admin.server.cacheDays.set` | Set how long unused connected apps copies stay | ai: never |
| `admin.server.diskWarning.set` | Set when the disk counts as low | ai: never |

- The first account made on a server is its admin. `admin.account.role.set` makes another account an admin or takes it back; an admin can't take back their own.
- `admin.account.signOut` ends every session of the account: its devices sign in again, keeping their pending changes. Repeating it changes nothing.
- `admin.account.delete` deletes the account as its owner's deletion does: its library, files, devices and sign-in records, for good. An admin deletes their own account from Settings. Deleting one already gone changes nothing.
- `admin.registration.mode.set` sets who can create an account: anyone (`open`), people with an invite link (`invite`), or no one (`closed`). Existing accounts sign in and link sign-in methods whatever the mode. It's refused when the server's configuration (`REGISTRATION`) sets the mode.
- `admin.invite.create` makes an invite link with a label, how many accounts it may make and when it expires (or never); the server picks its code. Repeating it with the same id returns the link it made. `admin.invite.delete` takes a link back; deleting one already gone changes nothing.
- `admin.registration.methods.set` lists the ways a new account may be made (Google, GitHub, Discord, a passkey); existing accounts sign in with any. `admin.registration.domains.set` lists the email domains a provider sign-up must have (none: any); passkey sign-ups have no email and aren't checked. `admin.registration.accountCap.set` closes sign-ups once the server has that many accounts (null: no cap). Each sets the whole list or value, so repeating it changes nothing.
- `admin.storage.quota.set` sets the storage limit of every account without one of its own (null: none); `admin.account.quota.set` gives one account its own (bytes or `unlimited`) or puts it back on the default (`default`). An account over its limit can't sync or upload files until it's under again: its devices keep their changes. `admin.storage.sharedFiles.set` sets how a file several accounts hold counts: whole for each (`full`) or split between them (`split`).
- `admin.notice.set` sets a short message every signed-in device shows above its screens until the admin clears it (null); a user can dismiss it on a device. `admin.server.cacheDays.set` sets how many days a connected apps copy stays unused before the server removes it (null: never); the next request rebuilds it from the library. `admin.server.diskWarning.set` sets the share of free disk below which Admin shows an alert. Each sets a value, so repeating it changes nothing.
