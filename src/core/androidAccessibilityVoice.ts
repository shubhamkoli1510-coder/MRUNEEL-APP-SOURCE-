import { Capacitor, registerPlugin } from '@capacitor/core';

export type AccessibilityVoiceAction =
  | { type: 'back' | 'home' | 'recents' | 'notifications' }
  | { type: 'scroll'; direction: 'up' | 'down' }
  | { type: 'tap-label'; label: string }
  | { type: 'open-settings' };

interface AccessibilityNativePlugin {
  status(): Promise<{ enabled: boolean }>;
  openSettings(): Promise<{ opened: boolean }>;
  globalAction(options: { action: string }): Promise<{ success: boolean; action: string }>;
  scroll(options: { direction: 'up' | 'down' }): Promise<{ success: boolean; direction: string }>;
  tapLabel(options: { label: string }): Promise<{ success: boolean; label: string }>;
}
const NativeAccessibility = registerPlugin<AccessibilityNativePlugin>('MruneelAccessibility');

// Conservative, multilingual blocking for risky tap targets.
const UNSAFE_TAP_LABEL = /\b(delete|remove|send|share|pay|payment|purchase|buy|call|dial|logout|log out|sign out|uninstall|erase|reset|confirm|submit|allow|accept|grant|approve|continue|proceed|ok|okay|yes|done|save|install|enable|disable|permission|password|passcode|otp|verification|transfer|withdraw|cancel subscription|subscribe|unsubscribe|turn on|turn off|switch on|switch off|agree|authorize|revoke|block|unblock)\b|(?:हटव|हटवा|मिटव|पाठव|पाठवा|शेअर|सेंड|कॉल|फोन|खरेदी|पैसे|पेमेंट|परवानगी|मान्य|मंजूर|स्वीकार|पुष्टी|होय|हो|ठीक|चालू|सुरू|बंद|थांबव|रद्द|सबमिट|जतन|सेव्ह|इन्स्टॉल|अनइन्स्टॉल|बदल|हस्तांतर|सदस्यता|पासवर्ड|ओटीपी|डिलीट)/i;

export function parseAccessibilityVoiceAction(text: string): AccessibilityVoiceAction | null {
  const normalized = text.trim().toLowerCase().replace(/[.!?]+$/g, '');
  if (/^(back|go back|मागे जा|मागे|परत जा)$/.test(normalized)) return { type: 'back' };
  if (/^(home|go home|होम|होमला जा|मुख्य स्क्रीन)$/.test(normalized)) return { type: 'home' };
  if (/^(recent apps|open recents|recents|अलीकडील अॅप्स|recent apps दाखव)$/.test(normalized)) return { type: 'recents' };
  if (/^(notifications|show notifications|सूचना दाखव|notification panel)$/.test(normalized)) return { type: 'notifications' };
  if (/^(scroll up|वर स्क्रोल|वर जा)$/.test(normalized)) return { type: 'scroll', direction: 'up' };
  if (/^(scroll down|खाली स्क्रोल|खाली जा)$/.test(normalized)) return { type: 'scroll', direction: 'down' };
  const labelMatch = normalized.match(/^(?:tap|click|press|टॅप|दाब)\s+(.{1,120})$/);
  if (labelMatch) {
    const label = labelMatch[1].trim();
    if (!label || UNSAFE_TAP_LABEL.test(label)) return null;
    return { type: 'tap-label', label };
  }
  if (/^(accessibility settings|open accessibility settings|अॅक्सेसिबिलिटी सेटिंग्स उघड|accessibility उघड)$/.test(normalized)) return { type: 'open-settings' };
  return null;
}

export function accessibilityActionSucceeded(success: boolean, actionDescription: string): string {
  return success ? actionDescription : 'Android ने कृती पूर्ण झाल्याची पुष्टी दिली नाही; कृती यशस्वी झाली असे समजू नको.';
}

export async function executeAccessibilityVoiceAction(action: AccessibilityVoiceAction): Promise<string> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return 'ही फोन-control कृती Android APK मध्येच उपलब्ध आहे.';
  }
  try {
    if (action.type === 'open-settings') {
      const result = await NativeAccessibility.openSettings();
      return result.opened
        ? 'Android Accessibility Settings उघडली. MRUNEEL Accessibility स्वतः enable कर; Android परवानगी आपोआप देत नाही.'
        : accessibilityActionSucceeded(false, '');
    }
    const state = await NativeAccessibility.status();
    if (!state.enabled) {
      const opened = await NativeAccessibility.openSettings();
      return opened.opened
        ? 'MRUNEEL Accessibility बंद आहे. Settings उघडल्या आहेत—तू service manually enable केल्यावर command पुन्हा सांग.'
        : accessibilityActionSucceeded(false, '');
    }
    if (action.type === 'scroll') {
      const result = await NativeAccessibility.scroll({ direction: action.direction });
      return accessibilityActionSucceeded(result.success, action.direction === 'up' ? 'स्क्रीन वर scroll केलं.' : 'स्क्रीन खाली scroll केलं.');
    }
    if (action.type === 'tap-label') {
      const result = await NativeAccessibility.tapLabel({ label: action.label });
      return accessibilityActionSucceeded(result.success, `“${action.label}” या exact दिसणाऱ्या मजकुरावर tap केलं.`);
    }
    const result = await NativeAccessibility.globalAction({ action: action.type });
    const replies: Record<string, string> = {
      back: 'Back केलं.',
      home: 'Home स्क्रीन उघडली.',
      recents: 'Recent Apps उघडले.',
      notifications: 'Notifications panel उघडलं.',
    };
    return accessibilityActionSucceeded(result.success, replies[action.type]);
  } catch {
    return 'Android Accessibility कृतीमध्ये error आला. कृती पूर्ण झाली असे मी सांगू शकत नाही.';
  }
}
