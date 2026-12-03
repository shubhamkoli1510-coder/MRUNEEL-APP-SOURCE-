package com.mruneel.assistant;

import android.accessibilityservice.AccessibilityService;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * User-enabled, on-demand accessibility bridge.
 * Screen text is read only when the app explicitly requests a snapshot.
 * It is returned to the app caller and is never persisted or uploaded here.
 */
public class MruneelAccessibilityService extends AccessibilityService {
    private static volatile MruneelAccessibilityService instance;
    private static final int MAX_NODES = 100;
    private static final int MAX_LABELS = 40;
    private static final int MAX_DEPTH = 12;
    private static final int MAX_TEXT_LENGTH = 160;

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

    /** Returns a bounded snapshot of visible, non-editable, non-password labels. */
    public static List<String> readVisibleLabels() {
        MruneelAccessibilityService service = instance;
        List<String> labels = new ArrayList<>();
        if (service == null) return labels;
        AccessibilityNodeInfo root = service.getRootInActiveWindow();
        if (root == null) return labels;
        Set<String> unique = new LinkedHashSet<>();
        service.traversalCount = 0;
        service.collectVisibleLabels(root, 0, 0, unique);
        service.traversalCount = 0;
        root.recycle();
        labels.addAll(unique);
        return labels;
    }

    private void collectVisibleLabels(AccessibilityNodeInfo node, int depth, int ignored, Set<String> labels) {
        if (node == null || depth > MAX_DEPTH || labels.size() >= MAX_LABELS) return;
        if (++traversalCount > MAX_NODES) return;
        if (node.isVisibleToUser() && !node.isPassword() && !node.isEditable()) {
            addLabel(labels, node.getText());
            addLabel(labels, node.getContentDescription());
        }
        for (int i = 0; i < node.getChildCount() && traversalCount <= MAX_NODES; i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                collectVisibleLabels(child, depth + 1, 0, labels);
                child.recycle();
            }
        }
    }

    private int traversalCount = 0;

    private static void addLabel(Set<String> labels, CharSequence raw) {
        if (raw == null || labels.size() >= MAX_LABELS) return;
        String value = raw.toString().trim().replaceAll("\\s+", " ");
        if (!value.isEmpty() && value.length() <= MAX_TEXT_LENGTH) labels.add(value);
    }

    /** Click only one unique, exact visible label; never click editable/password nodes. */
    public static boolean tapVisibleLabel(String requestedLabel) {
        MruneelAccessibilityService service = instance;
        if (service == null || requestedLabel == null || requestedLabel.trim().isEmpty()
                || isProtectedActionLabel(requestedLabel.trim())) return false;
        AccessibilityNodeInfo root = service.getRootInActiveWindow();
        if (root == null) return false;
        List<AccessibilityNodeInfo> matches = new ArrayList<>();
        service.traversalCount = 0;
        service.findExactLabelMatches(root, requestedLabel.trim(), 0, matches);
        boolean success = false;
        if (matches.size() == 1) {
            AccessibilityNodeInfo target = matches.get(0);
            AccessibilityNodeInfo clickable = target;
            while (clickable != null && !clickable.isClickable()) {
                clickable = clickable.getParent();
            }
            if (clickable != null && clickable.isEnabled() && clickable.isVisibleToUser()
                    && !clickable.isPassword() && !clickable.isEditable()) {
                success = clickable.performAction(AccessibilityNodeInfo.ACTION_CLICK);
            }
            if (clickable != null && clickable != target) clickable.recycle();
        }
        for (AccessibilityNodeInfo match : matches) match.recycle();
        root.recycle();
        service.traversalCount = 0;
        return success;
    }

    private void findExactLabelMatches(AccessibilityNodeInfo node, String requested, int depth,
                                       List<AccessibilityNodeInfo> matches) {
        if (node == null || depth > MAX_DEPTH || matches.size() > 1 || traversalCount++ > MAX_NODES) return;
        if (node.isVisibleToUser() && !node.isPassword() && !node.isEditable()) {
            if (equalsLabel(node.getText(), requested) || equalsLabel(node.getContentDescription(), requested)) {
                matches.add(AccessibilityNodeInfo.obtain(node));
            }
        }
        for (int i = 0; i < node.getChildCount() && matches.size() <= 1; i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                findExactLabelMatches(child, requested, depth + 1, matches);
                child.recycle();
            }
        }
    }

    private static boolean equalsLabel(CharSequence value, String requested) {
        return value != null && value.toString().trim().toLowerCase(Locale.ROOT)
                .equals(requested.toLowerCase(Locale.ROOT));
    }

    private static boolean isProtectedActionLabel(String label) {
        String value = label == null ? "" : label.toLowerCase(Locale.ROOT);
        String[] blocked = {
                "delete", "send", "pay", "confirm", "allow", "accept", "install",
                "save", "yes", "ok", "grant", "permission", "buy", "purchase",
                "transfer", "share", "remove", "logout", "log out", "submit", "call",
                "हटवा", "पाठवा", "पैसे भरा", "खरेदी", "परवानगी", "मान्य करा",
                "होय", "जतन करा", "काढून टाका"
        };
        for (String term : blocked) {
            if (value.equals(term) || value.contains(term)) return true;
        }
        return false;
    }

    /** Scrolls the first visible scrollable container in the requested direction. */
    public static boolean scrollVisibleScreen(boolean forward) {
        MruneelAccessibilityService service = instance;
        if (service == null) return false;
        AccessibilityNodeInfo root = service.getRootInActiveWindow();
        if (root == null) return false;
        service.traversalCount = 0;
        boolean success = service.scrollFirstContainer(root, forward, 0);
        root.recycle();
        service.traversalCount = 0;
        return success;
    }

    private boolean scrollFirstContainer(AccessibilityNodeInfo node, boolean forward, int depth) {
        if (node == null || depth > MAX_DEPTH || traversalCount++ > MAX_NODES) return false;
        if (node.isVisibleToUser() && node.isScrollable() && node.isEnabled()) {
            return node.performAction(forward
                    ? AccessibilityNodeInfo.ACTION_SCROLL_FORWARD
                    : AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD);
        }
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                boolean done = scrollFirstContainer(child, forward, depth + 1);
                child.recycle();
                if (done) return true;
            }
        }
        return false;
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        instance = this;
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        // Events are deliberately not inspected, logged, or retained.
    }

    @Override
    public void onInterrupt() {
        // No continuous capture or gesture is running.
    }

    @Override
    public void onDestroy() {
        if (instance == this) instance = null;
        super.onDestroy();
    }
}
