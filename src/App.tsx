import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  Activity,
  Camera,
  Bell,
  Settings,
  Smartphone,
  Download,
  Mic,
  Volume2,
  Sparkles,
  Code2,
  BrainCircuit,
} from 'lucide-react';
import {
  AssistantSettings,
  AssistantState,
  ChatMessage,
  DeviceTelemetry,
  SupportedLanguage,
} from './types/assistant';
import { MemoryManager } from './utils/memoryManager';
import { soundFx } from './utils/audioSynthesizer';
import { speechService } from './utils/speechService';
import { deviceBridge } from './utils/deviceBridge';
import { androidDeviceActions } from './utils/androidDeviceActions';
import { parseOfflineCommand } from './utils/offlineEngine';
import { ConversationalContext } from './utils/marathiConversationalEngine';
import { runAgentTurn } from './core/agentKernel';
import { createLocalJarvisAgent } from './core/localJarvisAgent';
import { createTaskPlan } from './core/taskPlanner';
import { executePlanStep } from './core/taskExecutor';
import { androidDeviceAdapter } from './core/androidDeviceAdapterNative';
import { createMemoryCommandStore, getApprovedLocalMemoryContext, handleMemoryCommand } from './core/memoryCommands';
import { formatResearchResponse, type ResearchSource } from './core/researchGrounding';
import { localBrainAdapter, type LocalBrainStatus } from './core/localBrainBridge';
import { selectBestMathTranscript, solveMathOrLogic } from './utils/localMathAndReasoning';
import { getLocalGeneralKnowledge } from './utils/localGeneralKnowledge';
import { postApiJson } from './utils/apiClient';
import { runtimeDiagnostics } from './core/runtimeDiagnostics';

// Components
import { TelemetryBar } from './components/TelemetryBar';
import { ArcReactorCore } from './components/ArcReactorCore';
import { VoiceWaveVisualizer } from './components/VoiceWaveVisualizer';
import { ChatHUD } from './components/ChatHUD';
import { LockScreen } from './components/LockScreen';
import { CameraScanner } from './components/CameraScanner';
import { AlarmsRemindersModal } from './components/AlarmsRemindersModal';
import { AndroidPermissionsHub } from './components/AndroidPermissionsHub';
import { AndroidApkExportModal } from './components/AndroidApkExportModal';
import { SettingsModal } from './components/SettingsModal';
import { CodingLab } from './components/CodingLab';
import { LocalBrainPanel } from './components/LocalBrainPanel';
import { DiagnosticsPanel } from './components/DiagnosticsPanel';

interface NativeWakeWordPlugin {
  start(): Promise<void>;
  stop(): Promise<void>;
  listenForCommand(options: { language: string }): Promise<{ mode: 'on-device' | 'system-provider' }>;
  stopCommandListening(): Promise<void>;
  addListener(eventName: 'wakeWordDetected', listenerFunc: (event: { transcript: string }) => void): Promise<{ remove: () => Promise<void> }>;
  addListener(eventName: 'commandResult', listenerFunc: (event: { transcript: string; transcripts?: string[]; isFinal: boolean }) => void): Promise<{ remove: () => Promise<void> }>;
  addListener(eventName: 'commandError', listenerFunc: (event: { message: string; code: number }) => void): Promise<{ remove: () => Promise<void> }>;
  addListener(eventName: 'commandEnd', listenerFunc: () => void): Promise<{ remove: () => Promise<void> }>;
}

const NativeWakeWord = registerPlugin<NativeWakeWordPlugin>('NativeWakeWord');

const API_BASE_URL = 'https://mruneel-core-api.onrender.com';

