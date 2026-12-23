package ls.sn.keiko;

import android.app.AlarmManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

public class ReminderReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (action == null) return;
        PendingResult result = goAsync();
        new Thread(() -> {
            try {
                handle(context.getApplicationContext(), action);
            } catch (RuntimeException e) {
                Log.e("Keiko", "Reminders failed", e);
            } finally {
                result.finish();
            }
        }).start();
    }

    private static void handle(Context context, String action) {
        switch (action) {
            case Reminders.DUE -> Reminders.showDue(context);
            case AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED -> Reminders.start(context);
            case
                Intent.ACTION_BOOT_COMPLETED,
                Intent.ACTION_MY_PACKAGE_REPLACED,
                Intent.ACTION_TIMEZONE_CHANGED,
                Intent.ACTION_TIME_CHANGED -> Reminders.setAlarms(context);
            default -> {}
        }
    }
}
