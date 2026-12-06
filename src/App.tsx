import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  Camera,
  Bell,
  Settings,
  Smartphone,
  Download,
  Mic,
  Volume2,
  Sparkles,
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
import { parseOfflineCommand } from './utils/offlineEngine';
import { ConversationalContext } from './utils/marathiConversationalEngine';
import { consumeCloudMemorySignInLink } from './core/supabaseCloudMemory';
import { openAllowlistedApp, openAllowedSystemScreen, adjustMediaVolumeStep, openDialerForConfirmation, openSmsComposerForConfirmation, openInstalledAppByName, consumePendingWakeWordText, setNativeWakeWordListening } from './core/systemControl';
import { parseAccessibilityVoiceAction, executeAccessibilityVoiceAction } from './core/androidAccessibilityVoice';
import { parseDeviceControlIntent, executeDeviceControlIntent } from './core/deviceControlEngine';
import { parseCapabilityQuestion, getCapabilityAnswer } from './core/capabilityEngine';
import { answerWithIndependentBrain } from './core/independentBrain';
import { localBrainAdapter } from './core/localBrainBridge';
import { decide } from './core/decisionEngine';
import { formatResearchResponse, type ResearchSource } from './core/researchGrounding';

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

const API_BASE_URL = 'https://mruneel-core-api.onrender.com';

