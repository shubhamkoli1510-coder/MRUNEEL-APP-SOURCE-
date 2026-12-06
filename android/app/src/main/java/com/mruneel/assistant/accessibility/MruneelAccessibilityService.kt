package com.mruneel.assistant.accessibility

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.provider.Settings
import android.text.TextUtils
import android.content.ComponentName

/**
 * Opt-in user-enabled bridge. No continuous recording, no content logging,
 * and no automatic actions are triggered by accessibility events.
 */
class MruneelAccessibilityService : AccessibilityService() {
    companion object {
        @Volatile private var active: MruneelAccessibilityService? = null

        @JvmStatic fun isEnabled(context: android.content.Context): Boolean {
            val expected = ComponentName(context, MruneelAccessibilityService::class.java)
            val enabled = Settings.Secure.getString(context.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
            return enabled.split(':').any { ComponentName.unflattenFromString(it) == expected }
        }

        @JvmStatic fun globalAction(action: String): Boolean {
            val service = active ?: return false
            val id = when (action.lowercase()) {
                "back" -> GLOBAL_ACTION_BACK
                "home" -> GLOBAL_ACTION_HOME
                "recents" -> GLOBAL_ACTION_RECENTS
                "notifications" -> GLOBAL_ACTION_NOTIFICATIONS
                else -> return false
            }
            return service.performGlobalAction(id)
        }

        // Defense in depth: direct native-plugin calls must obey the same safety gate.
        @JvmStatic fun isSafeTapLabel(label: String): Boolean {
            if (label.isBlank() || label.length > 120) return false
            val blocked = Regex(
                """(?i)\\b(delete|remove|send|share|pay|payment|purchase|buy|call|dial|logout|log out|sign out|uninstall|erase|reset|confirm|submit|allow|accept|grant|approve|continue|proceed|ok|okay|yes|done|save|install|enable|disable|permission|password|passcode|otp|verification|transfer|withdraw|subscribe|unsubscribe|authorize|revoke|block|unblock|turn on|turn off|switch on|switch off)\\b|हटव|हटवा|मिटव|पाठव|पाठवा|शेअर|सेंड|कॉल|फोन|खरेदी|पैसे|पेमेंट|परवानगी|मान्य|मंजूर|स्वीकार|पुष्टी|होय|ठीक|चालू|सुरू|बंद|थांबव|रद्द|सबमिट|जतन|सेव्ह|इन्स्टॉल|अनइन्स्टॉल|बदल|हस्तांतर|सदस्यता|पासवर्ड|ओटीपी|डिलीट"""
            )
            return !blocked.containsMatchIn(label)
        }

        @JvmStatic fun tapExactLabel(label: String): Boolean {
            val service = active ?: return false
            if (!isSafeTapLabel(label)) return false
            val root = service.rootInActiveWindow ?: return false
            return service.findAndClick(root, label.trim())
        }

        @JvmStatic fun scroll(direction: String): Boolean {
            val service = active ?: return false
            val forward = direction.equals("down", true)
            if (!forward && !direction.equals("up", true)) return false
            val root = service.rootInActiveWindow ?: return false
            return service.scrollFirstScrollable(root, forward)
        }
    }

    override fun onServiceConnected() { active = this }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Events are deliberately not stored, forwarded, or used to trigger actions.
    }

    override fun onInterrupt() { }

    override fun onDestroy() {
        if (active === this) active = null
        super.onDestroy()
    }

    private fun findAndClick(node: AccessibilityNodeInfo, label: String): Boolean {
        val text = node.text?.toString()
        val description = node.contentDescription?.toString()
        if (text != null && text.equals(label, ignoreCase = true) ||
            description != null && description.equals(label, ignoreCase = true)) {
            var candidate: AccessibilityNodeInfo? = node
            var depth = 0
            while (candidate != null && depth < 5) {
                if (candidate.isClickable && candidate.isEnabled) {
                    return candidate.performAction(AccessibilityNodeInfo.ACTION_CLICK)
                }
                candidate = candidate.parent
                depth++
            }
        }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            if (findAndClick(child, label)) return true
        }
        return false
    }

    private fun scrollFirstScrollable(node: AccessibilityNodeInfo, forward: Boolean): Boolean {
        if (node.isScrollable && node.isEnabled) {
            val action = if (forward) AccessibilityNodeInfo.ACTION_SCROLL_FORWARD else AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD
            if (node.performAction(action)) return true
        }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            if (scrollFirstScrollable(child, forward)) return true
        }
        return false
    }
}
