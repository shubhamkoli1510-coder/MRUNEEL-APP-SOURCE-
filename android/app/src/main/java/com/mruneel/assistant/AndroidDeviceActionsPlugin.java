package com.mruneel.assistant;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.provider.Settings;
import android.hardware.camera2.CameraManager;
import android.media.AudioManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Vibrator;
import android.os.VibrationEffect;
import android.os.VibratorManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import java.util.ArrayList;
import java.util.Calendar;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(name = "AndroidDeviceActions", permissions = {
    @Permission(alias = "camera", strings = { Manifest.permission.CAMERA }),
    @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
})
public class AndroidDeviceActionsPlugin extends Plugin {
    private String flashCameraId = null;
    private boolean torchEnabled = false;

    @PluginMethod
    public void setTorch(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled");
        if (enabled == null) { call.reject("enabled must be true or false"); return; }
        if (getPermissionState("camera") != PermissionState.GRANTED) {
            requestPermissionForAlias("camera", call, "torchPermissionCallback");
            return;
        }
        applyTorch(call, enabled);
    }

    @PermissionCallback
    private void torchPermissionCallback(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled");
        if (getPermissionState("camera") != PermissionState.GRANTED) {
            call.reject("Camera permission not granted; torch was not changed");
            return;
        }
        if (enabled == null) { call.reject("Missing torch state"); return; }
        applyTorch(call, enabled);
    }

    private void applyTorch(PluginCall call, boolean enabled) {
        try {
            CameraManager manager = (CameraManager) getContext().getSystemService(Context.CAMERA_SERVICE);
            if (manager == null) { call.reject("Camera service unavailable"); return; }
            if (flashCameraId == null) {
                for (String id : manager.getCameraIdList()) {
                    if (manager.getCameraCharacteristics(id).get(android.hardware.camera2.CameraCharacteristics.FLASH_INFO_AVAILABLE) == Boolean.TRUE) {
                        flashCameraId = id; break;
                    }
                }
            }
            if (flashCameraId == null) { call.reject("This device has no torch hardware"); return; }
            manager.setTorchMode(flashCameraId, enabled);
            torchEnabled = enabled;
            call.resolve(new com.getcapacitor.JSObject().put("enabled", torchEnabled));
        } catch (Exception e) { call.reject("Torch action failed", e); }
    }

    @PluginMethod
    public void adjustVolume(PluginCall call) {
        Integer direction = call.getInt("direction");
        if (direction == null || (direction != -1 && direction != 1)) {
            call.reject("Direction must be -1 or 1"); return;
        }
        AudioManager audio = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        if (audio == null) { call.reject("Audio service unavailable"); return; }
        int stream = AudioManager.STREAM_MUSIC;
        int current = audio.getStreamVolume(stream);
        int max = audio.getStreamMaxVolume(stream);
        int next = Math.max(0, Math.min(max, current + direction));
        audio.setStreamVolume(stream, next, AudioManager.FLAG_SHOW_UI);
        call.resolve(new com.getcapacitor.JSObject().put("volume", next).put("max", max));
    }