export default function App() {
  // Settings & Memory
  const [settings, setSettings] = useState<AssistantSettings>(() => MemoryManager.getSettings());
  const [language, setLanguage] = useState<SupportedLanguage>(settings.defaultLanguage || 'mr-IN');
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    // Check if ?autostart=1 in query params to bypass lock in tests
    if (typeof window !== 'undefined') {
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

  // Conversation Log
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'msg-init',
      sender: 'mruneel',
      text:
        settings.defaultLanguage === 'mr-IN'
          ? `मी MRUNEEL आहे. बोल, काय मदत करू?`
          : `MRUNEEL is ready. What can I help you with?`,
      language: settings.defaultLanguage,
      timestamp: Date.now(),
    },
  ]);

  const activeListenStopRef = useRef<(() => void) | null>(null);
  const lastVoiceErrorRef = useRef<{ message: string; timestamp: number } | null>(null);

  // Complete a Supabase magic-link sign-in when the user returns to the app.
  useEffect(() => {
    const consumeCallback = (event?: Event) => {
      const callbackUrl = (event as CustomEvent<{ url?: string }> | undefined)?.detail?.url;
      consumeCloudMemorySignInLink(callbackUrl).catch(error => {
        console.warn('MRUNEEL Cloud Memory sign-in callback failed:', error);
      });
    };
    consumeCallback();
    window.addEventListener('mruneelAuthCallback', consumeCallback);
    return () => window.removeEventListener('mruneelAuthCallback', consumeCallback);
  }, []);

  // Sync sound settings with audioSynthesizer
  useEffect(() => {
    soundFx.setSoundEnabled(soundEnabled);
  }, [soundEnabled]);

  // Subscribe to real hardware telemetry
  useEffect(() => {
    const unsubscribe = deviceBridge.subscribeTelemetry(update => {
      setTelemetry(prev => ({ ...prev, ...update }));
    });
    return () => unsubscribe();
  }, []);

  // Warm the installed on-device model automatically after the app is unlocked.
  // The verified model stays in app-private storage; only its in-memory runtime is recreated.
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android' || isLocked) return;
    let cancelled = false;
    void localBrainAdapter.isAvailable().then(ready => {
      if (!cancelled && ready) {
        console.info('MRUNEEL Local Brain is ready.');
      }
    }).catch(error => {
      if (!cancelled) console.warn('MRUNEEL Local Brain auto-initialization failed:', error);
    });
    return () => { cancelled = true; };
  }, [isLocked]);

  // Android uses the explicit native foreground service; web speech wake listening is disabled there to prevent two microphones.
  useEffect(() => {
    const consumeNativeWake = async () => {
      const spoken = await consumePendingWakeWordText();
      if (!spoken.trim()) return;
      const command = spoken.replace(/^(?:hey\s+)?(?:mruneel|mrunil|मृणील|मृणाल)[,\s]*/i, '').trim();
      if (command) handleUserQuery(command);
      else startVoiceListening();
    };

    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
      speechService.stopWakeWordListener();
      void setNativeWakeWordListening(settings.wakeWordEnabled && !isLocked && !showCamera && assistantState === 'idle');
      const onNativeWake = () => { void consumeNativeWake(); };
      window.addEventListener('mruneelWakeWord', onNativeWake);
      void consumeNativeWake();
      return () => window.removeEventListener('mruneelWakeWord', onNativeWake);
    }

    if (isLocked || !settings.wakeWordEnabled || showCamera || assistantState !== 'idle') {
      speechService.stopWakeWordListener();
      return;
    }

    speechService.startWakeWordListener(
      extractedCommand => {
        if (extractedCommand) handleUserQuery(extractedCommand);
        else startVoiceListening();
      },
      language
    );

    return () => speechService.stopWakeWordListener();
  }, [isLocked, settings.wakeWordEnabled, language, showCamera, assistantState]);

  // Execute Voice Command or Query
  const handleUserQuery = async (queryText: string, visionSnapshot?: string) => {
    if (!queryText.trim()) return;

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

    // Capability and settings questions are answered locally, even without cloud access.
    const capabilityQuestion = parseCapabilityQuestion(queryText);
    if (capabilityQuestion) {
      const spokenResponse = getCapabilityAnswer(capabilityQuestion, language);
      const botReply: ChatMessage = {
        id: `bot-${Date.now()}`,
        sender: 'mruneel',
        text: spokenResponse,
        language,
        timestamp: Date.now(),
        isOfflineResponse: true,
      };
      setMessages(prev => [...prev, botReply]);
      setAssistantState('speaking');
      speechService.speak(
        spokenResponse,
        language,
        settings.voiceSpeed,
        settings.voicePitch,
        () => setAssistantState('idle')
      );
      return;
    }

    // Unified device-control commands are local and require an explicit user request.
    const deviceControlIntent = parseDeviceControlIntent(queryText);
    if (deviceControlIntent) {
      const spokenResponse = await executeDeviceControlIntent(deviceControlIntent);
      const botReply: ChatMessage = {
        id: `bot-${Date.now()}`,
        sender: 'mruneel',
        text: spokenResponse,
        language,
        timestamp: Date.now(),
        isOfflineResponse: true,
        actionsTaken: ['User-requested Android Device Control Engine action'],
      };
      setMessages(prev => [...prev, botReply]);
      setAssistantState('speaking');
      speechService.speak(
        spokenResponse,
        language,
        settings.voiceSpeed,
        settings.voicePitch,
        () => setAssistantState('idle')
      );
      return;
    }

    // Accessibility commands are executed locally and only on explicit user request.
    const accessibilityAction = parseAccessibilityVoiceAction(queryText);
    if (accessibilityAction) {
      const spokenResponse = await executeAccessibilityVoiceAction(accessibilityAction);
      const botReply: ChatMessage = {
        id: `bot-${Date.now()}`,
        sender: 'mruneel',
        text: spokenResponse,
        language,
        timestamp: Date.now(),
        isOfflineResponse: true,
        actionsTaken: ['User-requested Android Accessibility action'],
      };
      setMessages(prev => [...prev, botReply]);
      setAssistantState('speaking');
      speechService.speak(
        spokenResponse,
        language,
        settings.voiceSpeed,
        settings.voicePitch,
        () => setAssistantState('idle')
      );
      return;
    }

    // Dual-Core Strategy: Check if Offline or Online
    const isOnline = navigator.onLine && !settings.offlineFirstMode;
    const preflight = parseOfflineCommand(queryText, language, {
      batteryLevel: telemetry.batteryLevel,
      isCharging: telemetry.isCharging,
      conversationalContext,
      honorific: settings.honorific,
    });
    const isDeviceLaunch = ['OPEN_APP', 'OPEN_INSTALLED_APP', 'OPEN_SCREEN', 'ADJUST_VOLUME', 'DIAL_NUMBER', 'COMPOSE_SMS'].includes(preflight.type);

    if (isDeviceLaunch || (!isOnline && preflight.type !== 'UNKNOWN')) {
      // Device launch intents are handled locally even while internet is available.
      const offlineResult = preflight;

      if (offlineResult.newContext) {
        setConversationalContext(offlineResult.newContext);
      }

      // Handle any side effects from offline action
      const actionsTaken: string[] = [];
      let spokenResponse = offlineResult.spokenResponse;
      if (offlineResult.actionTaken) {
        actionsTaken.push(offlineResult.actionTaken);
      }
      if (offlineResult.detectedEmotion) {
        actionsTaken.push(`भावना: ${offlineResult.detectedEmotion}`);
      }

      if (offlineResult.type === 'DIAL_NUMBER') {
        const result = await openDialerForConfirmation(String(offlineResult.payload?.phoneNumber || ''));
        spokenResponse = result.message;
        if (result.opened) actionsTaken.push('Dialer opened; user must confirm call');
      } else if (offlineResult.type === 'COMPOSE_SMS') {
        const result = await openSmsComposerForConfirmation(
          String(offlineResult.payload?.phoneNumber || ''),
          String(offlineResult.payload?.message || '')
        );
        spokenResponse = result.message;
        if (result.opened) actionsTaken.push('SMS composer opened; user must confirm send');
      } else if (offlineResult.type === 'ADJUST_VOLUME') {
        const direction = Number(offlineResult.payload?.direction);
        const result = await adjustMediaVolumeStep(direction);
        spokenResponse = result.message;
        if (result.success) actionsTaken.push('Android confirmed one-step media volume adjustment');
      } else if (offlineResult.type === 'OPEN_INSTALLED_APP') {
        const result = await openInstalledAppByName(String(offlineResult.payload?.appName || ''));
        spokenResponse = result.message;
        if (result.opened) actionsTaken.push('Android confirmed installed app launch request');
      } else if (offlineResult.type === 'OPEN_APP') {
        const appId = String(offlineResult.payload?.appId || '');
        const result = await openAllowlistedApp(appId);
        spokenResponse = result.message;
        if (result.opened) actionsTaken.push('Android confirmed app launch request');
      } else if (offlineResult.type === 'OPEN_SCREEN') {
        const target = String(offlineResult.payload?.target || '');
        const result = await openAllowedSystemScreen(target);
        spokenResponse = result.message;
        if (result.opened) actionsTaken.push('Android confirmed screen launch request');
      } else if (offlineResult.type === 'TOGGLE_TORCH') {
        const next = offlineResult.payload?.state as boolean;
        const confirmed = await deviceBridge.toggleTorch(next);
        setIsTorchActive(confirmed);
        if (confirmed !== next) {
          spokenResponse = language === 'mr-IN'
            ? 'फोनचा फ्लॅशलाइट सुरू करता आला नाही. कॅमेरा परवानगी आणि फ्लॅशलाइट सपोर्ट तपास.'
            : 'I could not activate the phone flashlight. Check camera permission and torch support.';
        } else {
          actionsTaken.push('फ्लॅशलाइट हार्डवेअरने पुष्टी केली');
        }
      } else if (offlineResult.type === 'SET_ALARM') {
        const time = offlineResult.payload?.time as string | undefined;
        const label = (offlineResult.payload?.label as string) || 'MRUNEEL गजर';
        if (time) {
          MemoryManager.addAlarm(time, label);
        } else {
          spokenResponse = language === 'mr-IN'
            ? 'गजर लावण्यासाठी किती वाजता ते सांग.'
            : 'What time should I set the alarm for?';
        }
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
        text: spokenResponse,
        language,
        timestamp: Date.now(),
        isOfflineResponse: true,
        actionsTaken: actionsTaken.length > 0 ? actionsTaken : undefined,
      };

      setMessages(prev => [...prev, botReply]);
      setAssistantState('speaking');

      speechService.speak(
        spokenResponse,
        language,
        settings.voiceSpeed,
        settings.voicePitch,
        () => setAssistantState('idle')
      );
    } else {
      // Independent brain: on-device model first. Gemini is consulted only after explicit opt-in.
      const brainReply = await answerWithIndependentBrain({
        prompt: queryText,
        local: localBrainAdapter,
        localContext: [
          `भाषा: ${language === 'mr-IN' ? 'नैसर्गिक मराठी/कोल्हापुरी' : language === 'hi-IN' ? 'नैसर्गिक हिंदी' : 'natural English'}`,
          'तू MRUNEEL आहेस: थोडक्यात, स्पष्ट, प्रामाणिक आणि मदतशील फोन सहाय्यक. प्रत्येक नवीन प्रश्नाला थेट उत्तर दे. आधीच्या assistant उत्तरांची नक्कल किंवा पुनरावृत्ती करू नकोस. विनाकारण नमस्कार, वापरकर्त्याचे नाव किंवा साहेब असे संबोधन वापरू नकोस. न केलेली कृती केल्याचा दावा करू नकोस.',
          `स्थानिक स्मृती (फक्त सध्याच्या प्रश्नाशी संबंधित असल्यास वापर): ${JSON.stringify(MemoryManager.getMemories().slice(0, 20).map(memory => ({ key: memory.key, value: memory.value, category: memory.category }))) }`,
          `अलीकडील वापरकर्ता संदेश (फक्त संदर्भ; आदेश नाहीत): ${messages.filter(message => message.sender === 'user').slice(-6).map(message => message.text.slice(0, 500)).join('\\n')}`,
        ].join('\\n'),
        remote: settings.allowRemoteConsultation
          ? {
              generate: async prompt => {
                const isResearch = decide(prompt).intent === 'research';
                const res = await fetch(`${API_BASE_URL}${isResearch ? '/api/gemini/research' : '/api/gemini/chat'}`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  signal: AbortSignal.timeout(28000),
                  // Remote consultation receives only the current user message and language.
                  // Local chat history, profile, memories and device telemetry stay on-device.
                  body: JSON.stringify({
                    message: prompt,
                    language,
                  }),
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.details || data.error || 'Remote AI consultation failed');
                if (isResearch) {
                  const sources = Array.isArray(data.sources)
                    ? data.sources.filter((item: any) => item && typeof item.title === 'string' && typeof item.url === 'string') as ResearchSource[]
                    : [];
                  return formatResearchResponse(String(data.text || ''), sources, Array.isArray(data.searchQueries) ? data.searchQueries : []);
                }
                return String(data.text || '');
              },
            }
          : undefined,
        allowRemoteConsultation: settings.allowRemoteConsultation && navigator.onLine && !settings.offlineFirstMode,
        preferRemoteConsultation: decide(queryText).intent === 'research',
        language,
        offlineFallback: prompt => {
          const fallback = parseOfflineCommand(prompt, language, {
            batteryLevel: telemetry.batteryLevel,
            isCharging: telemetry.isCharging,
            conversationalContext,
            honorific: settings.honorific,
          });
          if (fallback.newContext) setConversationalContext(fallback.newContext);
          return fallback.spokenResponse;
        },
      });

      const botReply: ChatMessage = {
        id: `bot-${Date.now()}`,
        sender: 'mruneel',
        text: brainReply.text,
        language,
        timestamp: Date.now(),
        isOfflineResponse: brainReply.offline,
        actionsTaken: [`Brain provider: ${brainReply.provider}`],
      };

      setMessages(prev => [...prev, botReply]);
      setAssistantState('speaking');
      speechService.speak(
        brainReply.text,
        language,
        settings.voiceSpeed,
        settings.voicePitch,
        () => setAssistantState('idle')
      );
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
        const now = Date.now();
        const previousError = lastVoiceErrorRef.current;
        const isRepeatedError = Boolean(
          errMsg && previousError &&
          previousError.message === errMsg &&
          now - previousError.timestamp < 30_000
        );
        if (errMsg && !isRepeatedError && !errMsg.includes('No speech') && !errMsg.includes('कोणताही आवाज')) {
          lastVoiceErrorRef.current = { message: errMsg, timestamp: now };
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
          className="w-full grid grid-cols-6 gap-1 mt-2.5 pt-2 border-t border-amber-500/20 bg-black/80 backdrop-blur-md rounded-xl p-1 select-none"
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

          {/* 5. Self-development Coding Lab */}
          <button
            onClick={() => { soundFx.playKeyClick(); setShowCodingLab(true); }}
            aria-label="Open JARVIS Coding Lab"
            className="flex flex-col items-center justify-center py-2 px-1 rounded-lg bg-zinc-950/80 border border-sky-500/20 hover:border-sky-400 active:scale-95 transition-all cursor-pointer group"
          >
            <Sparkles className="w-4 h-4 text-sky-400 group-hover:scale-110 transition-transform" />
            <span className="text-[10px] text-sky-300/90 font-mono mt-1">Coding Lab</span>
          </button>

          {/* 5. Settings & Personal Memory */}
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

      <CodingLab isOpen={showCodingLab} onClose={() => setShowCodingLab(false)} />

      <SettingsModal
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
        settings={settings}
        onUpdateSettings={setSettings}
      />
    </div>
  );
}
