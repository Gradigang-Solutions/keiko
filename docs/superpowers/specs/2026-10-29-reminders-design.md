# Review reminders

## Intent

As in Anki, the device you study on reminds you to review, so you don't have to remember to open Keiko. The two reminder settings were part of the original design (`general.dailyReminder`, `general.streakReminder`: on/off and a time, each per device) and exist today, but turning them on does nothing. This makes them work.

## Goals

- **Daily reminder**: at the time the device set, a notification says how many reviews are waiting today ("42 reviews today").
- **Streak reminder**: at its later time, a notification only if no review was done that study day, on any device ("You haven't reviewed today").
- Notifications arrive while Keiko is closed, on an installed web app (phone or computer) or a browser that supports push.
- Tapping a notification opens Keiko on the review screen.

## Non-goals

- Offline reminders. The web can't schedule a notification on the device; the server sends them as push, so a device that's offline at the time gets nothing. The settings say so plainly.
- Reminders without an account: the server sends them, so a library used without signing in has no reminders. The settings say so.
- A notification list or history, other kinds of notifications (sync, proposals, AI), per-deck reminders, more than the two reminders.
- The dropped mobile app.

## Anti-goals

- A reminder with nothing to do: no daily reminder when nothing is due, no streak reminder once a review was done that study day.
- The same reminder twice in a day on one device.
- A notification that arrives at the wrong hour because the server used its own clock or UTC.
- Asking for notification permission before the user turns a reminder on.

## How it works (decided)

- **Per device.** The settings stay device settings: each device has its own on/off and times, and only that device is reminded. A phone and a laptop can both remind, at different times.
- **The server sends them.** When a reminder is turned on, the device asks the browser for notification permission (the page has to, from the user's click), subscribes to push, and gives the server its subscription and its reminder settings. Turning a reminder off, or both off, tells the server; signing out or removing the device (`device.remove`) stops its reminders. The server keeps this beside the device's row (`keiko_devices`, Postgres).
- **Its own clock.** The device also gives the server its time zone (the browser's) and its interface language. A reminder fires at its time in that zone, and its text is in that language (`packages/i18n`, every launch language, English complete).
- **What the server knows.** It decides from what has synced: the due count and whether a review was done today come from the user's library on the server. We accept that a review done on a device that hasn't synced yet doesn't count: a device receiving a push is online, and was probably online when that review was done.
- **Study day.** "Today" follows the user's day start (`general.dayStart`, synced) in the device's time zone, as on the device.
- **Due count** *(my call)* is what today's limits let a session hold, as the review screen shows it (`review.queue.get`), not every card past due.
- **Once a study day** per reminder per device, the server recording what it sent. A time changed to later the same day can fire again that day only if it hasn't fired yet.
- **The switch means "I want this reminder"** (owner's decision). The commands keep their properties: the AI and MCP may still propose them, the palette runs them, undo works. Whenever the switch is on and the device can push (permission already granted), it subscribes quietly and tells the server. When it can't (permission never asked, refused or revoked, subscription expired), the setting stays on but shows "Allow notifications" with a button; nothing is sent until that click succeeds. This also covers devices whose switches were turned on before reminders worked: no migration, they're reconciled like any other.
- **Reconciling**: at each start and sync, the device checks that its wish and the server agree (subscribes again when it can, tells the server when both reminders are off) and resends its time zone and language, so a laptop that travels is reminded at local time *(my call)*.
- **Several accounts in one browser**: each account's reminders work on their own, the browser's one push subscription stored under each account's device. A notification names its account; tapping it opens Keiko on that account's library, switching to it if another is open. Signing an account out stops its reminders *(my call)*.
- **iPhone and iPad**: web push only reaches a web app added to the home screen (iOS 16.4+). The setting explains this there, and turning it on in the browser says to add Keiko to the home screen first.
- **Push unsupported**: the setting says so, and nothing is sent.

## Constraints

- Commands stay the only way state changes: the existing `settings.general.dailyReminder.set` / `streakReminder.set` stay the commands; no new ids without asking.
- Few users (server scale): a simple loop in the server process is enough; no queue, no worker fleet.
- Push keys (VAPID) come from the server's environment, like its other secrets.
- `docs/architecture/` changes need the owner's go-ahead first: `server.md` will need a section on reminders; ask before writing it.
- Released app: the Postgres change is a migration in `apps/server/src/schema.ts` style (`CREATE TABLE IF NOT EXISTS` / added columns), losing nothing.

## Left to the builder

- How the device hands its subscription and settings to the server (a route beside `/devices`, called by the page or the worker after the setting command runs), and how the page's permission request and the worker's command meet.
- How the server reads the due count and today's reviews in the device's zone, given the server library's own zone is `connectedApps.timeZone` (likely: the query takes the zone or the day's bounds as params, or a small server-side query).
- The loop's cadence (a minute is enough) and catching up after a restart (send a reminder whose time passed less than about an hour ago, not older ones).
- Dropping subscriptions the push service reports gone (404/410).
- The push library (`web-push` is the usual choice), the service worker's push and click handlers within the existing `vite-plugin-pwa` setup, the notification's icon and grouping (one tag per reminder, so a newer one replaces an older one).
- The exact notification wording.