export default function App() {
  // Settings & Memory
  const [settings, setSettings] = useState<AssistantSettings>(() => MemoryManager.getSettings());
  const [language, setLanguage] = useState<SupportedLanguage>(settings.defaultLanguage || 'mr-IN');
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    // Test-only lock bypass is permitted in development builds only.
    // Production APKs must never unlock from a URL/query parameter.
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') return false;
    }
    return settings.biometricLockEnabled;
  });

  // Assistant State
  const [assistantState, setAssistantState] = useState<AssistantState>('idle');
  const [interimVoiceText, setInterimVoiceText] = useState<string>('');
  const [isTorchActive, setIsTorchActive] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(settings.soundEffectsEnabled);
  const [conversationalContext, setConversationalContext] = useState<ConversationalContext>({});

  // Hardware Telemetry
  const [telemetry, setTelemetry] = useState<DeviceTelemetry>({
    // Never invent device readings before the APIs report them.
    batteryLevel: null,
    isCharging: null,
    networkType: 'UNAVAILABLE',
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : false,
    downlinkSpeedMbps: null,
    orientationAlpha: 0,
    orientationBeta: 0,
    orientationGamma: 0,
  });

  // Active Modals
  const [showCamera, setShowCamera] = useState<boolean>(false);
  const [showAlarms, setShowAlarms] = useState<boolean>(false);
  const [showPermissions, setShowPermissions] = useState<boolean>(false);
  const [showApkExport, setShowApkExport] = useState<boolean>(false);
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [showCodingLab, setShowCodingLab] = useState<boolean>(false);
  const [showLocalBrain, setShowLocalBrain] = useState<boolean>(false);
  const [showDiagnostics, setShowDiagnostics] = useState<boolean>(false);
  const [localBrainStatus, setLocalBrainStatus] = useState<LocalBrainStatus | null>(null);

  // Register read-only health checks against the live app state.
  useEffect(() => {
    const removeSpeechCheck = runtimeDiagnostics.register({
      id: 'speech-recognition-support',
      title: 'Speech recognition availability',
      severity: 'medium',
      affectedFiles: ['src/utils/speechService.ts'],
      run: async () => {
        const android = Capacitor.getPlatform() === 'android';
        const supported = android
          ? Capacitor.isPluginAvailable('NativeWakeWord')
          : speechService.isSpeechSupported();
        return {
          healthy: supported,
          evidence: android
            ? 'The Android NativeWakeWord bridge is not registered in this app runtime.'
            : 'This runtime does not expose the Web Speech recognition API.',
        };
      },
    });
    const removeMemoryCheck = runtimeDiagnostics.register({
      id: 'local-memory-storage',
      title: 'Local memory storage availability',
      severity: 'high',
      affectedFiles: ['src/core/memoryStore.ts', 'src/core/memoryCommands.ts'],
      run: async () => {
        try {
          if (typeof localStorage === 'undefined') return { healthy: false, evidence: 'Local storage API is unavailable.' };
          localStorage.getItem('mruneel_approved_memory_v1');
          return { healthy: true };
        } catch {
          return { healthy: false, evidence: 'Local storage access was denied or failed.' };
        }
      },
    });
    return () => {
      removeSpeechCheck();
      removeMemoryCheck();
    };
  }, []);

  useEffect(() => {
    const removeBrainCheck = runtimeDiagnostics.register({
      id: 'local-brain-readiness',
      title: 'On-device AI brain readiness',
      severity: 'medium',
      affectedFiles: ['src/core/localBrainBridge.ts'],
      run: async () => ({
        healthy: Boolean(localBrainStatus?.available && localBrainStatus.initialized && localBrainStatus.modelInstalled),
        evidence: !localBrainStatus
          ? 'The local inference plugin has not reported a status yet.'
          : !localBrainStatus.modelInstalled
            ? 'No local model is installed; offline model inference is unavailable.'
            : !localBrainStatus.initialized
              ? 'The local model is installed but not initialized.'
              : 'The local inference plugin reports unavailable.',
      }),
    });
    return removeBrainCheck;
  }, [localBrainStatus]);

  // Conversation Log
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'msg-init',
      sender: 'mruneel',
      text:
        settings.defaultLanguage === 'mr-IN'
          ? `हो, मी इथेच आहे. बोल! "जार्विस" म्हणा किंवा कोरवर टॅप करा.`
          : `JARVIS ready. Say "Jarvis" or tap the core. Phone actions depend on supported integrations and permissions.`,
      language: settings.defaultLanguage,
      timestamp: Date.now(),
    },
  ]);

  const activeListenStopRef = useRef<(() => void) | null>(null);

  // Sync sound settings with audioSynthesizer
  useEffect(() => {
    soundFx.setSoundEnabled(soundEnabled);
  }, [soundEnabled]);

  // Subscribe to web telemetry and refresh native Android status on resume.
  useEffect(() => {
    const unsubscribe = deviceBridge.subscribeTelemetry(update => {
      setTelemetry(prev => ({ ...prev, ...update }));
    });
    let active = true;
    const refreshNativeStatus = async () => {
      if (Capacitor.getPlatform() !== 'android' || document.visibilityState === 'hidden') return;
      try {
        const status = await androidDeviceActions.getStatus();
        if (!active) return;
        setTelemetry(prev => ({
          ...prev,
          batteryLevel: status.batteryLevel == null ? prev.batteryLevel : status.batteryLevel / 100,
          isCharging: status.isCharging,
          isOnline: status.isOnline,
          networkType: status.networkType,
        }));
      } catch (error) {
        console.warn('Native Android telemetry refresh unavailable.', error);
      }
    };
    const refreshWhenVisible = () => { void refreshNativeStatus(); };
    void refreshNativeStatus();
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, []);

  // Keep the system dashboard honest about the local model's current process state.
  useEffect(() => {
    let active = true;
    const refreshLocalBrainStatus = async () => {
      const status = await localBrainAdapter.getStatus();
      if (active) setLocalBrainStatus(status);
    };
    void refreshLocalBrainStatus();
    window.addEventListener('focus', refreshLocalBrainStatus);
    document.addEventListener('visibilitychange', refreshLocalBrainStatus);
    return () => {
      active = false;
      window.removeEventListener('focus', refreshLocalBrainStatus);
      document.removeEventListener('visibilitychange', refreshLocalBrainStatus);
    };
  }, [showLocalBrain]);

  // Android uses the native foreground listener; other platforms keep Web Speech.
  // The listener is armed only while unlocked and idle.
  useEffect(() => {
    let cancelled = false;
    let nativeListener: { remove: () => Promise<void> } | null = null;
    const shouldListen = !isLocked && settings.wakeWordEnabled && !showCamera && assistantState === 'idle';

    speechService.stopWakeWordListener();
    if (!shouldListen) {
      void NativeWakeWord.stop().catch(() => undefined);
      return () => { cancelled = true; };
    }

    if (Capacitor.getPlatform() === 'android') {
      const startNativeListener = async () => {
        try {
          nativeListener = await NativeWakeWord.addListener('wakeWordDetected', () => {
            if (!cancelled) startVoiceListening();
          });
          if (cancelled) {
            await nativeListener.remove();
            nativeListener = null;
            return;
          }
          await NativeWakeWord.start();
          if (cancelled) await NativeWakeWord.stop().catch(() => undefined);
        } catch (error) {
          console.warn('Native wake-word listener unavailable; using Web Speech fallback.', error);
          if (nativeListener) {
            await nativeListener.remove().catch(() => undefined);
            nativeListener = null;
          }
          if (!cancelled) {
            speechService.startWakeWordListener(
              extractedCommand => {
                if (extractedCommand) handleUserQuery(extractedCommand);
                else startVoiceListening();
              },
              language
            );
          }
        }
      };
      void startNativeListener();
    } else {
      speechService.startWakeWordListener(
        extractedCommand => {
          if (extractedCommand) handleUserQuery(extractedCommand);
          else startVoiceListening();
        },
        language
      );
    }

    return () => {
      cancelled = true;
      speechService.stopWakeWordListener();
      if (nativeListener) void nativeListener.remove().catch(() => undefined);
      if (Capacitor.getPlatform() === 'android') {
        void NativeWakeWord.stop().catch(() => undefined);
      }
    };
  }, [isLocked, settings.wakeWordEnabled, language, showCamera, assistantState]);

  // Execute Voice Command or Query
  const handleUserQuery = async (queryText: string, visionSnapshot?: string) => {
    if (!queryText.trim()) return;

    // Parse the user's request once so the deterministic action router and the
    // local JARVIS agent share the same validated intent.
    const deviceIntent = parseOfflineCommand(queryText, language, {
      batteryLevel: telemetry.batteryLevel,
      isCharging: telemetry.isCharging,
      conversationalContext,
      honorific: settings.honorific || '',
    });

    // Brain Router: classify and gate high-risk external actions before AI processing.
    const agentTurn = runAgentTurn({ text: queryText });
    const brainRoute = agentTurn.route;

    // Add user message to conversation log
    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      sender: 'user',
      text: queryText,
      timestamp: Date.now(),
      visionThumbnail: visionSnapshot,
    };
    setMessages(prev => [...prev, userMsg]);
    setAssistantState('thinking');
    setInterimVoiceText('');

    // Explicit local-memory commands: save, recall, and clear only.
    // Storage stays on this device; nothing is uploaded or implicitly remembered.
    const memoryCommand = handleMemoryCommand(queryText, createMemoryCommandStore(), language === 'mr-IN' ? 'mr-IN' : 'en-US');
    if (memoryCommand.handled) {
      const memoryReply: ChatMessage = {
        id: `bot-${Date.now()}`, sender: 'mruneel', text: memoryCommand.response, language, timestamp: Date.now(),
        isOfflineResponse: !navigator.onLine, actionsTaken: [`Local memory: ${memoryCommand.action}`],
      };
      setMessages(prev => [...prev, memoryReply]);
      setAssistantState('speaking');
      speechService.speak(memoryCommand.response, language, settings.voiceSpeed, settings.voicePitch, () => setAssistantState('idle'));
      return;
    }

    // Never let high-risk requests be treated as completed actions by the chat model.
    if (brainRoute.disposition === 'approval_required' && brainRoute.decision.risk === 'high') {
      const gateText = language === 'mr-IN'
        ? 'ही कृती संवेदनशील आहे. मी कोणताही मेसेज पाठवला, कॉल केला, पैसे हलवले किंवा डेटा शेअर केला नाही. पुढे जाण्यापूर्वी स्पष्ट मंजुरी आवश्यक आहे. हवं असल्यास मी आधी मजकूर/योजना तयार करून देऊ शकतो.'
        : 'This is a sensitive action. I have not sent anything, called anyone, transferred money, or shared data. Explicit approval is required before proceeding. I can help prepare a draft or plan first.';
      const gateReply: ChatMessage = {
        id: `bot-${Date.now()}`,
        sender: 'mruneel',
        text: gateText,
        language,
        timestamp: Date.now(),
        actionsTaken: ['Brain Router: approval gate', 'No external action performed'],
      };
      setMessages(prev => [...prev, gateReply]);
      setAssistantState('speaking');
      speechService.speak(gateText, language, settings.voiceSpeed, settings.voicePitch, () => setAssistantState('idle'));
      return;
    }

    // Coding intents open Coding Lab. Repo reads are automatic; code changes remain reviewable proposals only.
    if (agentTurn.route.decision.intent === 'coding') {
      setShowCodingLab(true);
      const codingNotice = language === 'mr-IN'
        ? 'Coding Lab उघडलं. तिथे task लिही आणि GitHub मधून source files वाच असा पर्याय वापर—source code हाताने paste करायची गरज नाही. सध्या JARVIS प्रस्ताव आणि reviewable patch तयार करू शकतो; स्वतःहून commit, push किंवा app update करत नाही.'
        : 'Coding Lab opened. Enter the coding task and fetch source files from GitHub; you do not need to paste source manually. JARVIS can create a reviewable patch proposal, but it does not yet commit, push, or update the installed app automatically.';
      const reply: ChatMessage = { id: `bot-${Date.now()}`, sender: 'mruneel', text: codingNotice, language, timestamp: Date.now(), actionsTaken: ['Coding Lab opened', 'Proposal-only; no files changed'] };
      setMessages(prev => [...prev, reply]);
      setAssistantState('speaking');
      speechService.speak(codingNotice, language, settings.voiceSpeed, settings.voicePitch, () => setAssistantState('idle'));
      return;
    }

    // Deterministic local answers must run before any generative model.
    // This prevents a weak local LLM response from overriding exact math and known facts.
    const mathResult = solveMathOrLogic(queryText, undefined, settings.honorific || '');
    const localFact = mathResult ? null : getLocalGeneralKnowledge(
      queryText,
      language === 'hi-IN' ? 'hi-IN' : language === 'en-US' ? 'en-US' : 'mr-IN',
      settings.honorific || ''
    );
    const normalizedQuestion = queryText.toLowerCase().replace(/[?!.,]/g, ' ').trim();
    const asksIdentity = /(?:तुझं नाव|तुझे नाव|तुमचं नाव|तुमचे नाव|तू कोण|तुम्ही कोण|नाव काय|who are you|your name|what is your name|tu kon|tujha nav|tujhe nav|nav kay)/i.test(normalizedQuestion);
    const asksCapabilities = /(?:काय काय करू शकतोस|काय करू शकतोस|काय करू शकतेस|काय कामे करतोस|क्षमता|तुझी कामे|what can you do|your capabilities|how can you help|kay kay karu shakto|kay karu shakto|tu kay karu)/i.test(normalizedQuestion);
    const asksSelfImprovement = /(?:स्वतःमध्ये सुधारणा|स्वतःला सुधार|स्वतःची सुधारणा|तुझ्यात सुधारणा|तुझ्यात काय बदल|तुझ्यात अजून काय|स्वतःहून सुधार|self[ -]?improv(?:e|ement)|improve yourself|upgrade yourself|can you improve yourself|make yourself better)/i.test(normalizedQuestion);
    let deterministicText = mathResult?.spokenResponse || localFact?.answer || '';
    if (!deterministicText && asksSelfImprovement) {
      deterministicText = language === 'mr-IN'
        ? 'हो, मी JARVIS च्या कोडमधील त्रुटी शोधणे आणि सुधारणा सुचवणे यात मदत करू शकतो. पण Self-Improvement Engine चा पाया तयार असला तरी तो अजून ॲपशी पूर्ण जोडलेला नाही. मी स्वतःहून कोड लागू, sandbox चाचणी, commit किंवा फोनवर update install करत नाही. Coding Lab उघडतो; तिथे source तपासून मंजुरीसाठी बदलांचा प्रस्ताव तयार करता येईल.'
        : language === 'hi-IN'
          ? 'हाँ, मैं JARVIS के कोड की समस्याएँ जाँचकर सुधार के प्रस्ताव दे सकता हूँ। Self-Improvement Engine का आधार बना है, लेकिन वह अभी ऐप से पूरी तरह जुड़ा नहीं है। मैं अपने-आप कोड लागू, sandbox परीक्षण, commit या फोन पर अपडेट install नहीं करता। Coding Lab खोल रहा हूँ, जहाँ समीक्षा के लिए बदलाव का प्रस्ताव बनाया जा सकता है।'
          : 'Yes. I can help inspect JARVIS code and prepare improvement proposals. The Self-Improvement Engine foundation exists, but it is not fully connected to the app yet. I do not autonomously apply code, run sandbox tests, commit changes, or install updates. I am opening Coding Lab so a reviewable proposal can be prepared.';
      setShowCodingLab(true);
    } else if (!deterministicText && asksIdentity) {
      deterministicText = language === 'mr-IN'
        ? 'मी JARVIS आहे — तुझा AI सहाय्यक. मी प्रश्नांची उत्तरं देऊ शकतो, गणित सोडवू शकतो, उपलब्ध माहिती समजावू शकतो आणि परवानगी असलेल्या फोनच्या सुविधा वापरण्यात मदत करू शकतो.'
        : language === 'hi-IN'
          ? 'मैं JARVIS हूँ — आपका AI सहायक। मैं सवालों के जवाब दे सकता हूँ, गणित हल कर सकता हूँ और उपलब्ध फोन सुविधाओं में मदद कर सकता हूँ।'
          : 'I am JARVIS, your AI assistant. I can answer questions, solve calculations, explain information, and help with supported phone features.';
    } else if (!deterministicText && asksCapabilities) {
      deterministicText = language === 'mr-IN'
        ? 'मी प्रश्नांची उत्तरं, गणित, सामान्य ज्ञान, भाषांतर, लेखन, नोट्स, रिमाइंडर, अलार्मसाठी मदत आणि उपलब्ध Android सुविधा हाताळू शकतो. कॅमेरा व व्हॉइस सुविधा परवानग्या आणि फोनच्या सपोर्टवर अवलंबून आहेत. इंटरनेटशिवाय स्थानिक AI ची क्षमता मर्यादित असू शकते.'
        : language === 'hi-IN'
          ? 'मैं सवालों के जवाब, गणित, सामान्य ज्ञान, अनुवाद, लेखन, नोट्स, रिमाइंडर और समर्थित Android सुविधाओं में मदद कर सकता हूँ। कुछ सुविधाएँ अनुमति और इंटरनेट पर निर्भर हैं।'
          : 'I can answer questions, solve math, provide built-in general facts, translate, draft text, manage supported notes and reminders, and help with supported Android actions. Camera and voice features depend on permissions and device support; offline AI has more limited capabilities.';
    }
    if (deterministicText) {
      const reply = { id: `bot-${Date.now()}`, sender: 'mruneel' as const, text: deterministicText, language, timestamp: Date.now(), isOfflineResponse: !navigator.onLine, actionsTaken: [mathResult ? 'Deterministic local math engine' : localFact ? `Local fact: ${localFact.topic}` : 'Built-in assistant identity/capabilities'] };
      setMessages(prev => [...prev, reply]);
      setAssistantState('speaking');
      speechService.speak(deterministicText, language, settings.voiceSpeed, settings.voicePitch, () => setAssistantState('idle'));
      return;
    }

    // The local JARVIS agent now executes only the parsed, low-impact action.
    // Its tool allowlist excludes calls, messages, purchases, sharing and settings changes.
    if (['TOGGLE_TORCH', 'CHECK_BATTERY', 'ADD_NOTE', 'SET_REMINDER', 'OPEN_CAMERA'].includes(deviceIntent.type)) {
      const agent = createLocalJarvisAgent(deviceIntent, {
        setTorch: async enabled => {
          if (Capacitor.getPlatform() === 'android') {
            const result = await androidDeviceActions.setTorch(enabled);
            setIsTorchActive(result.enabled);
            return result;
          }
          const enabledState = await deviceBridge.toggleTorch(enabled);
          setIsTorchActive(Boolean(enabledState));
          return { enabled: Boolean(enabledState) };
        },
        getBattery: async () => {
          if (Capacitor.getPlatform() === 'android') {
            const status = await androidDeviceActions.getStatus();
            const batteryLevel = status.batteryLevel == null ? null : status.batteryLevel / 100;
            setTelemetry(prev => ({ ...prev, batteryLevel, isCharging: status.isCharging, isOnline: status.isOnline, networkType: status.networkType }));
            return { batteryLevel, isCharging: status.isCharging };
          }
          return { batteryLevel: telemetry.batteryLevel, isCharging: telemetry.isCharging };
        },
        addNote: (content, title) => MemoryManager.addNote(content, title),
        addReminder: title => MemoryManager.addReminder(title),
        openCamera: () => setShowCamera(true),
      }, getApprovedLocalMemoryContext());

      const plan = await agent.think(queryText);
      const results = await agent.execute(plan);
      const result = results[0];
      let actionText = language === 'mr-IN' ? 'ही कृती पूर्ण झाली नाही.' : 'The requested action was not completed.';
      const actionsTaken: string[] = [];

      if (result?.status === 'completed') {
        actionsTaken.push(`JARVIS Agent tool: ${result.tool}`);
        if (deviceIntent.type === 'TOGGLE_TORCH') {
          const enabled = (result.result as { enabled?: boolean }).enabled === true;
          actionText = language === 'mr-IN'
            ? (enabled ? 'टॉर्च प्रत्यक्ष चालू केली.' : 'टॉर्च प्रत्यक्ष बंद केली.')
            : (enabled ? 'Flashlight is now on.' : 'Flashlight is now off.');
          actionsTaken.push('Torch state confirmed by device adapter');
        } else if (deviceIntent.type === 'CHECK_BATTERY') {
          const battery = result.result as { batteryLevel: number | null; isCharging: boolean | null };
          const percent = battery.batteryLevel == null ? null : Math.round(battery.batteryLevel * 100);
          actionText = language === 'mr-IN'
            ? (percent == null ? 'फोनची बॅटरी माहिती सध्या मिळाली नाही.' : `फोनची बॅटरी ${percent}% आहे. ${battery.isCharging === true ? 'चार्जिंग सुरू आहे.' : battery.isCharging === false ? 'चार्जिंग सुरू नाही.' : ''}`)
            : (percent == null ? 'Current battery status is unavailable.' : `Battery is ${percent}%. ${battery.isCharging === true ? 'Charging.' : battery.isCharging === false ? 'Not charging.' : ''}`);
          actionsTaken.push(percent == null ? 'Battery status unavailable' : `Battery status confirmed: ${percent}%`);
        } else if (deviceIntent.type === 'ADD_NOTE') {
          actionText = language === 'mr-IN' ? 'तुझी टीप फोनमध्ये स्थानिकरीत्या सेव्ह केली.' : 'Your note has been saved locally on this phone.';
          actionsTaken.push(`Local note saved: ${(result.result as { id: string }).id}`);
        } else if (deviceIntent.type === 'SET_REMINDER') {
          setShowAlarms(true);
          actionText = language === 'mr-IN'
            ? 'आठवण JARVIS च्या स्थानिक यादीत सेव्ह केली. ती फोनची notification म्हणून schedule झालेली नाही.'
            : 'Reminder saved in JARVIS local list. It has not been scheduled as an Android notification.';
          actionsTaken.push(`Local reminder saved: ${(result.result as { id: string }).id}`);
        } else if (deviceIntent.type === 'OPEN_CAMERA') {
          actionText = language === 'mr-IN' ? 'कॅमेरा पॅनेल उघडलं.' : 'Camera panel opened.';
          actionsTaken.push('Camera panel opened; Android permission remains user-controlled');
        }
      } else if (result?.status === 'failed') {
        actionText = language === 'mr-IN'
          ? 'कृती अयशस्वी झाली. कोणतीही यशस्वी कृती झाल्याचा दावा करत नाही.'
          : 'The action failed. I am not reporting it as successful.';
        actionsTaken.push(`Action failed: ${result.error}`);
      } else if (result?.status === 'approval_required') {
        actionText = language === 'mr-IN' ? 'या कृतीसाठी स्पष्ट मंजुरी आवश्यक आहे.' : 'Explicit approval is required for this action.';
        actionsTaken.push(`Approval required: ${result.tool}`);
      } else {
        actionsTaken.push('No matching local JARVIS tool was executed');
      }

      const actionReply: ChatMessage = {
        id: `bot-${Date.now()}`, sender: 'mruneel', text: actionText, language, timestamp: Date.now(),
        isOfflineResponse: !navigator.onLine, actionsTaken,
      };
      setMessages(prev => [...prev, actionReply]);
      setAssistantState('speaking');
      speechService.speak(actionText, language, settings.voiceSpeed, settings.voicePitch, () => setAssistantState('idle'));
      return;
    }
    if (deviceIntent.type === 'OPEN_SCREEN' || deviceIntent.type === 'OPEN_APP' || deviceIntent.type === 'SET_ALARM' || deviceIntent.type === 'ADJUST_VOLUME') {
      if (deviceIntent.type === 'SET_ALARM' && typeof deviceIntent.payload?.time !== 'string') {
        const reply: ChatMessage = { id: `bot-${Date.now()}`, sender: 'mruneel', text: deviceIntent.spokenResponse, language, timestamp: Date.now(), actionsTaken: ['No alarm action executed; time needed'] };
        setMessages(prev => [...prev, reply]);
        setAssistantState('speaking');
        speechService.speak(deviceIntent.spokenResponse, language, settings.voiceSpeed, settings.voicePitch, () => setAssistantState('idle'));
        return;
      }
      const plan = createTaskPlan(queryText);
      const execution = await executePlanStep({ plan, adapter: androidDeviceAdapter, approved: true });
      let actionText = deviceIntent.spokenResponse;
      const performed: string[] = [];
      if (execution.status === 'completed') {
        performed.push(execution.summary);
        if (deviceIntent.type === 'OPEN_APP') {
          actionText = language === 'mr-IN' ? 'अॅप उघडलं. Android adapter ने launch ची पुष्टी दिली.' : 'App launched and confirmed by the Android adapter.';
        } else if (deviceIntent.type === 'SET_ALARM') {
          actionText = language === 'mr-IN' ? 'फोनचा Clock उघडला. अलार्म सेट करण्यासाठी तिथे वेळ तपासून confirm कर; confirm होईपर्यंत अलार्म सेट झालेला नाही.' : 'The system Clock alarm setup opened. Review and confirm there; the alarm is not scheduled until you confirm it.';
        } else if (deviceIntent.type === 'ADJUST_VOLUME') {
          const data = execution.summary.match(/(\d+\/\d+)/)?.[1];
          actionText = language === 'mr-IN'
            ? (data ? `आवाज आता ${data} आहे.` : 'आवाज बदलला; native adapter ने कृती पूर्ण झाल्याची पुष्टी दिली.')
            : (data ? `Media volume is now ${data}.` : 'Volume adjusted and confirmed by the native adapter.');
        }
      } else {
        actionText = language === 'mr-IN'
          ? 'ही डिव्हाइस कृती पूर्ण झाली नाही. फोनची परवानगी किंवा उपलब्धता तपास.'
          : 'That device action could not be completed. Check Android availability and permissions.';
        performed.push(execution.summary);
      }
      const deviceReply: ChatMessage = {
        id: `bot-${Date.now()}`, sender: 'mruneel', text: actionText, language, timestamp: Date.now(),
        isOfflineResponse: !navigator.onLine, actionsTaken: performed.length ? performed : undefined,
      };
      setMessages(prev => [...prev, deviceReply]);
      setAssistantState('speaking');
      speechService.speak(actionText, language, settings.voiceSpeed, settings.voicePitch, () => setAssistantState('idle'));
      return;
    }

    // Grounded Research: only send research-intent queries to the Search-enabled server endpoint.
    if (agentTurn.mode === 'research') {
      if (!navigator.onLine || settings.offlineFirstMode) {
        const unavailable = language === 'mr-IN'
          ? 'सध्या इंटरनेट शोध उपलब्ध नाही. Offline mode मुळे live sources तपासलेले नाहीत.'
          : 'Live web research is unavailable offline. I have not checked current sources.';
        const reply: ChatMessage = { id: `bot-${Date.now()}`, sender: 'mruneel', text: unavailable, language, timestamp: Date.now(), isOfflineResponse: true, actionsTaken: ['Research not executed: offline'] };
        setMessages(prev => [...prev, reply]);
        setAssistantState('speaking');
        speechService.speak(unavailable, language, settings.voiceSpeed, settings.voicePitch, () => setAssistantState('idle'));
        return;
      }
      try {
        const data = await postApiJson(`${API_BASE_URL}/api/gemini/research`, {
          message: queryText,
          language,
        });
        const sources = Array.isArray(data.sources) ? data.sources as ResearchSource[] : [];
        const answer = typeof data.text === 'string' ? data.text : 'Research provider returned no answer.';
        const searchQueries = Array.isArray(data.searchQueries) ? data.searchQueries.filter((q: unknown): q is string => typeof q === 'string') : [];
        const displayText = formatResearchResponse(answer, sources, searchQueries);
        const reply: ChatMessage = { id: `bot-${Date.now()}`, sender: 'mruneel', text: displayText, language, timestamp: Date.now(), actionsTaken: [`Grounded research: ${sources.length} sources`] };
        setMessages(prev => [...prev, reply]);
        setAssistantState('speaking');
        speechService.speak(answer, language, settings.voiceSpeed, settings.voicePitch, () => setAssistantState('idle'));
      } catch (err) {
        const failed = language === 'mr-IN'
          ? 'वेब शोध पूर्ण झाला नाही. सर्व्हर किंवा Google Search grounding उपलब्ध आहे का तपास. कोणतेही अप्रमाणित उत्तर दिलेले नाही.'
          : 'Web research failed. Check the server and Google Search grounding availability. No unverified result was presented.';
        const reply: ChatMessage = { id: `bot-${Date.now()}`, sender: 'mruneel', text: failed, language, timestamp: Date.now(), isOfflineResponse: true, actionsTaken: ['Research failed', err instanceof Error ? err.message.slice(0, 100) : 'Unknown error'] };
        setMessages(prev => [...prev, reply]);
        setAssistantState('speaking');
        speechService.speak(failed, language, settings.voiceSpeed, settings.voicePitch, () => setAssistantState('idle'));
      }
      return;
    }

    // Dual-Core Strategy: Check if Offline or Online
    const isOnline = navigator.onLine && !settings.offlineFirstMode;

    if (!isOnline) {
    // Local Brain first: after safety gates, memory commands, device actions and research routing.
    // The model runs on-device only; no prompt is sent to a remote provider in this path.
    try {
      // The native LiteRT-LM bridge accepts at most 12,000 characters.
      // Preserve the complete current message and trim only older local context.
      if (queryText.length <= 12_000 && await localBrainAdapter.isAvailable()) {
        const localContext = [MemoryManager.getMemoriesForPrompt(), getApprovedLocalMemoryContext()].filter(Boolean).join('\n');
        const contextBudget = Math.max(0, 12_000 - queryText.length - 160);
        const boundedContext = localContext.slice(0, contextBudget);
        const localPrompt = boundedContext
          ? `Personal context (private, local only):\n${boundedContext}\n\nUser message: ${queryText}`
          : queryText;
        const localAnswer = await localBrainAdapter.generate(localPrompt);
        if (localAnswer.trim()) {
          const localReply: ChatMessage = {
            id: `bot-${Date.now()}`, sender: 'mruneel', text: localAnswer.trim(), language,
            timestamp: Date.now(), isOfflineResponse: true, actionsTaken: ['AI Provider: on-device Gemma 3 1B INT4'],
          };
          setMessages(prev => [...prev, localReply]);
          setAssistantState('speaking');
          speechService.speak(localAnswer.trim(), language, settings.voiceSpeed, settings.voicePitch, () => setAssistantState('idle'));
          return;
        }
      }
    } catch (error) {
      console.warn('JARVIS Local Brain unavailable; continuing with existing provider routing:', error);
    }

      // Execute Autonomous Offline Engine with conversational & emotional intelligence
      const offlineResult = parseOfflineCommand(queryText, language, {
        batteryLevel: telemetry.batteryLevel,
        isCharging: telemetry.isCharging,
        conversationalContext,
        honorific: settings.honorific,
      });

      if (offlineResult.newContext) {
        setConversationalContext(offlineResult.newContext);
      }

      // Handle any side effects from offline action
      const actionsTaken: string[] = [];
      let offlineSpokenResponse = offlineResult.spokenResponse;
      if (offlineResult.actionTaken) {
        actionsTaken.push(offlineResult.actionTaken);
      }
      if (offlineResult.detectedEmotion) {
        actionsTaken.push(`भावना: ${offlineResult.detectedEmotion}`);
      }

      if (offlineResult.type === 'TOGGLE_TORCH') {
        const next = offlineResult.payload?.state as boolean;
        try {
          if (Capacitor.getPlatform() === 'android') {
            const result = await androidDeviceActions.setTorch(next);
            setIsTorchActive(result.enabled);
            actionsTaken.push(result.enabled ? 'Native torch enabled' : 'Native torch disabled');
          } else {
            const result = await deviceBridge.toggleTorch(next);
            setIsTorchActive(result);
            actionsTaken.push(result ? 'Torch enabled' : 'Torch disabled');
          }
        } catch {
          offlineSpokenResponse = language === 'mr-IN'
            ? 'Torch चालू किंवा बंद करता आला नाही. Camera permission किंवा फोनचा flash तपास.'
            : 'I could not change the torch. Check camera permission or flash hardware.';
          actionsTaken.push('Torch action failed; state not claimed');
        }
      } else if (offlineResult.type === 'SET_ALARM') {
        const time = (offlineResult.payload?.time as string) || '07:00';
        const label = (offlineResult.payload?.label as string) || 'JARVIS गजर';
        MemoryManager.addAlarm(time, label);
      } else if (offlineResult.type === 'ADD_NOTE') {
        const content = (offlineResult.payload?.content as string) || queryText;
        MemoryManager.addNote(content);
      } else if (offlineResult.type === 'SET_REMINDER') {
        const title = (offlineResult.payload?.title as string) || queryText;
        MemoryManager.addReminder(title);
      } else if (offlineResult.type === 'OPEN_CAMERA') {
        setShowCamera(true);
      } else if (offlineResult.type === 'LOCK_SYSTEM') {
        setIsLocked(true);
      }

      const botReply: ChatMessage = {
        id: `bot-${Date.now()}`,
        sender: 'mruneel',
        text: offlineSpokenResponse,
        language,
        timestamp: Date.now(),
        isOfflineResponse: true,
        actionsTaken: actionsTaken.length > 0 ? actionsTaken : undefined,
      };

      setMessages(prev => [...prev, botReply]);
      setAssistantState('speaking');

      speechService.speak(
        offlineSpokenResponse,
        language,
        settings.voiceSpeed,
        settings.voicePitch,
        () => setAssistantState('idle')
      );
    } else {
      // Online Gemini Endpoint
      try {
        const memories = MemoryManager.getMemoriesForPrompt();
        const data = await postApiJson(`${API_BASE_URL}/api/gemini/chat`, {
          message: queryText,
          preferredAiEngine: settings.preferredAiEngine || 'auto',
          history: messages,
          language,
          userProfile: {
            name: settings.userName || '',
            honorific: settings.honorific || '',
            conversationStyle: language === 'mr-IN' ? 'natural_kolhapuri_marathi' : 'natural_conversational',
          },
          personalMemories: settings.cloudMemoryConsent ? memories : '',
          cloudMemoryConsent: settings.cloudMemoryConsent === true,
          telemetry: {
            batteryLevel: telemetry.batteryLevel,
            networkType: telemetry.networkType,
          },
        });

        const replyText = typeof data.text === 'string' ? data.text.trim() : '';
        if (!replyText) throw new Error('Cloud AI returned an empty answer');
        const provider = typeof data.provider === 'string' ? data.provider : 'unknown';
        const model = typeof data.model === 'string' ? data.model : '';
        const botReply: ChatMessage = {
          id: `bot-${Date.now()}`,
          sender: 'mruneel',
          text: replyText,
          language,
          timestamp: Date.now(),
          actionsTaken: [`AI Provider: ${provider}`, ...(model ? [`Model: ${model}`] : [])],
        };

        setMessages(prev => [...prev, botReply]);
        setAssistantState('speaking');

        speechService.speak(
          replyText,
          language,
          settings.voiceSpeed,
          settings.voicePitch,
          () => setAssistantState('idle')
        );
      } catch (err) {
        console.warn('Gemini chat error, fallback to offline engine:', err);
        // Seamless fallback to offline autonomous engine
        const fallback = parseOfflineCommand(queryText, language, {
          batteryLevel: telemetry.batteryLevel,
          isCharging: telemetry.isCharging,
          conversationalContext,
          honorific: settings.honorific,
        });

        if (fallback.newContext) {
          setConversationalContext(fallback.newContext);
        }

        let spokenText = fallback.spokenResponse;
        const actionsTaken: string[] = ['स्थानिक ऑफलाइन कोर'];
        if (fallback.actionTaken) {
          actionsTaken.push(fallback.actionTaken);
        }

        // If the query was purely online-dependent and failed to connect
        if (fallback.type === 'UNKNOWN') {
          spokenText = language === 'mr-IN'
            ? `${settings.honorific || 'सर'}, क्लाउड एआय सर्व्हरशी संपर्क होऊ शकला नाही. इंटरनेट जोडणी तपासा. तथापि, आपले स्थानिक फीचर्स (गणित, अलार्म, नोट्स, स्मरणपत्रे आणि बॅटरी) पूर्णपणे कार्यरत आहेत.`
            : `Sir, unable to reach cloud AI servers. Local offline functions (calculations, alarms, notes, and battery) remain active.`;
          actionsTaken.push('नेटवर्क मर्यादा');
        }

        const botReply: ChatMessage = {
          id: `bot-${Date.now()}`,
          sender: 'mruneel',
          text: spokenText,
          language,
          timestamp: Date.now(),
          isOfflineResponse: true,
          actionsTaken,
        };

        setMessages(prev => [...prev, botReply]);
        setAssistantState('speaking');

        speechService.speak(
          spokenText,
          language,
          settings.voiceSpeed,
          settings.voicePitch,
          () => setAssistantState('idle')
        );
      }
    }
  };

  // Start Voice Listening
  const startVoiceListening = useCallback(() => {
    soundFx.playWakeWordChime();
    deviceBridge.vibrate(50);
    setAssistantState('listening');
    setInterimVoiceText('');

    if (activeListenStopRef.current) {
      activeListenStopRef.current();
    }

    if (Capacitor.getPlatform() === 'android') {
      let cancelled = false;
      const subscriptions: Array<{ remove: () => Promise<void> }> = [];
      const cleanup = () => {
        if (cancelled) return;
        cancelled = true;
        void NativeWakeWord.stopCommandListening().catch(() => undefined);
        subscriptions.forEach(subscription => void subscription.remove().catch(() => undefined));
      };
      activeListenStopRef.current = cleanup;
      const beginNativeCommand = async () => {
        try {
          subscriptions.push(await NativeWakeWord.addListener('commandResult', event => {
            if (cancelled) return;
            setInterimVoiceText(event.transcript);
            if (event.isFinal && event.transcript.trim()) {
              cleanup();
              const selectedTranscript = selectBestMathTranscript(event.transcripts?.length ? event.transcripts : [event.transcript]);
              handleUserQuery(selectedTranscript || event.transcript.trim());
            }
          }));
          subscriptions.push(await NativeWakeWord.addListener('commandError', event => {
            if (cancelled) return;
            cleanup();
            setAssistantState('idle');
            setInterimVoiceText('');
            setMessages(prev => [...prev, {
              id: `err-${Date.now()}`,
              sender: 'mruneel',
              text: language === 'mr-IN' ? `व्हॉइस ओळख सूचना: ${event.message}` : `Voice recognition: ${event.message}`,
              language,
              timestamp: Date.now(),
              actionsTaken: ['Native Android speech recognition']
            }]);
          }));
          subscriptions.push(await NativeWakeWord.addListener('commandEnd', () => {
            if (!cancelled) {
              setAssistantState(prev => prev === 'listening' ? 'idle' : prev);
              setInterimVoiceText('');
            }
          }));
          if (!cancelled) {
            const status = await NativeWakeWord.listenForCommand({ language });
            if (status.mode === 'system-provider') {
              setInterimVoiceText(language === 'mr-IN'
                ? 'फोनचा speech provider वापरला जात आहे; offline भाषा उपलब्ध असेलच असे नाही.'
                : 'Using the system speech provider; offline language support may not be available.');
            }
          }
        } catch (error) {
          if (cancelled) return;
          cleanup();
          setAssistantState('idle');
          setInterimVoiceText('');
          setMessages(prev => [...prev, {
            id: `err-${Date.now()}`,
            sender: 'mruneel',
            text: language === 'mr-IN'
              ? `Android voice recognition सुरू झाले नाही: ${error instanceof Error ? error.message : String(error)}`
              : `Android voice recognition could not start: ${error instanceof Error ? error.message : String(error)}`,
            language,
            timestamp: Date.now(),
            actionsTaken: ['Native Android speech recognition']
          }]);
        }
      };
      void beginNativeCommand();
      return;
    }

    activeListenStopRef.current = speechService.listenForCommand(
      (transcript, isFinal) => {
        setInterimVoiceText(transcript);
        if (isFinal) {
          handleUserQuery(transcript);
        }
      },
      (errMsg) => {
        setAssistantState('idle');
        setInterimVoiceText('');
        if (errMsg && !errMsg.includes('No speech') && !errMsg.includes('कोणताही आवाज')) {
          setMessages(prev => [
            ...prev,
            {
              id: `err-${Date.now()}`,
              sender: 'mruneel',
              text: language === 'mr-IN'
                ? `मायक्रोफोन सूचना: ${errMsg}`
                : `Microphone notification: ${errMsg}`,
              language,
              timestamp: Date.now(),
              actionsTaken: ['मायक्रोफोन तपासणी']
            }
          ]);
        }
      },
      () => {
        setAssistantState(prev => (prev === 'listening' ? 'idle' : prev));
      },
      language
    );
  }, [language]);

  const handleCoreClick = () => {
    if (assistantState === 'listening') {
      if (activeListenStopRef.current) {
        activeListenStopRef.current();
      }
      setAssistantState('idle');
    } else if (assistantState === 'speaking') {
      speechService.stopSpeaking();
      setAssistantState('idle');
    } else {
      startVoiceListening();
    }
  };

  const handleToggleTorch = async () => {
    soundFx.playKeyClick();
    const next = !isTorchActive;
    setIsTorchActive(next);
    await deviceBridge.toggleTorch(next);
  };

  const handleReplaySpeech = (text: string, lang?: SupportedLanguage) => {
    soundFx.playKeyClick();
    setAssistantState('speaking');
    speechService.speak(text, lang || language, settings.voiceSpeed, settings.voicePitch, () => {
      setAssistantState('idle');
    });
  };

  const handleCameraScanResult = (analysisText: string, imageThumbnail: string) => {
    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      sender: 'user',
      text: language === 'mr-IN' ? 'कॅमेऱ्यातील दृश्य ओळखा' : 'Analyze camera view',
      visionThumbnail: imageThumbnail,
      timestamp: Date.now(),
    };
    const botReply: ChatMessage = {
      id: `bot-${Date.now()}`,
      sender: 'mruneel',
      text: analysisText,
      language,
      timestamp: Date.now() + 50,
      actionsTaken: ['ऑप्टिकल व्हिजन स्कॅन पूर्ण'],
    };
    setMessages(prev => [...prev, userMsg, botReply]);
    setAssistantState('speaking');
    speechService.speak(analysisText, language, settings.voiceSpeed, settings.voicePitch, () => {
      setAssistantState('idle');
    });
  };

  return (
    <div className="min-h-screen bg-[#030916] text-sky-100 flex flex-col justify-between max-w-lg mx-auto border-x border-amber-950/40 relative shadow-[0_0_80px_rgba(0,0,0,0.9)] overflow-hidden">
      {/* Background Holographic Hex Grid & Lighting */}
      <div className="absolute inset-0 bg-[radial-gradient(#0ea5e9_1px,transparent_1px)] [background-size:28px_28px] opacity-10 pointer-events-none"></div>
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-96 h-96 bg-sky-600/10 rounded-full blur-[100px] pointer-events-none"></div>

      {/* Lockscreen Shield Overlay */}
      {isLocked && (
        <LockScreen
          onUnlockSuccess={() => setIsLocked(false)}
          language={language}
        />
      )}

      {/* Top Android Telemetry Bar */}
      <TelemetryBar
        telemetry={telemetry}
        localBrainInstalled={Boolean(localBrainStatus?.modelInstalled)}
        localBrainInitialized={Boolean(localBrainStatus?.initialized)}
        language={language}
        onLanguageChange={newLang => {
          setLanguage(newLang);
          const update = { ...settings, defaultLanguage: newLang };
          setSettings(update);
          MemoryManager.saveSettings(update);
        }}
        isTorchOn={isTorchActive}
        onToggleTorch={handleToggleTorch}
        onLockSystem={() => {
          soundFx.playWarning();
          setIsLocked(true);
        }}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled(prev => !prev)}
        isOnlineMode={telemetry.isOnline && !settings.offlineFirstMode}
        onToggleOfflineMode={() => {
          soundFx.playKeyClick();
          const next = !settings.offlineFirstMode;
          const update = { ...settings, offlineFirstMode: next };
          setSettings(update);
          MemoryManager.saveSettings(update);
        }}
      />

      {/* Main Body Viewport */}
      <main className="flex-1 flex flex-col items-center justify-between px-3 py-2 z-10 w-full overflow-hidden">
        {/* Arc Reactor Core Centerpiece */}
        <ArcReactorCore
          state={assistantState}
          language={language}
          wakeWordEnabled={settings.wakeWordEnabled}
          onCoreClick={handleCoreClick}
          interimTranscript={interimVoiceText}
        />

        {/* Real-Time Voice Wave Visualizer */}
        <VoiceWaveVisualizer state={assistantState} />

        {/* Conversational Chat HUD */}
        <ChatHUD
          messages={messages}
          onSendMessage={handleUserQuery}
          onVoiceTrigger={handleCoreClick}
          onReplaySpeech={handleReplaySpeech}
          isListening={assistantState === 'listening'}
          language={language}
        />

        {/* Bottom Feature Navigation Deck */}
        <nav
          aria-label="Assistant Modules"
          className="w-full grid grid-cols-8 gap-1 mt-2.5 pt-2 border-t border-amber-500/20 bg-black/80 backdrop-blur-md rounded-xl p-1 select-none"
        >
          {/* 1. Camera Vision Scanner */}
          <button
            onClick={() => { soundFx.playKeyClick(); setShowCamera(true); }}
            aria-label="Open Optical Vision Camera Scanner"
            className="flex flex-col items-center justify-center py-2 px-1 rounded-lg bg-zinc-950/80 border border-amber-500/20 hover:border-amber-400 active:scale-95 transition-all cursor-pointer group"
          >
            <Camera className="w-4 h-4 text-amber-400 group-hover:scale-110 transition-transform" />
            <span className="text-[10px] text-amber-300/90 font-mono mt-1">कॅमेरा</span>
          </button>

          {/* 2. Alarms & Reminders */}
          <button
            onClick={() => { soundFx.playKeyClick(); setShowAlarms(true); }}
            aria-label="Open Alarms, Reminders and Notes"
            className="flex flex-col items-center justify-center py-2 px-1 rounded-lg bg-zinc-950/80 border border-amber-500/20 hover:border-amber-400 active:scale-95 transition-all cursor-pointer group"
          >
            <Bell className="w-4 h-4 text-amber-400 group-hover:scale-110 transition-transform" />
            <span className="text-[10px] text-amber-300/90 font-mono mt-1">गजर/टास्क</span>
          </button>

          {/* 3. Android Permissions & Native Diagnostic */}
          <button
            onClick={() => { soundFx.playKeyClick(); setShowPermissions(true); }}
            aria-label="Open Android Permissions and Native Diagnostics"
            className="flex flex-col items-center justify-center py-2 px-1 rounded-lg bg-zinc-950/80 border border-amber-500/20 hover:border-amber-400 active:scale-95 transition-all cursor-pointer group"
          >
            <Smartphone className="w-4 h-4 text-amber-400 group-hover:scale-110 transition-transform" />
            <span className="text-[10px] text-amber-300/90 font-mono mt-1">परवानग्या</span>
          </button>

          {/* 4. Android APK Studio */}
          <button
            onClick={() => { soundFx.playKeyClick(); setShowApkExport(true); }}
            aria-label="Open Android APK Export and Source Code Studio"
            className="flex flex-col items-center justify-center py-2 px-1 rounded-lg bg-zinc-950/80 border border-amber-500/20 hover:border-amber-400 active:scale-95 transition-all cursor-pointer group relative overflow-hidden"
          >
            <Download className="w-4 h-4 text-amber-400 group-hover:scale-110 transition-transform" />
            <span className="text-[10px] text-amber-300/90 font-mono mt-1">APK बिल्ड</span>
          </button>

          {/* 5. Autonomous Coding Lab */}
          <button
            onClick={() => { soundFx.playKeyClick(); setShowCodingLab(true); }}
            aria-label="Open JARVIS Coding Lab"
            className="flex flex-col items-center justify-center py-2 px-1 rounded-lg bg-zinc-950/80 border border-emerald-500/30 hover:border-emerald-400 active:scale-95 transition-all cursor-pointer group"
          >
            <Code2 className="w-4 h-4 text-emerald-400 group-hover:scale-110 transition-transform" />
            <span className="text-[9px] text-emerald-300/90 font-mono mt-1">CODING</span>
          </button>

          {/* On-device Local AI Brain */}
          <button
            onClick={() => { soundFx.playKeyClick(); setShowLocalBrain(true); }}
            aria-label="Open JARVIS On-device Local AI Brain"
            className="flex flex-col items-center justify-center py-2 px-1 rounded-lg bg-zinc-950/80 border border-sky-500/30 hover:border-sky-400 active:scale-95 transition-all cursor-pointer group"
          >
            <BrainCircuit className="w-4 h-4 text-sky-400 group-hover:scale-110 transition-transform" />
            <span className="text-[9px] text-sky-300/90 font-mono mt-1">LOCAL AI</span>
          </button>

          {/* Read-only Self Diagnostics */}
          <button
            onClick={() => { soundFx.playKeyClick(); setShowDiagnostics(true); }}
            aria-label="Open JARVIS System Diagnostics"
            className="flex flex-col items-center justify-center py-2 px-1 rounded-lg bg-zinc-950/80 border border-sky-500/30 hover:border-sky-400 active:scale-95 transition-all cursor-pointer group"
          >
            <Activity className="w-4 h-4 text-sky-400 group-hover:scale-110 transition-transform" />
            <span className="text-[9px] text-sky-300/90 font-mono mt-1">DIAG</span>
          </button>

      {/* Settings & Personal Memory */}
          <button
            onClick={() => { soundFx.playKeyClick(); setShowSettings(true); }}
            aria-label="Open Assistant Settings and Memory"
            className="flex flex-col items-center justify-center py-2 px-1 rounded-lg bg-zinc-950/80 border border-amber-500/20 hover:border-amber-400 active:scale-95 transition-all cursor-pointer group"
          >
            <Settings className="w-4 h-4 text-amber-400 group-hover:scale-110 transition-transform" />
            <span className="text-[10px] text-amber-300/90 font-mono mt-1">सेटिंग्ज</span>
          </button>
        </nav>
      </main>

      {/* Modals */}
      <CameraScanner
        isOpen={showCamera}
        onClose={() => setShowCamera(false)}
        onScanResult={handleCameraScanResult}
        language={language}
      />

      <AlarmsRemindersModal
        isOpen={showAlarms}
        onClose={() => setShowAlarms(false)}
        language={language}
      />

      <AndroidPermissionsHub
        isOpen={showPermissions}
        onClose={() => setShowPermissions(false)}
        language={language}
      />

      <AndroidApkExportModal
        isOpen={showApkExport}
        onClose={() => setShowApkExport(false)}
      />

      <SettingsModal
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
        settings={settings}
        onUpdateSettings={setSettings}
      />

      <CodingLab isOpen={showCodingLab} onClose={() => setShowCodingLab(false)} />
      <LocalBrainPanel isOpen={showLocalBrain} onClose={() => setShowLocalBrain(false)} />
      <DiagnosticsPanel isOpen={showDiagnostics} onClose={() => setShowDiagnostics(false)} language={language} />
    </div>
  );
}
