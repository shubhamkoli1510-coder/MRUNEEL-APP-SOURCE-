package com.mruneel.assistant;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import org.json.JSONObject;
import java.util.Map;

final class ReminderScheduler {
    private static final String PREFS = "mruneel_scheduled_reminders";
    private ReminderScheduler() {}

    static void schedule(Context context, String id, String title, long triggerAtMillis) {
        if (triggerAtMillis <= System.currentTimeMillis()) throw new IllegalArgumentException("Reminder time must be in the future");
        try {
            JSONObject item = new JSONObject();
            item.put("title", title);
            item.put("triggerAtMillis", triggerAtMillis);
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(id, item.toString()).apply();
            scheduleAlarm(context, id, title, triggerAtMillis);
        } catch (Exception e) {
            cancel(context, id);
            throw new IllegalStateException("Could not persist reminder schedule", e);
        }
    }

    static void cancel(Context context, String id) {
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager != null) manager.cancel(pendingIntent(context, id, "", 0L));
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(id).apply();
    }

    static void restoreAll(Context context) {
        Map<String, ?> all = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getAll();
        for (Map.Entry<String, ?> entry : all.entrySet()) {
            if (!(entry.getValue() instanceof String)) continue;
            try {
                JSONObject item = new JSONObject((String) entry.getValue());
                long when = item.getLong("triggerAtMillis");
                if (when > System.currentTimeMillis()) scheduleAlarm(context, entry.getKey(), item.getString("title"), when);
                else cancel(context, entry.getKey());
            } catch (Exception e) {
                cancel(context, entry.getKey());
            }
        }
    }

    static void delivered(Context context, String id) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(id).apply();
    }

    private static void scheduleAlarm(Context context, String id, String title, long when) {
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) throw new IllegalStateException("Android AlarmManager unavailable");
        PendingIntent operation = pendingIntent(context, id, title, when);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, operation);
        else manager.set(AlarmManager.RTC_WAKEUP, when, operation);
    }

    private static PendingIntent pendingIntent(Context context, String id, String title, long when) {
        Intent intent = new Intent(context, ReminderNotificationReceiver.class);
        intent.setAction("com.mruneel.assistant.REMINDER." + id);
        intent.putExtra("reminderId", id);
        intent.putExtra("reminderTitle", title);
        intent.putExtra("triggerAtMillis", when);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, id.hashCode(), intent, flags);
    }
}
