package ls.sn.keiko;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.zone.ZoneOffsetTransition;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class Reminders {

    static final String DUE = "ls.sn.keiko.REMINDER_DUE";

    private static final String OPEN = "ls.sn.keiko.OpenReminder";
    private static final String TAPPED = "reminder";
    private static final String CHANNEL = "reminders";
    private static final String COMING = "coming";
    private static final String SHOWN = "shown";
    private static final Pattern LIBRARY = Pattern.compile("[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}");
    private static final Pattern LOCAL_TIME = Pattern.compile("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}");
    private static final int MOST_REMINDERS = 28;
    private static final int MOST_LIBRARIES = 50;
    private static final int MOST_ALARMS = 100;
    private static final int LONGEST_TITLE = 100;
    private static final int LONGEST_BODY = 200;
    private static final Duration LATEST = Duration.ofHours(2);

    private record Reminder(String library, String kind, LocalDateTime at, String title, String body) {
        static Reminder of(String library, JSONObject given) throws JSONException {
            String kind = given.getString("kind");
            String at = given.getString("at");
            String title = given.getString("title");
            String body = given.getString("body");
            if (!"daily".equals(kind) && !"streak".equals(kind)) throw new IllegalArgumentException("Not a reminder");
            if (!LOCAL_TIME.matcher(at).matches()) throw new IllegalArgumentException("Not a local time");
            if (title.isEmpty() || title.length() > LONGEST_TITLE || body.length() > LONGEST_BODY) {
                throw new IllegalArgumentException("Not a reminder's text");
            }
            return new Reminder(library, kind, LocalDateTime.parse(at), title, body);
        }

        JSONObject json() throws JSONException {
            return new JSONObject().put("kind", kind).put("at", at.toString()).put("title", title).put("body", body);
        }

        Instant instant() {
            return instantOf(at);
        }

        String tag() {
            return tagOf(library, kind);
        }
    }

    private Reminders() {}

    static void start(Context context) {
        NotificationChannel channel = new NotificationChannel(
            CHANNEL,
            context.getString(R.string.reminders),
            NotificationManager.IMPORTANCE_DEFAULT
        );
        notifications(context).createNotificationChannel(channel);
        setAlarms(context);
    }

    static void serverChanged(Context context) {
        notifications(context).cancelAll();
        setAlarms(context);
    }

    static boolean allowed(Context context) {
        NotificationChannel channel = notifications(context).getNotificationChannel(CHANNEL);
        boolean blocked = channel != null && channel.getImportance() == NotificationManager.IMPORTANCE_NONE;
        return notifications(context).areNotificationsEnabled() && !blocked;
    }

    static boolean exact(Context context) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms(context).canScheduleExactAlarms();
    }

    static String tappedLibrary(Intent intent) {
        ComponentName component = intent.getComponent();
        Uri tapped = intent.getData();
        if (component == null || !OPEN.equals(component.getClassName())) return null;
        if (tapped == null || !TAPPED.equals(tapped.getScheme())) return null;
        String library = tapped.getSchemeSpecificPart();
        return library != null && LIBRARY.matcher(library).matches() ? library : null;
    }

    static synchronized void set(Context context, String server, String library, JSONArray given) {
        if (library == null || !LIBRARY.matcher(library).matches()) throw new IllegalArgumentException("Not a library");
        if (given == null || given.length() > MOST_REMINDERS) throw new IllegalArgumentException("Not a list of reminders");
        SharedPreferences kept = preferences(context);
        String key = keyOf(server) + library;
        try {
            List<Reminder> coming = listOf(library, given);
            if (coming.isEmpty()) {
                write(kept.edit().remove(key));
                hide(context, library);
            } else {
                if (!kept.contains(key) && librariesOf(kept, server).size() >= MOST_LIBRARIES) {
                    throw new IllegalArgumentException("Too many libraries");
                }
                JSONObject shown = entryOf(kept, key).getJSONObject(SHOWN);
                coming.removeIf(reminder -> wasShown(shown, reminder));
                write(kept.edit().putString(key, entry(coming, shown)));
            }
        } catch (JSONException | DateTimeException e) {
            throw new IllegalArgumentException("Not a list of reminders");
        }
        setAlarms(context);
    }

    static void hide(Context context, String library) {
        if (library == null || !LIBRARY.matcher(library).matches()) throw new IllegalArgumentException("Not a library");
        for (String kind : List.of("daily", "streak")) notifications(context).cancel(tagOf(library, kind), 0);
    }

    static synchronized void showDue(Context context) {
        SharedPreferences kept = preferences(context);
        SharedPreferences.Editor edit = kept.edit();
        List<Reminder> due = new ArrayList<>();
        Instant now = Instant.now();
        try {
            for (String key : librariesOf(kept, Server.chosen(context))) {
                JSONObject entry = entryOf(kept, key);
                JSONObject shown = entry.getJSONObject(SHOWN);
                List<Reminder> coming = new ArrayList<>();
                for (Reminder reminder : listOf(libraryOf(key), entry.getJSONArray(COMING))) {
                    if (reminder.instant().isAfter(now)) {
                        coming.add(reminder);
                    } else {
                        shown.put(reminder.kind(), reminder.at().toString());
                        if (!reminder.instant().isBefore(now.minus(LATEST))) due.add(reminder);
                    }
                }
                edit.putString(key, entry(coming, shown));
            }
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
        write(edit);
        for (Reminder reminder : due) show(context, reminder);
        setAlarms(context);
    }

    static synchronized void setAlarms(Context context) {
        SharedPreferences kept = preferences(context);
        SharedPreferences.Editor edit = kept.edit();
        Instant oldest = Instant.now().minus(LATEST);
        String chosen = keyOf(Server.chosen(context));
        List<Instant> times = new ArrayList<>();
        try {
            for (String key : kept.getAll().keySet()) {
                JSONObject entry = entryOf(kept, key);
                List<Reminder> all = listOf(libraryOf(key), entry.getJSONArray(COMING));
                List<Reminder> coming = new ArrayList<>(all);
                coming.removeIf(reminder -> reminder.instant().isBefore(oldest));
                if (coming.size() < all.size()) edit.putString(key, entry(coming, entry.getJSONObject(SHOWN)));
                if (!key.startsWith(chosen)) continue;
                for (Reminder reminder : coming) times.add(reminder.instant());
            }
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
        write(edit);
        times.sort(null);
        boolean exact = exact(context);
        for (int slot = 0; slot < MOST_ALARMS; slot++) {
            setAlarm(context, slot, slot < times.size() ? times.get(slot) : null, exact);
        }
        setAlarm(context, MOST_ALARMS, exact && !times.isEmpty() ? times.get(0) : null, false);
    }

    private static void setAlarm(Context context, int slot, Instant at, boolean exact) {
        Intent due = new Intent(context, ReminderReceiver.class).setAction(DUE);
        if (at == null) {
            int existing = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_NO_CREATE;
            PendingIntent alarm = PendingIntent.getBroadcast(context, slot, due, existing);
            if (alarm == null) return;
            alarms(context).cancel(alarm);
            alarm.cancel();
            return;
        }
        PendingIntent alarm = PendingIntent.getBroadcast(context, slot, due, PendingIntent.FLAG_IMMUTABLE);
        if (exact) {
            try {
                alarms(context).setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.toEpochMilli(), alarm);
                return;
            } catch (SecurityException e) {
                alarms(context).cancel(alarm);
            }
        }
        alarms(context).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.toEpochMilli(), alarm);
    }

    private static void show(Context context, Reminder reminder) {
        Intent open = new Intent()
            .setComponent(new ComponentName(context, OPEN))
            .setData(Uri.fromParts(TAPPED, reminder.library(), null))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        Notification notification = new Notification.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_reminder)
            .setContentTitle(reminder.title())
            .setContentText(reminder.body())
            .setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE))
            .setCategory(Notification.CATEGORY_REMINDER)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .build();
        notifications(context).notify(reminder.tag(), 0, notification);
    }

    private static boolean wasShown(JSONObject shown, Reminder reminder) {
        String last = shown.optString(reminder.kind());
        if (last.isEmpty()) return false;
        LocalDateTime at = LocalDateTime.parse(last);
        return !reminder.at().isAfter(at) && instantOf(at).isBefore(Instant.now().plus(Duration.ofDays(1)));
    }

    private static Instant instantOf(LocalDateTime at) {
        ZoneId zone = ZoneId.systemDefault();
        ZoneOffsetTransition change = zone.getRules().getTransition(at);
        return change != null && change.isGap() ? change.getInstant() : at.atZone(zone).toInstant();
    }

    private static List<Reminder> listOf(String library, JSONArray given) throws JSONException {
        List<Reminder> list = new ArrayList<>();
        for (int i = 0; i < given.length(); i++) list.add(Reminder.of(library, given.getJSONObject(i)));
        return list;
    }

    private static String entry(List<Reminder> coming, JSONObject shown) throws JSONException {
        JSONArray list = new JSONArray();
        for (Reminder reminder : coming) list.put(reminder.json());
        return new JSONObject().put(COMING, list).put(SHOWN, shown).toString();
    }

    private static JSONObject entryOf(SharedPreferences kept, String key) throws JSONException {
        String entry = kept.getString(key, null);
        return entry == null
            ? new JSONObject().put(COMING, new JSONArray()).put(SHOWN, new JSONObject())
            : new JSONObject(entry);
    }

    private static List<String> librariesOf(SharedPreferences kept, String server) {
        List<String> keys = new ArrayList<>(kept.getAll().keySet());
        keys.removeIf(key -> !key.startsWith(keyOf(server)));
        return keys;
    }

    private static String tagOf(String library, String kind) {
        return library + ":" + kind;
    }

    private static String keyOf(String server) {
        return server + " ";
    }

    private static String libraryOf(String key) {
        return key.substring(key.lastIndexOf(' ') + 1);
    }

    private static void write(SharedPreferences.Editor edit) {
        if (!edit.commit()) throw new IllegalStateException("The reminders couldn't be kept");
    }

    private static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("reminders", Context.MODE_PRIVATE);
    }

    private static AlarmManager alarms(Context context) {
        return context.getSystemService(AlarmManager.class);
    }

    private static NotificationManager notifications(Context context) {
        return context.getSystemService(NotificationManager.class);
    }
}
