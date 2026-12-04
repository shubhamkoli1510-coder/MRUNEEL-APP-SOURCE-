import { Capacitor, registerPlugin } from '@capacitor/core';

export type AccessibilityVoiceAction =
  | { type: 'back' | 'home' | 'recents' | 'notifications' | 'quick-settings' }
  | { type: 'open-settings' }
  | { type: 'inspect-screen' }
  | { type: 'tap-label'; label: string }
  | { type: 'scroll'; direction: 'forward' | 'backward' };

interface AccessibilityNativePlugin {
  getStatus(): Promise<{ accessibilityEnabled: boolean; accessibilityConnected: boolean }>;
  openAccessibilitySettings(): Promise<void>;
  performAllowedAction(options: { action: string }): Promise<{ success: boolean }>;
  getVisibleScreenLabels(): Promise<{ labels: string[]; count: number }>;
  tapVisibleLabel(options: { label: string }): Promise<{ success: boolean; reason?: string }>;
  scrollVisibleScreen(options: { direction: 'forward' | 'backward' }): Promise<{ success: boolean }>;
}
const NativeAccessibility = registerPlugin<AccessibilityNativePlugin>('SystemControl');

export function parseAccessibilityVoiceAction(text: string): AccessibilityVoiceAction | null {
  const normalized = text.trim().toLowerCase().replace(/[.!?]+$/g, '');
  if (/^(back|go back|मागे जा|मागे|परत जा)$/.test(normalized)) return { type: 'back' };
  if (/^(home|go home|होम|होमला जा|मुख्य स्क्रीन)$/.test(normalized)) return { type: 'home' };
  if (/^(recent apps|open recents|recents|अलीकडील अॅप्स|recent apps दाखव)$/.test(normalized)) return { type: 'recents' };
  if (/^(notifications|show notifications|सूचना दाखव|notification panel)$/.test(normalized)) return { type: 'notifications' };
  if (/^(quick settings|open quick settings|quick panel|क्विक सेटिंग्स उघड|quick settings उघड)$/.test(normalized)) return { type: 'quick-settings' };
  if (/^(accessibility settings|open accessibility settings|अॅक्सेसिबिलिटी सेटिंग्स उघड|accessibility उघड)$/.test(normalized)) return { type: 'open-settings' };
  if (/^(read screen|inspect screen|what is on screen|screen var kay ahe|screen vach|kay disat ahe|स्क्रीन वाच|स्क्रीनवर काय आहे)$/.test(normalized)) return { type: 'inspect-screen' };
  const marathiTap = normalized.match(/^(?:टॅप कर|दाब|tap kar|button dab)\s+(.{1,100})$/);
  if (marathiTap && !isProtectedTapLabel(marathiTap[1])) return { type: 'tap-label', label: marathiTap[1].trim() };
  const tapMatch = normalized.match(/^(?:tap|click|press)\s+(.{1,100})$/);
  if (tapMatch && !isProtectedTapLabel(tapMatch[1])) return { type: 'tap-label', label: tapMatch[1].trim() };
  if (/^(scroll down|scroll khali|khali scroll|खाली स्क्रोल|खाली जा)$/.test(normalized)) return { type: 'scroll', direction: 'forward' };
  if (/^(scroll up|scroll var|var scroll|वर स्क्रोल|वर जा)$/.test(normalized)) return { type: 'scroll', direction: 'backward' };
  return null;
}

function isProtectedTapLabel(label: string): boolean {
  const value = label.trim();
  return !value || /\b(delete|send|pay|confirm|allow|accept|install|save|yes|ok|grant|permission|buy|purchase|transfer|share|remove|logout|log out|submit|call|continue)\b|हटवा|पाठवा|पैसे भरा|खरेदी|परवानगी|मान्य करा|होय|जतन करा|काढून टाका|पुढे/i.test(value);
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
    if (action.type === 'inspect-screen') {
      const snapshot = await NativeAccessibility.getVisibleScreenLabels();
      return snapshot.labels.length
        ? 'स्क्रीनवर दिसणारे मजकूर/लेबल: ' + snapshot.labels.slice(0, 40).join(' | ')
        : 'सध्या वाचता येण्यासारखा मजकूर दिसत नाही.';
    }
    if (action.type === 'tap-label') {
      const result = await NativeAccessibility.tapVisibleLabel({ label: action.label });
      return result.success
        ? action.label + ' बटण टॅप केले.'
        : 'तो एकमेव सुरक्षित clickable बटण म्हणून सापडला नाही; कृती केली नाही.';
    }
    if (action.type === 'scroll') {
      const result = await NativeAccessibility.scrollVisibleScreen({ direction: action.direction });
      return result.success ? 'स्क्रीन स्क्रोल केली.' : 'स्क्रोल करण्यासारखा भाग सापडला नाही.';
    }
    const nativeAction: Record<string, string> = {
      back: 'BACK',
      home: 'HOME',
      recents: 'RECENTS',
      notifications: 'NOTIFICATIONS',
      'quick-settings': 'QUICK_SETTINGS',
    };
    const result = await NativeAccessibility.performAllowedAction({ action: nativeAction[action.type] });
    const replies: Record<string, string> = {
      back: 'Back केलं.',
      home: 'Home स्क्रीन उघडली.',
      recents: 'Recent Apps उघडले.',
      notifications: 'Notifications panel उघडलं.',
      'quick-settings': 'Quick Settings panel उघडलं.',
    };
    return accessibilityActionSucceeded(result.success, replies[action.type]);
  } catch {
    return 'Android Accessibility कृतीमध्ये error आला. कृती पूर्ण झाली असे मी सांगू शकत नाही.';
  }
}
