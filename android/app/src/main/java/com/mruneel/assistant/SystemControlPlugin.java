package com.mruneel.assistant;

import android.content.Intent;
import android.provider.Settings;
import android.text.TextUtils;

import com.getcapacitor.JSObject;
import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "SystemControl")
public class SystemControlPlugin extends Plugin {

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("accessibilityEnabled", isAccessibilityEnabled());
        result.put("accessibilityConnected", MruneelAccessibilityService.isConnected());
        result.put("developerOptionsEnabled",
                Settings.Global.getInt(getContext().getContentResolver(),
                        Settings.Global.DEVELOPMENT_SETTINGS_ENABLED, 0) == 1);
        call.resolve(result);
    }

    @PluginMethod
    public void openAccessibilitySettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Android Accessibility settings could not be opened", e);
        }
    }

    @PluginMethod
    public void openDeveloperOptions(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception first) {
            try {
                Intent fallback = new Intent(Settings.ACTION_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallback);
                call.resolve();
            } catch (Exception second) {
                call.reject("Android Settings could not be opened", second);
            }
        }
    }

    @PluginMethod
    public void performAllowedAction(PluginCall call) {
        String action = call.getString("action", "");
        if (TextUtils.isEmpty(action)) {
            call.reject("Action is required");
            return;
        }
        boolean success = MruneelAccessibilityService.performAllowedAction(action);
        JSObject result = new JSObject();
        result.put("success", success);
        if (!success) result.put("reason", "Accessibility service is not enabled or action is unsupported");
        call.resolve(result);
    }


    @PluginMethod
    public void getVisibleScreenLabels(PluginCall call) {
        if (!MruneelAccessibilityService.isConnected()) {
            call.reject("MRUNEEL Accessibility service is not enabled");
            return;
        }
        try {
            JSArray labels = new JSArray();
            for (String label : MruneelAccessibilityService.readVisibleLabels()) {
                labels.put(label);
            }
            JSObject result = new JSObject();
            result.put("labels", labels);
            result.put("count", labels.length());
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Could not read visible screen labels", e);
        }
    }

    @PluginMethod
    public void tapVisibleLabel(PluginCall call) {
        String label = call.getString("label", "");
        if (label == null || label.trim().isEmpty() || label.length() > 100) {
            call.reject("A visible button label of up to 100 characters is required");
            return;
        }
        boolean success = MruneelAccessibilityService.tapVisibleLabel(label);
        JSObject result = new JSObject();
        result.put("success", success);
        if (!success) result.put("reason", "No unique, safe, clickable exact label was found");
        call.resolve(result);
    }

    @PluginMethod
    public void scrollVisibleScreen(PluginCall call) {
        String direction = call.getString("direction", "");
        if (!"forward".equals(direction) && !"backward".equals(direction)) {
            call.reject("Scroll direction must be forward or backward");
            return;
        }
        boolean success = MruneelAccessibilityService.scrollVisibleScreen("forward".equals(direction));
        JSObject result = new JSObject();
        result.put("success", success);
        call.resolve(result);
    }

    @PluginMethod
    public void setWakeWordListening(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled");
        if (enabled == null) {
            call.reject("enabled must be true or false");
            return;
        }
        boolean optedIn = getContext().getSharedPreferences(
                "mruneel_voice", android.content.Context.MODE_PRIVATE)
                .getBoolean("wake_word_enabled", false);
        if (!optedIn) {
            call.reject("Wake-word service has not been explicitly enabled in Settings");
            return;
        }
        try {
            Intent serviceIntent = new Intent(getContext(), com.mruneel.assistant.service.WakeWordForegroundService.class);
            serviceIntent.setAction(enabled
                    ? com.mruneel.assistant.service.WakeWordForegroundService.ACTION_RESUME
                    : com.mruneel.assistant.service.WakeWordForegroundService.ACTION_PAUSE);
            if (android.os.Build.VERSION.SDK_INT >= 26) {
                androidx.core.content.ContextCompat.startForegroundService(getContext(), serviceIntent);
            } else {
                getContext().startService(serviceIntent);
            }
            JSObject result = new JSObject();
            result.put("listening", enabled);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Android could not update wake-word listening state", e);
        }
    }

    @PluginMethod
    public void consumePendingWakeWordText(PluginCall call) {
        android.content.SharedPreferences prefs = getContext().getSharedPreferences(
                "mruneel_voice", android.content.Context.MODE_PRIVATE);
        String text = prefs.getString("pending_wake_word_text", "");
        prefs.edit().remove("pending_wake_word_text").apply();
        JSObject result = new JSObject();
        result.put("text", text == null ? "" : text);
        call.resolve(result);
    }

    @PluginMethod
    public void startWakeWordService(PluginCall call) {
        if (androidx.core.content.ContextCompat.checkSelfPermission(
                getContext(), android.Manifest.permission.RECORD_AUDIO)
                != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            call.reject("Microphone permission is required before enabling wake-word listening");
            return;
        }
        if (android.os.Build.VERSION.SDK_INT >= 33
                && androidx.core.content.ContextCompat.checkSelfPermission(
                getContext(), android.Manifest.permission.POST_NOTIFICATIONS)
                != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            call.reject("Notification permission is required for visible background microphone service");
            return;
        }
        try {
            getContext().getSharedPreferences("mruneel_voice", android.content.Context.MODE_PRIVATE)
                    .edit().putBoolean("wake_word_enabled", true).apply();
            Intent serviceIntent = new Intent(getContext(), com.mruneel.assistant.service.WakeWordForegroundService.class);
            if (android.os.Build.VERSION.SDK_INT >= 26) {
                androidx.core.content.ContextCompat.startForegroundService(getContext(), serviceIntent);
            } else {
                getContext().startService(serviceIntent);
            }
            JSObject result = new JSObject();
            result.put("enabled", true);
            call.resolve(result);
        } catch (Exception e) {
            getContext().getSharedPreferences("mruneel_voice", android.content.Context.MODE_PRIVATE)
                    .edit().putBoolean("wake_word_enabled", false).apply();
            call.reject("Android could not start the visible wake-word service", e);
        }
    }

    @PluginMethod
    public void stopWakeWordService(PluginCall call) {
        try {
            getContext().getSharedPreferences("mruneel_voice", android.content.Context.MODE_PRIVATE)
                    .edit().putBoolean("wake_word_enabled", false).apply();
            getContext().stopService(new Intent(getContext(), com.mruneel.assistant.service.WakeWordForegroundService.class));
            JSObject result = new JSObject();
            result.put("enabled", false);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Android could not stop the wake-word service", e);
        }
    }

    @PluginMethod
    public void adjustMediaVolumeStep(PluginCall call) {
        Integer direction = call.getInt("direction");
        if (direction == null || (direction != 1 && direction != -1)) {
            call.reject("Volume direction must be exactly 1 or -1");
            return;
        }
        try {
            android.media.AudioManager audio = (android.media.AudioManager)
                    getContext().getSystemService(android.content.Context.AUDIO_SERVICE);
            if (audio == null) {
                call.reject("Android audio service is unavailable");
                return;
            }
            audio.adjustStreamVolume(
                    android.media.AudioManager.STREAM_MUSIC,
                    direction == 1
                            ? android.media.AudioManager.ADJUST_RAISE
                            : android.media.AudioManager.ADJUST_LOWER,
                    android.media.AudioManager.FLAG_SHOW_UI);
            JSObject result = new JSObject();
            result.put("success", true);
            result.put("direction", direction);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Android could not adjust media volume", e);
        }
    }

    @PluginMethod
    public void openDialer(PluginCall call) {
        String phoneNumber = call.getString("phoneNumber", "");
        if (phoneNumber == null || !phoneNumber.matches("^\\+?[0-9]{7,15}$")) {
            call.reject("Invalid phone number");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_DIAL,
                    android.net.Uri.parse("tel:" + android.net.Uri.encode(phoneNumber)));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject result = new JSObject();
            result.put("opened", true);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Android dialer could not be opened", e);
        }
    }

    @PluginMethod
    public void openSmsComposer(PluginCall call) {
        String phoneNumber = call.getString("phoneNumber", "");
        String message = call.getString("message", "");
        if (phoneNumber == null || !phoneNumber.matches("^\\+?[0-9]{7,15}$")
                || message == null || message.trim().isEmpty() || message.length() > 500) {
            call.reject("Invalid phone number or SMS message");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_SENDTO,
                    android.net.Uri.parse("smsto:" + android.net.Uri.encode(phoneNumber)));
            intent.putExtra("sms_body", message);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject result = new JSObject();
            result.put("opened", true);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Android SMS composer could not be opened", e);
        }
    }

    @PluginMethod
    public void openInstalledAppByName(PluginCall call) {
        String requestedName = call.getString("appName", "");
        if (requestedName == null || requestedName.trim().isEmpty() || requestedName.length() > 50) {
            call.reject("Invalid app name");
            return;
        }
        try {
            Intent launcherQuery = new Intent(Intent.ACTION_MAIN, null);
            launcherQuery.addCategory(Intent.CATEGORY_LAUNCHER);
            java.util.List<android.content.pm.ResolveInfo> activities =
                    getContext().getPackageManager().queryIntentActivities(launcherQuery, 0);
            String requested = requestedName.trim().toLowerCase(java.util.Locale.ROOT);
            android.content.pm.ResolveInfo match = null;
            for (android.content.pm.ResolveInfo info : activities) {
                if (info.activityInfo == null || info.activityInfo.packageName.equals(getContext().getPackageName())) continue;
                CharSequence label = info.loadLabel(getContext().getPackageManager());
                String visibleName = label == null ? "" : label.toString().trim().toLowerCase(java.util.Locale.ROOT);
                if (visibleName.equals(requested)) {
                    match = info;
                    break;
                }
                if (match == null && visibleName.startsWith(requested)) match = info;
            }
            if (match == null || match.activityInfo == null) {
                call.reject("No installed launcher app matched the requested visible name");
                return;
            }
            Intent launch = new Intent(Intent.ACTION_MAIN);
            launch.addCategory(Intent.CATEGORY_LAUNCHER);
            launch.setClassName(match.activityInfo.packageName, match.activityInfo.name);
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(launch);
            JSObject result = new JSObject();
            result.put("opened", true);
            result.put("appName", requestedName);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Android could not open the requested installed app", e);
        }
    }


    /**
     * Returns launcher-visible app labels only. Called on demand; no package IDs
     * or app inventory are uploaded or persisted by this method.
     */
    @PluginMethod
    public void getInstalledApps(PluginCall call) {
        try {
            Intent launcherQuery = new Intent(Intent.ACTION_MAIN, null);
            launcherQuery.addCategory(Intent.CATEGORY_LAUNCHER);
            java.util.List<android.content.pm.ResolveInfo> activities =
                    getContext().getPackageManager().queryIntentActivities(launcherQuery, 0);
            java.util.Set<String> names = new java.util.TreeSet<>(String.CASE_INSENSITIVE_ORDER);
            for (android.content.pm.ResolveInfo info : activities) {
                if (info.activityInfo == null
                        || info.activityInfo.packageName.equals(getContext().getPackageName())) continue;
                CharSequence label = info.loadLabel(getContext().getPackageManager());
                if (label != null && !label.toString().trim().isEmpty()) {
                    names.add(label.toString().trim());
                }
            }
            JSArray apps = new JSArray();
            for (String name : names) {
                JSObject item = new JSObject();
                item.put("name", name);
                apps.put(item);
            }
            JSObject result = new JSObject();
            result.put("apps", apps);
            result.put("count", names.size());
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Android could not read launcher-visible app names", e);
        }
    }

    @PluginMethod
    public void openApp(PluginCall call) {
        String appId = call.getString("appId", "");
        String packageName;
        switch (appId) {
            case "whatsapp": packageName = "com.whatsapp"; break;
            case "youtube": packageName = "com.google.android.youtube"; break;
            case "chrome": packageName = "com.android.chrome"; break;
            case "gmail": packageName = "com.google.android.gm"; break;
            case "maps": packageName = "com.google.android.apps.maps"; break;
            default:
                call.reject("App is not in the MRUNEEL launch allowlist");
                return;
        }
        try {
            Intent launch = getContext().getPackageManager().getLaunchIntentForPackage(packageName);
            if (launch == null) {
                call.reject("The selected app is not installed or Android did not expose its launch intent");
                return;
            }
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(launch);
            JSObject result = new JSObject();
            result.put("opened", true);
            result.put("appId", appId);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Android could not launch the selected app", e);
        }
    }

    @PluginMethod
    public void openSystemScreen(PluginCall call) {
        String target = call.getString("target", "");
        Intent intent;
        switch (target) {
            case "settings": intent = new Intent(Settings.ACTION_SETTINGS); break;
            case "wifi": intent = new Intent(Settings.ACTION_WIFI_SETTINGS); break;
            case "bluetooth": intent = new Intent(Settings.ACTION_BLUETOOTH_SETTINGS); break;
            case "camera": intent = new Intent("android.media.action.IMAGE_CAPTURE"); break;
            case "dialer": intent = new Intent(Intent.ACTION_DIAL); break;
            case "messages": intent = new Intent(Intent.ACTION_SENDTO, android.net.Uri.parse("smsto:")); break;
            case "display": intent = new Intent(Settings.ACTION_DISPLAY_SETTINGS); break;
            case "sound": intent = new Intent(Settings.ACTION_SOUND_SETTINGS); break;
            case "battery": intent = new Intent(Settings.ACTION_BATTERY_SAVER_SETTINGS); break;
            case "location": intent = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS); break;
            case "notifications":
                if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                    intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                    intent.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
                } else {
                    intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            android.net.Uri.parse("package:" + getContext().getPackageName()));
                }
                break;
            default:
                call.reject("System screen is not in the MRUNEEL allowlist");
                return;
        }
        try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject result = new JSObject();
            result.put("opened", true);
            result.put("target", target);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Android could not open the requested system screen", e);
        }
    }

    private boolean isAccessibilityEnabled() {
        String enabled = Settings.Secure.getString(
                getContext().getContentResolver(),
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (TextUtils.isEmpty(enabled)) return false;
        String target = getContext().getPackageName() + "/" +
                MruneelAccessibilityService.class.getName();
        TextUtils.SimpleStringSplitter splitter = new TextUtils.SimpleStringSplitter(':');
        splitter.setString(enabled);
        while (splitter.hasNext()) {
            if (target.equalsIgnoreCase(splitter.next())) return true;
        }
        return false;
    }
}
