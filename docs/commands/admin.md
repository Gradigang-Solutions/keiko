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

- The first account made on a server is its admin. `admin.account.role.set` makes another account an admin or takes it back; an admin can't take back their own.
- `admin.account.signOut` ends every session of the account: its devices sign in again, keeping their pending changes. Repeating it changes nothing.
- `admin.account.delete` deletes the account as its owner's deletion does: its library, files, devices and sign-in records, for good. An admin deletes their own account from Settings. Deleting one already gone changes nothing.
- `admin.registration.mode.set` sets who can create an account: anyone (`open`), people with an invite link (`invite`), or no one (`closed`). Existing accounts sign in and link sign-in methods whatever the mode. It's refused when the server's configuration (`REGISTRATION`) sets the mode.
- `admin.invite.create` makes an invite link with a label, how many accounts it may make and when it expires (or never); the server picks its code. Repeating it with the same id returns the link it made. `admin.invite.delete` takes a link back; deleting one already gone changes nothing.
