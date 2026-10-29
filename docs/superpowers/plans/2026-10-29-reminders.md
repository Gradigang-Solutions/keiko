# Review Reminders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the daily and streak reminder settings work: the server sends web push notifications to each device that turned them on, at its own times, in its own zone and language.

**Architecture:** The device keeps its two reminder settings as today. The page subscribes the browser to push and hands the subscription, the settings, its time zone and language to the server through a new command (`device.reminders.set`, like `device.register`). The server stores them in Postgres beside the device row; a loop every minute finds reminders whose time has come, reads the due count and "reviewed today" from the user's server-side library (the MCP library, synced first) in the device's zone, and sends the push. The service worker shows it and opens Keiko on that account's review.

**Tech Stack:** Hono, Postgres (`pg`), `web-push` (VAPID), `intl-messageformat` on the server; React, `vite-plugin-pwa` (generateSW + `importScripts`) on the web; zod commands in `packages/commands`.

**Spec:** `docs/superpowers/specs/2026-10-29-reminders-design.md`

## Global Constraints

- Branch `reminders-design` (already holds the spec). Commit per task; push only when the owner says.
- The setting commands `settings.general.dailyReminder.set` / `streakReminder.set` keep their properties (AI may propose, palette, undo). The switch means "I want this reminder".
- New ids (owner to approve with this plan): command `device.reminders.set`, query `device.pushKey.get`. Both `ai: 'never'`; both in `docs/commands/` (no shapes, no examples).
- Reminders fire at most once per local calendar day per reminder per device; a reminder whose time passed more than 60 minutes ago is skipped, not sent late.
- No daily reminder when the due count (`review.queue.get` `total`) is 0; no streak reminder once a review was done that study day.
- Every new interface string in all ten catalogs (`packages/i18n/src/messages/*.ts`), English complete; notification texts too, rendered on the server in the device's language.
- Without `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` the server runs with reminders off (`device.pushKey.get` returns `null`, the setting says reminders aren't available).
- Postgres changes are `CREATE TABLE IF NOT EXISTS` in `apps/server/src/schema.ts`; `deleteServerData` and `DELETE /devices/:id` remove the device's reminder row.
- `docs/architecture/server.md`: ask the owner before writing its section (Task 6).
- Tests: the four named in Tasks 1 and 3 only (owner's rule: more than three are announced; they are listed in the handoff).

## Review Focus

1. **Time zones across midnight**: a device in `Pacific/Auckland` with a 09:00 reminder gets it at 09:00 local, and "today" for the due count is its study day, not UTC's. Pinned by Task 1's test and Task 3's daily test (non-UTC zone).
2. **Repeated ticks / restarts**: two ticks a minute apart send one notification; a server down at 09:00 and back at 09:40 sends it once, back at 10:30 sends nothing. Pinned by Task 3's daily test.
3. **Signed-out or removed device**: its session gone, nothing is sent and its row is deleted. Pinned by Task 3's stop test.
4. **Expired subscription** (push service answers 404/410): row deleted, no retry. Pinned by Task 3's stop test.
5. **Permission revoked in the browser while the switch is on**: the setting shows "Allow notifications" again on the next start, and the server row is dropped (the device sends `subscription: null`). Checked by hand in Task 5's browser check.

---

### Task 1: Queries can run in a given time zone

The server reads one library for devices in several zones.

**Files:**
- Modify: `packages/commands/src/bus.ts` (`QueryOptions`, `query()`)
- Test: `packages/commands/test/bus.test.ts`

**Interfaces:**
- Produces: `QueryOptions.timeZone?: string` — the query's `ctx.timeZone` instead of the bus's.

- [ ] **Step 1: Write the failing test** in `bus.test.ts`:

```ts
test('a query runs in the time zone it is given', async () => {
  const app = await createTestApp({ now: Date.UTC(2026, 9, 29, 20, 0), timeZone: 'UTC' })
  expect((await app.bus.query('review.today.get')).day).toBe('2026-10-29')
  // 09:00 the next morning in Auckland (UTC+13), past its 04:00 day start.
  expect((await app.bus.query('review.today.get', undefined, { timeZone: 'Pacific/Auckland' })).day)
    .toBe('2026-10-30')
})
```

(Use `createTestApp`'s existing clock/zone options; adapt names to what it takes.)

- [ ] **Step 2:** `pnpm test packages/commands/test/bus.test.ts` → FAIL (day is `2026-10-29`).
- [ ] **Step 3:** In `query()`, `timeZone: queryOptions?.timeZone ?? timeZone()`.
- [ ] **Step 4:** Same command → PASS; `pnpm typecheck`.
- [ ] **Step 5:** Commit `Commands: a query can run in a given time zone`.

### Task 2: `device.reminders.set` and `device.pushKey.get`

**Files:**
- Modify: `packages/commands/src/services.ts` (`AccountService`)
- Modify: `packages/commands/src/account/commands.ts` (two definitions, `commands` / `queries` lists)
- Modify: `packages/data/src/sync/http.ts` (`createHttpAccountService`)
- Modify: `docs/commands/` (the account/device page: both ids, titles, properties)
- Modify: `packages/i18n/src/messages/*.ts` (`command.device.reminders.set` title, as other commands have)

**Interfaces:**
- Produces, in `packages/commands/src/account/commands.ts`:

```ts
const pushSubscription = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
})
export const deviceReminders = z.object({
  deviceId: z.string().min(1).max(100),
  /** null: this device takes no reminders (both off, or it can't push). */
  subscription: pushSubscription.nullable(),
  timeZone: z.string().refine((zone) => knownTimeZone(zone) === zone),
  language: z.enum(interfaceLanguages),
  daily: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  streak: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
})
export type DeviceReminders = z.infer<typeof deviceReminders>
```

  `device.reminders.set` — title `Set this device's reminders`, `writes: false`, `ai: 'never'`, `long: true`, executes `account(ctx.services, (a) => a.setReminders(params))`.
  `device.pushKey.get` — title `Notification key`, `ai: 'never'`, runs `account(ctx.services, (a) => a.pushKey())`, returns `string | null`.
- `AccountService.setReminders(reminders: DeviceReminders): Promise<void>` → `PUT /devices/:deviceId/reminders` with the rest as body.
- `AccountService.pushKey(): Promise<string | null>` → `GET /reminders/key` → `{ publicKey: string | null }`.

- [ ] **Step 1:** Add the service methods, both definitions and the HTTP client methods. No test (a pass-through like `device.register`).
- [ ] **Step 2:** Add both ids to `docs/commands/` and the title message to the catalogs.
- [ ] **Step 3:** `pnpm typecheck && pnpm run check:catalog && pnpm lint` → clean.
- [ ] **Step 4:** Commit `Commands: device.reminders.set and device.pushKey.get`.

### Task 3: The server stores reminders and sends them

**Files:**
- Modify: `apps/server/src/schema.ts` (table, `deleteServerData`)
- Create: `apps/server/src/reminders/routes.ts` — `GET /reminders/key`, `PUT /devices/:deviceId/reminders`
- Create: `apps/server/src/reminders/due.ts` — which reminders are due at an instant (pure)
- Create: `apps/server/src/reminders/send.ts` — `createReminders(...)`, `tick(now)`
- Create: `apps/server/src/reminders/push.ts` — `PushSender`, the `web-push` one
- Modify: `apps/server/src/devices/routes.ts` (`DELETE` also deletes the reminder row)
- Modify: `apps/server/src/server.ts` (`ServerConfig.push?`, routes, return `reminders`)
- Modify: `apps/server/src/main.ts` (env `VAPID_*`, `every(60_000, reminders.tick)`, cleared on stop)
- Modify: `apps/server/package.json` (`web-push`, `intl-messageformat`, `@keiko/i18n`)
- Modify: `packages/i18n/src/messages/*.ts` (`reminder.daily.title`, `reminder.daily.body` = `{count, plural, one {# review today} other {# reviews today}}`, `reminder.streak.title`, `reminder.streak.body`)
- Test: `apps/server/test/reminders.test.ts` (run by `pnpm test:server`)

**Interfaces:**
- Consumes: `QueryOptions.timeZone` (Task 1); `DeviceReminders` (Task 2) as the route's body schema (minus `deviceId`, from the path).
- Table:

```sql
CREATE TABLE IF NOT EXISTS keiko_reminders (
  user_id text NOT NULL, device_id text NOT NULL,
  endpoint text NOT NULL, p256dh text NOT NULL, auth text NOT NULL,
  time_zone text NOT NULL, language text NOT NULL,
  daily_time text, streak_time text,
  daily_sent_on text, streak_sent_on text,   -- local date (YYYY-MM-DD) last sent or skipped
  PRIMARY KEY (user_id, device_id))
```

- `PUT` with `subscription: null` or both times null deletes the row; otherwise upserts it, keeping `*_sent_on` unless that reminder's time changed (then null). Only a signed-in session of that user; the device must be one of theirs (`keiko_devices`), else 404.
- `due.ts`: `remindersDue(row: ReminderRow, now: number): ('daily' | 'streak')[]` — for each reminder with a time: its local date and time in `row.time_zone`; due when local time ≥ its time, less than 60 minutes after it, and `*_sent_on` ≠ local date.
- `push.ts`:

```ts
export interface ReminderPush { kind: 'daily' | 'streak'; userId: string; title: string; body: string }
export interface PushSender {
  /** 'gone': the push service no longer knows the subscription (404, 410). */
  send(subscription: { endpoint: string; keys: { p256dh: string; auth: string } }, push: ReminderPush): Promise<'sent' | 'gone'>
}
export function webPushSender(keys: { publicKey: string; privateKey: string; subject: string }): PushSender
```

- `send.ts`: `createReminders({ pool, mcpLibraries, push: PushSender | null }) → { tick(now: number): Promise<void> }`. A tick reads rows whose device's session (`keiko_devices.session_id`) is still a live Better Auth session — rows of devices without one are deleted. For each due reminder: `mcpLibraries.use(userId, lib => lib.sync() then queries)`, with `{ timeZone: row.time_zone }`:
  - daily: `review.queue.get` → `total`; send when > 0.
  - streak: reviewed today ⇔ `review.streak.get().week[review.today.get().inWeek]`; send when false.
  - Either way set `*_sent_on` to the local date (a skipped reminder isn't checked again that day). `'gone'` deletes the row. One user's failure is logged and doesn't stop the tick.
  - Texts from `messagesOf(row.language)` with `IntlMessageFormat`.
- `ServerConfig.push?: { publicKey: string; privateKey: string; subject: string } | PushSender & { publicKey: string }` — tests pass a fake sender with a public key; without `push`, `GET /reminders/key` answers `{ publicKey: null }` and `tick` does nothing. `createServer` returns `reminders`.

- [ ] **Step 1: Write the failing tests** in `reminders.test.ts`, with `testServer({ push: fake })` where `fake` records `{ endpoint, push }` and answers `'gone'` for an endpoint ending in `/gone`. Library content goes in through `server.mcpLibraries.use(userId, lib => lib.device.bus.execute(...)` then `lib.sync()`). The device registers with `account.registerDevice` then `account.setReminders`, its times set to the current minute in `Pacific/Auckland`.

```ts
test('the daily reminder says what is due, once, in its time zone and language', async () => {
  // A user with two new cards; device set to daily = now in Auckland, language 'fr'.
  await server.reminders.tick(Date.now())
  expect(fake.sent).toEqual([expect.objectContaining({ push: expect.objectContaining({
    kind: 'daily', userId, body: '2 révisions aujourd’hui' }) })])
  await server.reminders.tick(Date.now() + 60_000)
  expect(fake.sent).toHaveLength(1)
  // A second device whose time was 61 minutes ago gets nothing.
})

test('the streak reminder is sent only before any review that day', async () => {
  // Device with streak = now: sent. Another user who graded a card (review.start + review.grade,
  // synced): nothing. Neither has a daily reminder.
})

test('a signed-out device or a gone subscription stops its reminders', async () => {
  // Device A's session revoked (DELETE /devices/A from another session); device B's endpoint ends
  // in /gone. After a tick: nothing recorded for A, B's send answered 'gone';
  // SELECT count(*) FROM keiko_reminders for the user = 0.
})
```

- [ ] **Step 2:** `docker compose up -d` then `pnpm test:server apps/server/test/reminders.test.ts` → FAIL (no `reminders`).
- [ ] **Step 3:** Implement the files above; wire `main.ts` (`every(60_000, () => reminders.tick(Date.now()))`, cleared with `collecting`). Make `testServer` accept `push`.
- [ ] **Step 4:** Same command → PASS; then `pnpm test:server` whole, `pnpm test`, `pnpm typecheck`, `pnpm lint` → clean.
- [ ] **Step 5:** Commit `Server: reminders stored per device and sent as web push`.

### Task 4: The browser subscribes, keeps the server current and opens a tapped reminder

**Files:**
- Create: `apps/web/public/reminders-sw.js` — `push` → `showNotification(title, { body, tag: kind, icon: '/icon.svg', data: { userId } })`; `notificationclick` → focus a Keiko window and navigate it, or open one, at `/?reminder=<userId>`.
- Modify: `apps/web/vite.config.ts` — `workbox.importScripts: ['reminders-sw.js']`.
- Create: `apps/web/src/features/reminders/lib/push.ts`
- Create: `apps/web/src/features/reminders/lib/keepReminders.ts`
- Create: `apps/web/src/features/reminders/hooks/useKeepReminders.ts`
- Create: `apps/web/src/features/reminders/components/ReminderLauncher.tsx`
- Create: `apps/web/src/features/reminders/index.ts`
- Modify: `apps/web/src/app/running/Running.tsx` (calls `useKeepReminders(device)`), `apps/web/src/app/shell/Shell.tsx` (places `<ReminderLauncher />` inside the router).

**Interfaces:**
- `push.ts`:

```ts
export type PushSupport = 'ready' | 'needsPermission' | 'denied' | 'needsHomeScreen' | 'unsupported'
export function pushSupport(): PushSupport          // iOS/iPadOS outside standalone → needsHomeScreen
export function askPermission(): Promise<NotificationPermission>  // call first thing in a click handler
export function subscription(publicKey: string): Promise<PushSubscriptionJSON | null> // subscribes when granted
```

- `keepReminders.ts`: `keepReminders(device: WebDevice): Promise<PushSupport>` — no account on the library or `device.pushKey.get` null → nothing; reads `settings.get { section: 'general' }`; when either reminder is on and support is `ready`, `bus.execute('device.reminders.set', { deviceId, subscription, timeZone: Intl…timeZone, language: <resolved interface language>, daily, streak })` with each time or null; otherwise the same with `subscription: null`. Returns the support state for the settings rows.
- `useKeepReminders(device)`: runs `keepReminders` at start, when the general settings change (`useQuery`), and after each finished sync (`useSync`); failures go to `console.error` (background upkeep, not a user action).
- `ReminderLauncher`: reads `reminder` from the search; same account as the open library → `useStartReview()({})` and drops the param; another account's library → `registry.forAccount(userId)` then `switchAccount`, carrying the reminder across the reload in `sessionStorage`; unknown account → drops the param.

- [ ] **Step 1:** Write the files. No automated tests (UI, per CLAUDE.md).
- [ ] **Step 2:** `pnpm typecheck && pnpm lint && node scripts/check-direction.ts` → clean.
- [ ] **Step 3:** Commit `Web app: push subscription kept with the server; a tapped reminder opens its review`.

### Task 5: The reminder rows in Settings

**Files:**
- Create: `apps/web/src/pages/settings/components/preferences/ReminderRow.tsx` — switch, time choice, and a line under it by `PushSupport`: `needsPermission` → "Allow notifications" button; `denied` → how to allow them in the browser; `needsHomeScreen` → add Keiko to the Home Screen first; `unsupported` / no key → not available here. Always says reminders reach this device only while it's online and signed in.
- Modify: `apps/web/src/pages/settings/components/preferences/GeneralSettings.tsx` — a `settings.group.reminders` group with two `ReminderRow`s (`general.dailyReminder`, `general.streakReminder`).
- Modify: `apps/web/src/features/reminders/index.ts` — export a `useReminderSupport()` hook (support state, re-read after `askPermission`).
- Modify: `packages/i18n/src/messages/*.ts` — the group title, row labels/descriptions, the four state lines, the button.

**Interfaces:**
- Turning the switch on: `askPermission()` is called synchronously in the click handler before any `await`, then `useRun()` runs `settings.general.<x>Reminder.set { enabled: true, time }`; `useKeepReminders` sends the rest.
- The time choice: 24 hours (`HH:00`) plus the current value when it's off the hour, as `GeneralSettings` does for `dayStart`.

- [ ] **Step 1:** Write the row and group; strings in all ten catalogs.
- [ ] **Step 2:** `pnpm typecheck && pnpm lint && node scripts/check-direction.ts` → clean.
- [ ] **Step 3: Browser check (Chrome)**, local stack with VAPID keys (`npx web-push generate-vapid-keys`) in the server's env: sign in, turn the daily reminder on at the next minute → permission prompt, notification within about a minute, tapping it opens a review. Revoke permission in Chrome's site settings, reload → "Allow notifications" shows, and `keiko_reminders` no longer has the device. Check scripts stay in the scratchpad.
- [ ] **Step 4:** Commit `Web app: reminder settings with their permission state`.

### Task 6: Architecture doc and the whole check

- [ ] **Step 1:** Ask the owner before writing a "Reminders" section in `docs/architecture/server.md` (what's stored, the tick, the once-a-day and 60-minute rules, the VAPID variables); write it once agreed. Add the `VAPID_*` variables wherever the server's environment is documented.
- [ ] **Step 2:** `pnpm test && pnpm test:server && pnpm typecheck && pnpm lint && pnpm run check:catalog` → all pass.
- [ ] **Step 3:** Commit `Docs: reminders`.
