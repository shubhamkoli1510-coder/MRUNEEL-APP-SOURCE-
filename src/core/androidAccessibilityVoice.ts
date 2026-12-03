import { Capacitor, registerPlugin } from '@capacitor/core';

export type AccessibilityVoiceAction =
  | { type: 'back' | 'home' | 'recents' | 'notifications' }
  | { type: 'open-settings' };

interface AccessibilityNativePlugin {
  getStatus(): Promise<{ accessibilityEnabled: boolean; accessibilityConnected: boolean }>;
  openAccessibilitySettings(): Promise<void>;
  performAllowedAction(options: { action: string }): Promise<{ success: boolean }>;
}
const NativeAccessibility = registerPlugin<AccessibilityNativePlugin>('SystemControl');

export function parseAccessibilityVoiceAction(text: string): AccessibilityVoiceAction | null {
  const normalized = text.trim().toLowerCase().replace(/[.!?]+$/g, '');
  if (/^(back|go back|मागे जा|मागे|परत जा)$/.test(normalized)) return { type: 'back' };
  if (/^(home|go home|होम|होमला जा|मुख्य स्क्रीन)$/.test(normalized)) return { type: 'home' };
  if (/^(recent apps|open recents|recents|अलीकडील अॅप्स|recent apps दाखव)$/.test(normalized)) return { type: 'recents' };
  if (/^(notifications|show notifications|सूचना दाखव|notification panel)$/.test(normalized)) return { type: 'notifications' };
  if (/^(accessibility settings|open accessibility settings|अॅक्सेसिबिलिटी सेटिंग्स उघड|accessibility उघड)$/.test(normalized)) return { type: 'open-settings' };
  // Scroll gestures and label taps are intentionally not exposed: the native service does not implement them.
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
      await NativeAccessibility.openAccessibilitySettings();
      return 'Android Accessibility Settings उघडली. MRUNEEL service तू स्वतः enable कर; Android परवानगी आपोआप देत नाही.';
    }
    const state = await NativeAccessibility.getStatus();
    if (!state.accessibilityEnabled || !state.accessibilityConnected) {
      await NativeAccessibility.openAccessibilitySettings();
      return 'MRUNEEL Accessibility service बंद किंवा जोडलेली नाही. Settings मध्ये ती manually enable कर आणि पुन्हा command दे.';
    }
    const nativeAction: Record<string, string> = {
      back: 'BACK',
      home: 'HOME',
      recents: 'RECENTS',
      notifications: 'NOTIFICATIONS',
    };
    const result = await NativeAccessibility.performAllowedAction({ action: nativeAction[action.type] });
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
