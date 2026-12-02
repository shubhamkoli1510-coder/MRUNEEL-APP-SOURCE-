package com.mruneel.assistant;

import android.accessibilityservice.AccessibilityService;
import android.view.accessibility.AccessibilityEvent;

/**
 * User-enabled, transparent accessibility bridge.
 * It does not inspect screen text, capture content, or automate arbitrary taps.
 */
public class MruneelAccessibilityService extends AccessibilityService {
    private static volatile MruneelAccessibilityService instance;

    public static boolean isConnected() {
        return instance != null;
    }

    public static boolean performAllowedAction(String action) {
        MruneelAccessibilityService service = instance;
        if (service == null || action == null) return false;
        final int globalAction;
        switch (action) {
            case "BACK": globalAction = GLOBAL_ACTION_BACK; break;
            case "HOME": globalAction = GLOBAL_ACTION_HOME; break;
            case "RECENTS": globalAction = GLOBAL_ACTION_RECENTS; break;
            case "NOTIFICATIONS": globalAction = GLOBAL_ACTION_NOTIFICATIONS; break;
            case "QUICK_SETTINGS": globalAction = GLOBAL_ACTION_QUICK_SETTINGS; break;
            default: return false;
        }
        return service.performGlobalAction(globalAction);
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        instance = this;
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        // Intentionally do not read or store screen content.
    }

    @Override
    public void onInterrupt() {
        // No ongoing gesture or content operation to interrupt.
    }

    @Override
    public void onDestroy() {
        if (instance == this) instance = null;
        super.onDestroy();
    }
}
