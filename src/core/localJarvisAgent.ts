import { JarvisAgent, type JarvisBrain, type JarvisMemory } from "./autonomousAgent";
import type { OfflineAction } from "../utils/offlineEngine";

export interface LocalJarvisActions {
  setTorch(enabled: boolean): Promise<{ enabled: boolean }>;
  getBattery(): Promise<{ batteryLevel: number | null; isCharging: boolean | null }>;
  addNote(content: string, title: string): { id: string };
  addReminder(title: string): { id: string };
  openCamera(): void;
}

const TOOL_BY_INTENT: Partial<Record<OfflineAction["type"], string>> = {
  TOGGLE_TORCH: "device.torch.set",
  CHECK_BATTERY: "device.battery.read",
  ADD_NOTE: "memory.note.save",
  SET_REMINDER: "memory.reminder.save",
  OPEN_CAMERA: "device.camera.open",
};

/**
 * Builds a per-request agent for the app's already-parsed, low-impact local intents.
 * No network, messaging, calling, payments, sharing, settings mutation, or code-write
 * tools are registered here. A direct user command authorizes only its requested
 * local operation; this agent cannot broaden that consent to other tools.
 */
export function createLocalJarvisAgent(
  intent: OfflineAction,
  actions: LocalJarvisActions,
  approvedMemoryContext = "",
): JarvisAgent {
  const brain: JarvisBrain = {
    async create_plan({ user_input, available_tools }) {
      const tool = TOOL_BY_INTENT[intent.type];
      if (!tool || !available_tools.includes(tool)) return { steps: [] };
      const payload = intent.payload ?? {};
      let args: Record<string, unknown> = {};
      switch (intent.type) {
        case "TOGGLE_TORCH":
          args = { enabled: payload.state === true };
          break;
        case "ADD_NOTE":
          args = {
            content: typeof payload.content === "string" ? payload.content : user_input,
            title: typeof payload.title === "string" ? payload.title : "JARVIS Note",
          };
          break;
        case "SET_REMINDER":
          args = { title: typeof payload.title === "string" ? payload.title : user_input };
          break;
        default:
          break;
      }
      return { steps: [{ tool, arguments: args, description: intent.spokenResponse }] };
    },
    async review_code(_source, options) {
      return { proposalOnly: options.propose_changes_only, changesApplied: false };
    },
  };
  const memory: JarvisMemory = {
    async retrieve() {
      return approvedMemoryContext;
    },
  };
  const agent = new JarvisAgent(brain, memory);

  agent.register_tool({
    name: "device.torch.set",
    description: "Set the phone flashlight to the explicitly requested state.",
    execute: args => actions.setTorch(args.enabled === true),
  });
  agent.register_tool({
    name: "device.battery.read",
    description: "Read current device battery and charging status.",
    execute: () => actions.getBattery(),
  });
  agent.register_tool({
    name: "memory.note.save",
    description: "Save an explicitly dictated note locally on this device.",
    execute: args => actions.addNote(String(args.content ?? ""), String(args.title ?? "JARVIS Note")),
  });
  agent.register_tool({
    name: "memory.reminder.save",
    description: "Save an explicitly requested reminder in the local app list only.",
    execute: args => actions.addReminder(String(args.title ?? "")),
  });
  agent.register_tool({
    name: "device.camera.open",
    description: "Open the app camera panel; Android permissions remain user-controlled.",
    execute: () => { actions.openCamera(); return { opened: true }; },
  });

  return agent;
}
