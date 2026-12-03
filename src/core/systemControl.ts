import { Capacitor, registerPlugin } from '@capacitor/core';

interface SystemControlNative {
  openApp(options: { appId: string }): Promise<{ opened: boolean; appId: string }>;
  openSystemScreen(options: { target: string }): Promise<{ opened: boolean; target: string }>;
}

const SystemControl = registerPlugin<SystemControlNative>('SystemControl');

const APP_IDS = new Set(['whatsapp', 'youtube', 'chrome', 'gmail', 'maps']);
const SCREEN_IDS = new Set(['settings', 'wifi', 'bluetooth', 'camera', 'dialer', 'messages']);

export async function openAllowlistedApp(appId: string): Promise<{ opened: boolean; message: string }> {
  if (!APP_IDS.has(appId)) return { opened: false, message: 'हा अॅप MRUNEEL च्या सुरक्षित launch यादीत नाही.' };
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return { opened: false, message: 'अॅप उघडण्याची सुविधा Android APK मध्येच उपलब्ध आहे.' };
  }
  try {
    const result = await SystemControl.openApp({ appId });
    return result.opened
      ? { opened: true, message: appId + ' उघडण्याची विनंती Android ने स्वीकारली.' }
      : { opened: false, message: 'Android ने अॅप उघडल्याची पुष्टी दिली नाही.' };
  } catch {
    return { opened: false, message: 'हे अॅप फोनमध्ये नसू शकते किंवा Android ने launch रोखला.' };
  }
}

export async function openAllowedSystemScreen(target: string): Promise<{ opened: boolean; message: string }> {
  if (!SCREEN_IDS.has(target)) return { opened: false, message: 'ही Android स्क्रीन सुरक्षित यादीत नाही.' };
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return { opened: false, message: 'ही सुविधा Android APK मध्येच उपलब्ध आहे.' };
  }
  try {
    const result = await SystemControl.openSystemScreen({ target });
    return result.opened
      ? { opened: true, message: 'Android ' + target + ' स्क्रीन उघडण्याची विनंती स्वीकारली.' }
      : { opened: false, message: 'Android ने स्क्रीन उघडल्याची पुष्टी दिली नाही.' };
  } catch {
    return { opened: false, message: 'Android ही स्क्रीन उघडू शकला नाही.' };
  }
}
