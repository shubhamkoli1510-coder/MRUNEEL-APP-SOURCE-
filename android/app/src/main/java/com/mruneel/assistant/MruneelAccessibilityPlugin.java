package com.mruneel.assistant;

import android.content.Intent;
import android.provider.Settings;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.mruneel.assistant.accessibility.MruneelAccessibilityService;

@CapacitorPlugin(name = "MruneelAccessibility")
public class MruneelAccessibilityPlugin extends Plugin {
    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(new com.getcapacitor.JSObject()
            .put("enabled", MruneelAccessibilityService.isEnabled(getContext())));
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve(new com.getcapacitor.JSObject().put("opened", true));
        } catch (Exception e) { call.reject("Could not open Accessibility settings", e); }
    }

    @PluginMethod
    public void globalAction(PluginCall call) {
        String action = call.getString("action", "");
        if (!MruneelAccessibilityService.isEnabled(getContext())) {
            call.reject("Enable MRUNEEL Accessibility in Android Settings first"); return;
        }
        boolean success = MruneelAccessibilityService.globalAction(action);
        if (!success) { call.reject("Accessibility service unavailable or unsupported action"); return; }
        call.resolve(new com.getcapacitor.JSObject().put("success", true).put("action", action));
    }

    @PluginMethod
    public void tapLabel(PluginCall call) {
        String label = call.getString("label", "");
        if (label.trim().isEmpty() || label.length() > 120) { call.reject("Provide an exact visible label (max 120 characters)"); return; }
        if (!MruneelAccessibilityService.isSafeTapLabel(label)) { call.reject("This label may trigger a sensitive action; tap was blocked"); return; }
        if (!MruneelAccessibilityService.isEnabled(getContext())) {
            call.reject("Enable MRUNEEL Accessibility in Android Settings first"); return;
        }
        boolean success = MruneelAccessibilityService.tapExactLabel(label);
        if (!success) { call.reject("No enabled clickable element matched that exact label"); return; }
        call.resolve(new com.getcapacitor.JSObject().put("success", true).put("label", label));
    }

    @PluginMethod
    public void scroll(PluginCall call) {
        String direction = call.getString("direction", "");
        if (!direction.equalsIgnoreCase("up") && !direction.equalsIgnoreCase("down")) { call.reject("Direction must be up or down"); return; }
        if (!MruneelAccessibilityService.isEnabled(getContext())) {
            call.reject("Enable MRUNEEL Accessibility in Android Settings first"); return;
        }
        boolean success = MruneelAccessibilityService.scroll(direction);
        if (!success) { call.reject("No scrollable screen element found"); return; }
        call.resolve(new com.getcapacitor.JSObject().put("success", true).put("direction", direction));
    }
}
