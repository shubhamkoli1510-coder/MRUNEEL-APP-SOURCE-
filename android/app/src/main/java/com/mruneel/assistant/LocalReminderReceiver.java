package com.mruneel.assistant;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.core.app.NotificationCompat;

public class LocalReminderReceiver extends BroadcastReceiver {
    public static final String ACTION_SHOW_REMINDER = "com.mruneel.assistant.SHOW_LOCAL_REMINDER";
    private static final String CHANNEL_ID = "mruneel_reminders";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !ACTION_SHOW_REMINDER.equals(intent.getAction())) return;
        String id = intent.getStringExtra("reminder_id");
        String title = intent.getStringExtra("reminder_title");
        if (id == null || title == null) return;

        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "MRUNEEL Reminders", NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Scheduled reminders created in MRUNEEL.");
            manager.createNotificationChannel(channel);
        }

        Intent launchIntent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        PendingIntent contentIntent = launchIntent == null ? null : PendingIntent.getActivity(
            context, id.hashCode(), launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        NotificationCompat.Builder notification = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("MRUNEEL Reminder")
            .setContentText(title)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(title))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true);
        if (contentIntent != null) notification.setContentIntent(contentIntent);
        manager.notify(id.hashCode(), notification.build());
    }
}