    @PluginMethod
    public void vibrate(PluginCall call) {
        Integer duration = call.getInt("durationMs", 100);
        if (duration == null) duration = 100;
        duration = Math.max(1, Math.min(500, duration));
        try {
            Vibrator vibrator;
            if (Build.VERSION.SDK_INT >= 31) {
                VibratorManager manager = (VibratorManager) getContext().getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                vibrator = manager != null ? manager.getDefaultVibrator() : null;
            } else {
                vibrator = (Vibrator) getContext().getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vibrator == null || !vibrator.hasVibrator()) { call.reject("Vibration hardware unavailable"); return; }
            if (Build.VERSION.SDK_INT >= 26) vibrator.vibrate(VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE));
            else vibrator.vibrate(duration);
            call.resolve();
        } catch (Exception e) { call.reject("Vibration action failed", e); }
    }

    @PluginMethod
    public void openScreen(PluginCall call) {
        String target = call.getString("target");
        Intent intent;
        if ("wifi".equals(target)) {
            intent = new Intent(Settings.ACTION_WIFI_SETTINGS);
        } else if ("bluetooth".equals(target)) {
            intent = new Intent(Settings.ACTION_BLUETOOTH_SETTINGS);
        } else if ("settings".equals(target)) {
            intent = new Intent(Settings.ACTION_SETTINGS);
        } else if ("camera".equals(target)) {
            intent = new Intent("android.media.action.IMAGE_CAPTURE");
        } else if ("dialer".equals(target)) {
            intent = new Intent(Intent.ACTION_DIAL);
        } else {
            call.reject("Unsupported screen target");
            return;
        }
        try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (intent.resolveActivity(getContext().getPackageManager()) == null) {
                call.reject("No compatible activity available");
                return;
            }
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open requested screen", e);
        }
    }

    @PluginMethod
    public void requestSystemAlarm(PluginCall call) {
        Integer hour = call.getInt("hour");
        Integer minute = call.getInt("minute");
        String label = call.getString("label", "MRUNEEL alarm");
        if (hour == null || minute == null || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
            call.reject("Alarm time must be valid 24-hour hour/minute values");
            return;
        }
        Intent intent = new Intent(android.provider.AlarmClock.ACTION_SET_ALARM);
        intent.putExtra(android.provider.AlarmClock.EXTRA_HOUR, hour);
        intent.putExtra(android.provider.AlarmClock.EXTRA_MINUTES, minute);
        intent.putExtra(android.provider.AlarmClock.EXTRA_MESSAGE, label);
        ArrayList<Integer> repeatDays = new ArrayList<>();
        for (int day = Calendar.SUNDAY; day <= Calendar.SATURDAY; day++) repeatDays.add(day);
        intent.putIntegerArrayListExtra(android.provider.AlarmClock.EXTRA_DAYS, repeatDays);
        intent.putExtra(android.provider.AlarmClock.EXTRA_SKIP_UI, false);
        try {
            if (intent.resolveActivity(getContext().getPackageManager()) == null) {
                call.reject("No system clock app can configure alarms");
                return;
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve(new com.getcapacitor.JSObject().put("hour", hour).put("minute", minute).put("awaitingUserConfirmation", true));
        } catch (Exception e) { call.reject("Could not open system alarm setup", e); }
    }

    @PluginMethod
    public void launchApp(PluginCall call) {
        String appId = call.getString("appId");
        String packageName = null;
        if ("whatsapp".equals(appId)) packageName = "com.whatsapp";
        else if ("youtube".equals(appId)) packageName = "com.google.android.youtube";
        else if ("chrome".equals(appId)) packageName = "com.android.chrome";
        else if ("maps".equals(appId)) packageName = "com.google.android.apps.maps";
        else if ("phone".equals(appId)) packageName = "com.samsung.android.dialer";
        else if ("camera".equals(appId)) packageName = "com.sec.android.app.camera";
        else if ("calculator".equals(appId)) packageName = "com.sec.android.app.popupcalculator";
        else if ("settings".equals(appId)) packageName = "com.android.settings";
        else { call.reject("App target is not allowlisted"); return; }
        try {
            Intent launch = getContext().getPackageManager().getLaunchIntentForPackage(packageName);
            if (launch == null) { call.reject("Allowlisted app is not installed or has no launcher activity"); return; }
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(launch);
            call.resolve(new com.getcapacitor.JSObject().put("appId", appId).put("packageName", packageName));
        } catch (Exception e) { call.reject("Could not launch allowlisted app", e); }
    }


    @PluginMethod
    public void scheduleReminder(PluginCall call) {
        String id = call.getString("id");
        String title = call.getString("title");
        Long triggerAtMillis = call.getLong("triggerAtMillis");
        if (id == null || id.trim().isEmpty() || title == null || title.trim().isEmpty()
                || triggerAtMillis == null || triggerAtMillis <= System.currentTimeMillis()) {
            call.reject("A reminder ID, title, and future due time are required");
            return;
        }
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "reminderNotificationPermissionCallback");
            return;
        }
        scheduleReminderNow(call);
    }

    @PermissionCallback
    private void reminderNotificationPermissionCallback(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            call.reject("Notification permission was not granted; reminder remains saved locally but no alert was scheduled");
            return;
        }
        scheduleReminderNow(call);
    }

    private void scheduleReminderNow(PluginCall call) {
        try {
            String id = call.getString("id");
            String title = call.getString("title");
            Long triggerAtMillis = call.getLong("triggerAtMillis");
            if (triggerAtMillis == null || triggerAtMillis <= System.currentTimeMillis()) {
                call.reject("Reminder due time has passed; choose a future time");
                return;
            }
            ReminderScheduler.schedule(getContext(), id, title, triggerAtMillis);
            call.resolve(new com.getcapacitor.JSObject()
                .put("id", id).put("scheduled", true).put("triggerAtMillis", triggerAtMillis)
                .put("delivery", "inexact_android_notification"));
        } catch (Exception e) {
            call.reject("Could not schedule Android reminder", e);
        }
    }

    @PluginMethod
    public void cancelReminder(PluginCall call) {
        String id = call.getString("id");
        if (id == null || id.trim().isEmpty()) {
            call.reject("Reminder ID is required");
            return;
        }
        try {
            ReminderScheduler.cancel(getContext(), id);
            call.resolve(new com.getcapacitor.JSObject().put("id", id).put("cancelled", true));
        } catch (Exception e) {
            call.reject("Could not cancel Android reminder", e);
        }
    }

    @PluginMethod
    public void getDeviceStatus(PluginCall call) {
        try {
            BatteryManager battery = (BatteryManager) getContext().getSystemService(Context.BATTERY_SERVICE);
            int level = battery != null ? battery.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) : -1;
            boolean charging = battery != null && battery.isCharging();
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            Network active = cm != null ? cm.getActiveNetwork() : null;
            NetworkCapabilities caps = active != null && cm != null ? cm.getNetworkCapabilities(active) : null;
            boolean online = caps != null && (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET));
            String kind = "OFFLINE";
            if (caps != null) {
                if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) kind = "WIFI";
                else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) kind = "CELLULAR";
                else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) kind = "ETHERNET";
                else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_BLUETOOTH)) kind = "BLUETOOTH";
            }
            AudioManager audio = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            int volume = audio != null ? audio.getStreamVolume(AudioManager.STREAM_MUSIC) : -1;
            int maxVolume = audio != null ? audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC) : -1;
            call.resolve(new com.getcapacitor.JSObject().put("batteryLevel", level >= 0 ? level : null)
                .put("isCharging", charging).put("isOnline", online).put("networkType", kind)
                .put("musicVolume", volume).put("musicVolumeMax", maxVolume).put("torchEnabled", torchEnabled));
        } catch (Exception e) { call.reject("Could not read device status", e); }
    }
}
