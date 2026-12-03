import {
  adjustMediaVolumeStep,
  openAllowedSystemScreen,
  openDeveloperOptionsScreen,
  openInstalledAppByName,
} from './systemControl';

export type DeviceControlIntent =
  | { type: 'open-screen'; target: string }
  | { type: 'developer-options' }
  | { type: 'volume'; direction: 1 | -1 }
  | { type: 'open-app'; appName: string };

const SCREEN_COMMANDS: Array<{ target: string; patterns: RegExp[] }> = [
  { target: 'settings', patterns: [/^(?:open )?settings(?: उघड)?$/, /^सेटिंग्स उघड$/] },
  { target: 'wifi', patterns: [/^(?:open )?(?:wi-?fi|wifi) settings$/, /^wifi settings उघड$/, /^वाय.?फाय सेटिंग्स उघड$/] },
  { target: 'bluetooth', patterns: [/^(?:open )?bluetooth settings$/, /^bluetooth settings उघड$/] },
  { target: 'display', patterns: [/^(?:open )?(?:display|brightness) settings$/, /^brightness settings उघड$/, /^display settings उघड$/, /^ब्राइटनेस सेटिंग्स उघड$/] },
  { target: 'sound', patterns: [/^(?:open )?(?:sound|audio) settings$/, /^sound settings उघड$/, /^आवाज सेटिंग्स उघड$/] },
  { target: 'battery', patterns: [/^(?:open )?battery settings$/, /^battery settings उघड$/, /^बॅटरी सेटिंग्स उघड$/] },
  { target: 'location', patterns: [/^(?:open )?location settings$/, /^location settings उघड$/, /^लोकेशन सेटिंग्स उघड$/] },
  { target: 'notifications', patterns: [/^(?:open )?notification settings$/, /^notification settings उघड$/, /^नोटिफिकेशन सेटिंग्स उघड$/] },
];

export function parseDeviceControlIntent(input: string): DeviceControlIntent | null {
  const value = input.trim().toLowerCase().replace(/[.!?]+$/g, '').replace(/\\s+/g, ' ');
  if (/^(?:open )?(?:developer options|developer settings)$|^developer options उघड$|^डेव्हलपर ऑप्शन्स उघड$/.test(value)) {
    return { type: 'developer-options' };
  }
  if (/^(?:volume up|आवाज वाढव|volume vadhav|awaj vadhav)$/.test(value)) return { type: 'volume', direction: 1 };
  if (/^(?:volume down|आवाज कमी कर|volume kami kar|awaj kami kar)$/.test(value)) return { type: 'volume', direction: -1 };
  for (const item of SCREEN_COMMANDS) {
    if (item.patterns.some(pattern => pattern.test(value))) return { type: 'open-screen', target: item.target };
  }
  const app = value.match(/^(?:open app|launch app|अॅप उघड|app ughad)\\s+(.{1,50})$/);
  if (app) return { type: 'open-app', appName: app[1].trim() };
  return null;
}

export async function executeDeviceControlIntent(intent: DeviceControlIntent): Promise<string> {
  if (intent.type === 'developer-options') {
    const result = await openDeveloperOptionsScreen();
    return result.message;
  }
  if (intent.type === 'open-screen') {
    const result = await openAllowedSystemScreen(intent.target);
    return result.message;
  }
  if (intent.type === 'volume') {
    const result = await adjustMediaVolumeStep(intent.direction);
    return result.message;
  }
  const result = await openInstalledAppByName(intent.appName);
  return result.message;
}
