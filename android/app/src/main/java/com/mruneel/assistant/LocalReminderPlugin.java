package com.mruneel.assistant;

import android.Manifest;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.getcapacitor.PermissionState;

@CapacitorPlugin(
    name = "LocalReminder",
    permissions = {
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
    }
)
public class LocalReminderPlugin extends Plugin {
    @PluginMethod
    public void schedule(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "scheduleAfterNotificationPermission");
            return;
        }
        scheduleReminder(call);
    }

    @PermissionCallback
    private void scheduleAfterNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            call.reject("Notification permission is required to show scheduled reminders.");
            return;
        }
        scheduleReminder(call);
    }

    private void scheduleReminder(PluginCall call) {
        String id = call.getString("id");
        String title = call.getString("title");
        Long at = call.getLong("at");
        if (id == null || id.trim().isEmpty() || title == null || title.trim().isEmpty() || at == null) {
            call.reject("Reminder id, title, and scheduled time are required.");
            return;
        }
        if (at <= System.currentTimeMillis()) {
            call.reject("Reminder time must be in the future.");
            return;
        }

        try {
            AlarmManager manager = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
            if (manager == null) {
                call.reject("Android AlarmManager is unavailable.");
                return;
            }
            Intent intent = new Intent(getContext(), LocalReminderReceiver.class)
                .setAction(LocalReminderReceiver.ACTION_SHOW_REMINDER)
                .putExtra("reminder_id", id)
                .putExtra("reminder_title", title);
            PendingIntent pending = PendingIntent.getBroadcast(
                getContext(), id.hashCode(), intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            boolean exact = Build.VERSION.SDK_INT < 31 || manager.canScheduleExactAlarms();
            if (exact) {
                manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending);
            } else {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending);
            }

            JSObject result = new JSObject();
            result.put("scheduled", true);
            result.put("exact", exact);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Unable to schedule reminder: " + error.getMessage(), error);
        }
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        String id = call.getString("id");
        if (id == null || id.trim().isEmpty()) {
            call.reject("Reminder id is required.");
            return;
        }
        try {
            Intent intent = new Intent(getContext(), LocalReminderReceiver.class)
                .setAction(LocalReminderReceiver.ACTION_SHOW_REMINDER)
                .putExtra("reminder_id", id);
            PendingIntent pending = PendingIntent.getBroadcast(
                getContext(), id.hashCode(), intent,
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
            );
            if (pending != null) {
                AlarmManager manager = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
                if (manager != null) manager.cancel(pending);
                pending.cancel();
            }
            call.resolve();
        } catch (Exception error) {
            call.reject("Unable to cancel reminder: " + error.getMessage(), error);
        }
    }
}
