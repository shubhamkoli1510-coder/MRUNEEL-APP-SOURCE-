import { Capacitor, registerPlugin } from '@capacitor/core';

interface SystemControlNative {
  getInstalledApps(): Promise<{ apps: Array<{ name: string }>; count: number }>;
  openApp(options: { appId: string }): Promise<{ opened: boolean; appId: string }>;
  openInstalledAppByName(options: { appName: string }): Promise<{ opened: boolean; appName: string }>;
  openSystemScreen(options: { target: string }): Promise<{ opened: boolean; target: string }>;
  adjustMediaVolumeStep(options: { direction: 1 | -1 }): Promise<{ success: boolean; direction: number }>;
  startWakeWordService(): Promise<{ enabled: boolean }>;
  stopWakeWordService(): Promise<{ enabled: boolean }>;
  consumePendingWakeWordText(): Promise<{ text: string }>;
  setWakeWordListening(options: { enabled: boolean }): Promise<{ listening: boolean }>;
  openDialer(options: { phoneNumber: string }): Promise<{ opened: boolean }>;
  openSmsComposer(options: { phoneNumber: string; message: string }): Promise<{ opened: boolean }>;
  openDeveloperOptions(): Promise<void>;
}

const SystemControl = registerPlugin<SystemControlNative>('SystemControl');

const APP_IDS = new Set(['whatsapp', 'youtube', 'chrome', 'gmail', 'maps']);
const SCREEN_IDS = new Set(['settings', 'wifi', 'bluetooth', 'camera', 'dialer', 'messages', 'display', 'sound', 'battery', 'location', 'notifications']);


export async function getInstalledAppNames(): Promise<{ apps: string[]; message: string }> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return { apps: [], message: 'Installed app discovery Android APK मध्येच उपलब्ध आहे.' };
  }
  try {
    const result = await SystemControl.getInstalledApps();
    const apps = Array.isArray(result.apps)
      ? result.apps.map(item => item?.name).filter((name): name is string => typeof name === 'string' && !!name.trim())
      : [];
    return { apps, message: apps.length
      ? apps.length + ' launcher-visible apps सापडले. ही यादी फक्त या फोनवर वाचली जाते.'
      : 'Launcher-visible apps सापडले नाहीत.' };
  } catch {
    return { apps: [], message: 'Android installed app names वाचू शकला नाही.' };
  }
}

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


export async function openDeveloperOptionsScreen(): Promise<{ opened: boolean; message: string }> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return { opened: false, message: 'Developer Options Android APK मध्येच उपलब्ध आहेत.' };
  }
  try {
    await SystemControl.openDeveloperOptions();
    return { opened: true, message: 'Developer Options स्क्रीन उघडली. सुरक्षिततेचे switches तू तपासूनच बदल.' };
  } catch {
    return { opened: false, message: 'Developer Options उघडता आले नाहीत.' };
  }
}

export async function adjustMediaVolumeStep(direction: number): Promise<{ success: boolean; message: string }> {
  if (direction !== 1 && direction !== -1) return { success: false, message: 'फक्त एक पायरी volume बदलता येतो.' };
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return { success: false, message: 'Volume control Android APK मध्येच उपलब्ध आहे.' };
  }
  try {
    const result = await SystemControl.adjustMediaVolumeStep({ direction });
    return result.success
      ? { success: true, message: direction === 1 ? 'मीडिया आवाज एक पायरी वाढवला.' : 'मीडिया आवाज एक पायरी कमी केला.' }
      : { success: false, message: 'Android ने volume बदलल्याची पुष्टी दिली नाही.' };
  } catch {
    return { success: false, message: 'Android media volume बदलू शकला नाही.' };
  }
}

function validPhoneNumber(phoneNumber: string): boolean {
  return /^\+?\d{7,15}$/.test(phoneNumber);
}

export async function openDialerForConfirmation(phoneNumber: string): Promise<{ opened: boolean; message: string }> {
  if (!validPhoneNumber(phoneNumber)) return { opened: false, message: 'फोन नंबर योग्य नाही.' };
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return { opened: false, message: 'Dialer सुविधा Android APK मध्येच उपलब्ध आहे.' };
  }
  try {
    const result = await SystemControl.openDialer({ phoneNumber });
    return result.opened
      ? { opened: true, message: 'Dialer उघडला आहे. नंबर तपासून Call तूच दाब.' }
      : { opened: false, message: 'Dialer उघडता आला नाही.' };
  } catch {
    return { opened: false, message: 'Android Dialer उघडू शकला नाही.' };
  }
}

export async function openSmsComposerForConfirmation(phoneNumber: string, message: string): Promise<{ opened: boolean; message: string }> {
  if (!validPhoneNumber(phoneNumber) || !message.trim() || message.length > 500) {
    return { opened: false, message: 'फोन नंबर किंवा SMS मजकूर योग्य नाही.' };
  }
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return { opened: false, message: 'SMS composer Android APK मध्येच उपलब्ध आहे.' };
  }
  try {
    const result = await SystemControl.openSmsComposer({ phoneNumber, message });
    return result.opened
      ? { opened: true, message: 'SMS तयार आहे. मजकूर तपासून Send तूच दाब; अजून पाठवलेला नाही.' }
      : { opened: false, message: 'SMS composer उघडता आला नाही.' };
  } catch {
    return { opened: false, message: 'Android Messages उघडू शकला नाही.' };
  }
}

export async function openInstalledAppByName(appName: string): Promise<{ opened: boolean; message: string }> {
  const name = appName.trim();
  if (!name || name.length > 50) return { opened: false, message: 'अॅपचं नाव योग्य नाही.' };
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return { opened: false, message: 'Installed app launch Android APK मध्येच उपलब्ध आहे.' };
  }
  try {
    const result = await SystemControl.openInstalledAppByName({ appName: name });
    return result.opened
      ? { opened: true, message: name + ' उघडण्याची विनंती Android ने स्वीकारली.' }
      : { opened: false, message: name + ' नावाचं launcher app सापडलं नाही.' };
  } catch {
    return { opened: false, message: name + ' अॅप उघडता आलं नाही.' };
  }
}

export async function setWakeWordForegroundServiceEnabled(enabled: boolean): Promise<{ success: boolean; message: string }> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return { success: false, message: 'Background wake-word service फक्त Android APK मध्ये उपलब्ध आहे.' };
  }
  try {
    const result = enabled
      ? await SystemControl.startWakeWordService()
      : await SystemControl.stopWakeWordService();
    return result.enabled === enabled
      ? { success: true, message: enabled
          ? 'MRUNEEL foreground wake-word service सुरू करण्याची विनंती स्वीकारली. कायम 24/7 चालण्याची हमी Android देत नाही.'
          : 'MRUNEEL background wake-word service बंद केली.' }
      : { success: false, message: 'Android ने wake-word स्थितीची पुष्टी दिली नाही.' };
  } catch (error) {
    const detail = error instanceof Error ? error.message : '';
    return { success: false, message: detail || 'Microphone आणि Notifications परवानगी तपासून पुन्हा प्रयत्न कर.' };
  }
}

export async function consumePendingWakeWordText(): Promise<string> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return '';
  try {
    const result = await SystemControl.consumePendingWakeWordText();
    return typeof result.text === 'string' ? result.text : '';
  } catch {
    return '';
  }
}

export async function setNativeWakeWordListening(enabled: boolean): Promise<void> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
  try {
    await SystemControl.setWakeWordListening({ enabled });
  } catch {
    // The service may not be running yet; the explicit settings toggle controls startup.
  }
}
