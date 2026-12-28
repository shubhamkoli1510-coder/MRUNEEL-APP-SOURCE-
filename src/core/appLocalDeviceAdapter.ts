import { parseOfflineCommand } from "../utils/offlineEngine";
import type { SupportedLanguage } from "../types/assistant";
import type { TaskAdapter, AdapterResult } from "./taskExecutor";

export interface AppLocalDeviceActions {
  setTorch(enabled: boolean): Promise<{ enabled: boolean }>;
  getBattery(): Promise<{ batteryLevel: number | null; isCharging: boolean | null }>;
  addNote(content: string, title: string): { id: string };
  addReminder(title: string): { id: string };
  openCamera(): void;
  lockApp(): void;
}

/** Adapter for bounded local actions. Unified Core owns approval and execution. */
export function createAppLocalDeviceAdapter(actions: AppLocalDeviceActions, language: SupportedLanguage): TaskAdapter {
  return {
    id: "device_bridge",
    risk: "medium",
    async execute(request): Promise<AdapterResult> {
      const intent = parseOfflineCommand(request, language);
      switch (intent.type) {
        case "TOGGLE_TORCH": {
          const enabled = intent.payload?.state === true;
          const result = await actions.setTorch(enabled);
          return { ok: result.enabled === enabled, summary: result.enabled === enabled ? (enabled ? "Flashlight confirmed ON." : "Flashlight confirmed OFF.") : "Flashlight state did not match the requested state." };
        }
        case "CHECK_BATTERY": {
          const status = await actions.getBattery();
          const percent = status.batteryLevel == null ? null : Math.round(status.batteryLevel * 100);
          return { ok: percent !== null, summary: percent === null ? "Battery status unavailable; no percentage was guessed." : `Battery confirmed at ${percent}%. ${status.isCharging === true ? "Charging." : status.isCharging === false ? "Not charging." : "Charging state unavailable."}` };
        }
        case "ADD_NOTE": {
          const content = typeof intent.payload?.content === "string" ? intent.payload.content : request;
          const title = typeof intent.payload?.title === "string" ? intent.payload.title : "JARVIS Note";
          const saved = actions.addNote(content, title);
          return { ok: Boolean(saved?.id), summary: saved?.id ? "Note saved locally on this device." : "Note could not be saved." };
        }
        case "SET_REMINDER": {
          const title = typeof intent.payload?.title === "string" ? intent.payload.title : request;
          const saved = actions.addReminder(title);
          return { ok: Boolean(saved?.id), summary: saved?.id ? "Reminder saved in the JARVIS local list; no Android notification was scheduled." : "Reminder could not be saved." };
        }
        case "OPEN_CAMERA":
          actions.openCamera();
          return { ok: true, summary: "JARVIS camera panel opened; Android camera permission remains user-controlled." };
        case "LOCK_SYSTEM":
          actions.lockApp();
          return { ok: true, summary: "JARVIS app lock screen opened." };
        default:
          return { ok: false, summary: "Request is not one of the supported local actions; nothing was executed." };
      }
    },
  };
}
