package com.mruneel.assistant;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

public class ReminderNotificationReceiver extends BroadcastReceiver {
    private static final String CHANNEL_ID = "mruneel_reminders";

    @Override
    public void onReceive(Context context, Intent intent) {
        String id = intent.getStringExtra("reminderId");
        String title = intent.getStringExtra("reminderTitle");
        if (id == null || title == null) return;
        ReminderScheduler.delivered(context, id);
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "MRUNEEL Reminders", NotificationManager.IMPORTANCE_DEFAULT);
                channel.setDescription("Scheduled reminders created in MRUNEEL");
                manager.createNotificationChannel(channel);
            }
            Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(context, CHANNEL_ID)
                : new Notification.Builder(context);
            Notification notification = builder
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle("MRUNEEL Reminder")
                .setContentText(title)
                .setStyle(new Notification.BigTextStyle().bigText(title))
                .setAutoCancel(true)
                .setCategory(Notification.CATEGORY_REMINDER)
                .build();
            manager.notify(id.hashCode(), notification);
        } catch (SecurityException ignored) {
            // Android 13+ notification permission may be revoked after scheduling.
        }
    }
}
