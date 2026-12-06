import React, { useState } from 'react';
import {
  Settings,
  Brain,
  Sliders,
  Shield,
  Plus,
  Trash2,
  X,
  Volume2,
  Lock,
  Smartphone,
  ExternalLink,
  AlertTriangle,
  Flashlight,
  Activity,
  BatteryCharging,
} from 'lucide-react';
import { AssistantSettings, PersonalMemory, SupportedLanguage } from '../types/assistant';
import { MemoryManager } from '../utils/memoryManager';
import { saveNewPin, isCustomPinConfigured } from '../utils/security';
import { soundFx } from '../utils/audioSynthesizer';
import { deviceBridge } from '../utils/deviceBridge';
import { androidSettings } from '../utils/androidSettings';
import { androidDeviceActions } from '../utils/androidDeviceActions';
import { localBrainAdapter } from '../core/localBrainBridge';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AssistantSettings;
  onUpdateSettings: (newSettings: AssistantSettings) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
}) => {
  const [activeTab, setActiveTab] = useState<'voice' | 'memory' | 'security' | 'device' | 'brain'>('voice');
  const [memories, setMemories] = useState<PersonalMemory[]>(() => MemoryManager.getMemories());

  // Form states for memory
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');
  const [newCategory, setNewCategory] = useState<PersonalMemory['category']>('personal');

  // Security state
  const [newPinInput, setNewPinInput] = useState('');
  const [pinChangeMsg, setPinChangeMsg] = useState('');
  const [nativeTorch, setNativeTorch] = useState(false);
  const [deviceActionMsg, setDeviceActionMsg] = useState('');
  const [deviceStatus, setDeviceStatus] = useState<{batteryLevel:number|null; isCharging:boolean; isOnline:boolean; networkType:string; musicVolume:number; musicVolumeMax:number} | null>(null);
  const [modelChecksum, setModelChecksum] = useState('1325ae366d31950f137c9c357b9fa89448b176d76998180c08ceaca78bba98be');
  const [modelImportStatus, setModelImportStatus] = useState('Model status तपासण्यासाठी Refresh करा.');
  const [modelBusy, setModelBusy] = useState(false);

  if (!isOpen) return null;

  const handleSettingChange = <K extends keyof AssistantSettings>(key: K, value: AssistantSettings[K]) => {
    if (key === 'biometricLockEnabled' && value === true && !isCustomPinConfigured()) {
      setPinChangeMsg('App lock सुरू करण्यापूर्वी नवीन PIN सेट कर. Default PIN सुरक्षित नाही.');
      return;
    }
    soundFx.playKeyClick();
    const updated = { ...settings, [key]: value };
    onUpdateSettings(updated);
    MemoryManager.saveSettings(updated);
  };

  const handleAddMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKey.trim() || !newValue.trim()) return;
    soundFx.playAffirmative();
    deviceBridge.vibrate(50);
    MemoryManager.addMemory(newKey.trim(), newValue.trim(), newCategory);
    setMemories(MemoryManager.getMemories());
    setNewKey('');
    setNewValue('');
  };

  const handleDeleteMemory = (id: string) => {
    soundFx.playKeyClick();
    MemoryManager.deleteMemory(id);
    setMemories(MemoryManager.getMemories());
  };

  const handleRefreshLocalModel = async () => {
    const status = await localBrainAdapter.getStatus();
    setModelImportStatus(status?.modelInstalled
      ? `Model installed: ${(status.modelBytes / (1024 * 1024)).toFixed(0)} MB. Initialized: ${status.initialized ? 'Yes' : 'No'}.`
      : 'या App च्या private storage मध्ये model install नाही.');
  };

  const handleImportLocalModel = async () => {
    setModelBusy(true);
    setModelImportStatus('Android file picker उघडत आहे...');
    try {
      const imported = await localBrainAdapter.importModel(modelChecksum.trim());
      setModelImportStatus(`Verified model installed: ${imported.fileName} (${(imported.modelBytes / (1024 * 1024)).toFixed(0)} MB).`);
    } catch (error) {
      setModelImportStatus(error instanceof Error ? error.message : 'Model import failed.');
    } finally {
      setModelBusy(false);
    }
  };

  const handleInitializeLocalModel = async () => {
    setModelBusy(true);
    setModelImportStatus('Local Brain initialize होत आहे...');
    try {
      const result = await localBrainAdapter.initialize();
      setModelImportStatus(result.ready ? 'Local Brain READY.' : `Initialize failed: ${result.message}`);
    } catch (error) {
      setModelImportStatus(error instanceof Error ? error.message : 'Initialization failed.');
    } finally {
      setModelBusy(false);
    }
  };

  const handleUpdatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPinInput.length !== 4 || !/^\d{4}$/.test(newPinInput)) {
      setPinChangeMsg('पिन नेमका ४ अंकी असणे आवश्यक आहे (Must be 4 digits)');
      return;
    }
    soundFx.playAffirmative();
    deviceBridge.vibrate([40, 40, 80]);
    await saveNewPin(newPinInput);
    handleSettingChange('pinCode', newPinInput);
    setPinChangeMsg('नवीन पिन यशस्वीरित्या सेट केला! (PIN updated)');
    setNewPinInput('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-xl flex items-center justify-center p-4 select-none">
      <div className="w-full max-w-2xl bg-zinc-950 border border-amber-500/30 rounded-2xl overflow-hidden flex flex-col max-h-[88vh] shadow-[0_0_60px_rgba(245,158,11,0.2)]">
        {/* Header */}
        <div className="px-5 py-3.5 bg-amber-950/40 border-b border-amber-500/20 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-amber-400" />
            <h2 className="font-mono text-sm tracking-wider text-amber-300 font-bold">
              MRUNEEL CONFIGURATION & MEMORY
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 rounded-full text-amber-400/80 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-amber-500/20 bg-black/40">
          <button
            onClick={() => { soundFx.playKeyClick(); setActiveTab('voice'); }}
            className={`flex-1 py-2.5 text-xs font-mono font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'voice'
                ? 'text-amber-300 border-b-2 border-amber-400 bg-amber-950/30'
                : 'text-amber-500/60 hover:text-amber-400'
            }`}
          >
            <Sliders className="w-4 h-4" /> व्हॉइस व प्रणाली
          </button>

          <button
            onClick={() => { soundFx.playKeyClick(); setActiveTab('brain'); }}
            className={`flex-1 py-2.5 text-xs font-mono font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${activeTab === 'brain' ? 'text-amber-300 border-b-2 border-amber-400 bg-amber-950/30' : 'text-amber-500/60 hover:text-amber-400'}`}
          >
            <Brain className="w-4 h-4" /> Local Brain
          </button>

          <button
            onClick={() => { soundFx.playKeyClick(); setActiveTab('memory'); }}
            className={`flex-1 py-2.5 text-xs font-mono font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'memory'
                ? 'text-amber-300 border-b-2 border-amber-400 bg-amber-950/30'
                : 'text-amber-500/60 hover:text-amber-400'
            }`}
          >
            <Brain className="w-4 h-4" /> एआय स्मृती (Memory)
          </button>

          <button
            onClick={() => { soundFx.playKeyClick(); setActiveTab('security'); }}
            className={`flex-1 py-2.5 text-xs font-mono font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'security'
                ? 'text-amber-300 border-b-2 border-amber-400 bg-amber-950/30'
                : 'text-amber-500/60 hover:text-amber-400'
            }`}
          >
            <Shield className="w-4 h-4" /> सुरक्षा व पिन
          </button>
          <button
            onClick={() => { soundFx.playKeyClick(); setActiveTab('device'); }}
            className={`flex-1 py-2.5 text-xs font-mono font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${activeTab === 'device' ? 'text-amber-300 border-b-2 border-amber-400 bg-amber-950/30' : 'text-amber-500/60 hover:text-amber-400'}`}
          >
            <Smartphone className="w-4 h-4" /> Device / Developer
          </button>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {activeTab === 'brain' && (
            <div className="space-y-4 text-xs text-amber-200">
              <div className="p-4 rounded-xl hud-panel space-y-3">
                <div className="font-bold text-amber-300 font-mono">MRUNEEL LOCAL BRAIN • ON-DEVICE AI</div>
                <p className="text-amber-200/80">Gemma 3 1B INT4 model साधारण 584 MB. Galaxy A15 वर वेग व Marathi quality प्रत्यक्ष तपासणे आवश्यक आहे.</p>
                <a href="https://huggingface.co/litert-community/Gemma3-1B-IT/resolve/main/gemma3-1b-it-int4.litertlm" target="_blank" rel="noreferrer" className="block rounded-lg border border-amber-500/30 px-3 py-2 text-amber-300 underline">Official LiteRT model download</a>
                <label className="block text-[11px] text-amber-400/80">Pinned SHA-256 checksum</label>
                <input type="text" value={modelChecksum} onChange={e => setModelChecksum(e.target.value)} className="w-full bg-black/80 border border-amber-500/30 rounded-lg px-3 py-2 text-amber-200 font-mono" />
                <button onClick={handleImportLocalModel} disabled={modelBusy} className="w-full rounded-lg border border-amber-400/50 px-3 py-2.5 text-amber-200 disabled:opacity-50">{modelBusy ? 'PLEASE WAIT…' : 'SELECT MODEL & VERIFY'}</button>
                <button onClick={handleInitializeLocalModel} disabled={modelBusy} className="w-full rounded-lg border border-emerald-500/30 px-3 py-2 text-emerald-300 disabled:opacity-50">INITIALIZE LOCAL BRAIN</button>
                <button onClick={handleRefreshLocalModel} className="w-full rounded-lg border border-amber-500/20 px-3 py-2 text-amber-300">REFRESH MODEL STATUS</button>
                <p className="text-[11px] text-amber-300/80 break-words">{modelImportStatus}</p>
              </div>
            </div>
          )}

          {/* TAB 1: VOICE & PREFERENCES */}
          {activeTab === 'voice' && (
            <div className="space-y-4 text-xs text-amber-200">
              {/* User Honorific & Name */}
              <div className="p-3.5 rounded-xl hud-panel space-y-3">
                <div className="font-bold text-amber-300 font-mono">वापरकर्ता प्रोफाइल (User Identity)</div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-amber-400/80 mb-1">नाव (Name)</label>
                    <input
                      type="text"
                      value={settings.userName}
                      onChange={e => handleSettingChange('userName', e.target.value)}
                      className="w-full bg-black/80 border border-amber-500/30 rounded-lg px-3 py-1.5 text-amber-200 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-amber-400/80 mb-1">आदरार्थी संबोधन (Honorific)</label>
                    <select
                      value={settings.honorific}
                      onChange={e => handleSettingChange('honorific', e.target.value)}
                      className="w-full bg-black/80 border border-amber-500/30 rounded-lg px-3 py-1.5 text-amber-200 focus:outline-none focus:border-amber-400"
                    >
                      <option value="साहेब">साहेब (Saheb)</option>
                      <option value="श्रीमान">श्रीमान (Sir / Shreeman)</option>
                      <option value="Sir">Sir</option>
                      <option value="Boss">Boss</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Language Preference */}
              <div className="p-3.5 rounded-xl hud-panel space-y-2">
                <div className="font-bold text-amber-300 font-mono">डीफॉल्ट भाषा (Default Language)</div>
                <div className="grid grid-cols-3 gap-2">
                  {(['mr-IN', 'hi-IN', 'en-US'] as SupportedLanguage[]).map(lang => (
                    <button
                      key={lang}
                      onClick={() => handleSettingChange('defaultLanguage', lang)}
                      className={`p-2.5 rounded-lg border text-center transition-all cursor-pointer ${
                        settings.defaultLanguage === lang
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-bold shadow-[0_0_15px_rgba(245,158,11,0.2)]'
                          : 'bg-black/60 border-zinc-800 text-zinc-400 hover:border-amber-500/40'
                      }`}
                    >
                      {lang === 'mr-IN' ? 'मराठी (Marathi)' : lang === 'hi-IN' ? 'हिंदी (Hindi)' : 'English (MRUNEEL)'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Voice Speed & Pitch */}
              <div className="p-3.5 rounded-xl hud-panel space-y-3">
                <div className="font-bold text-amber-300 font-mono flex items-center gap-1.5">
                  <Volume2 className="w-4 h-4 text-amber-400" />
                  <span>आवाज गती व पट्टी (Speech Pitch & Speed)</span>
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-amber-400/80 mb-1">
                    <span>बोलण्याची गती (Speed)</span>
                    <span className="font-mono">{settings.voiceSpeed}x</span>
                  </div>
                  <input
                    type="range"
                    min="0.8"
                    max="1.3"
                    step="0.05"
                    value={settings.voiceSpeed}
                    onChange={e => handleSettingChange('voiceSpeed', parseFloat(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-amber-400/80 mb-1">
                    <span>आवाज पट्टी (Pitch)</span>
                    <span className="font-mono">{settings.voicePitch}x</span>
                  </div>
                  <input
                    type="range"
                    min="0.8"
                    max="1.2"
                    step="0.05"
                    value={settings.voicePitch}
                    onChange={e => handleSettingChange('voicePitch', parseFloat(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>
              </div>

              {/* Toggles */}
              <div className="p-3.5 rounded-xl hud-panel space-y-3">
                <div className="font-bold text-amber-300 font-mono">सहाय्यक स्विचेस (System Toggles)</div>
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-amber-200">Foreground wake word "मृणील"</span>
                    <p className="text-[11px] text-amber-500/60">फक्त app वापरताना/idle स्थितीत. Screen-off किंवा 24/7 listening हमखास नाही. Android speech provider online सेवा वापरू शकतो; offline processing ची हमी नाही.</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.wakeWordEnabled}
                    onChange={e => handleSettingChange('wakeWordEnabled', e.target.checked)}
                    className="w-5 h-5 accent-amber-500 cursor-pointer"
                  />
                </div>
                <div className="flex items-center justify-between border-t border-amber-500/10 pt-2">
                  <div>
                    <span className="font-semibold text-amber-200">MRUNEEL ऑडिओ इफेक्ट्स</span>
                    <p className="text-[11px] text-amber-500/60">Futuristic resonant golden HUD sounds</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.soundEffectsEnabled}
                    onChange={e => handleSettingChange('soundEffectsEnabled', e.target.checked)}
                    className="w-5 h-5 accent-amber-500 cursor-pointer"
                  />
                </div>
                <div className="flex items-center justify-between border-t border-amber-500/10 pt-2">
                  <div>
                    <span className="font-semibold text-amber-200">स्थानिक ऑफलाइन मोड (Autonomous Offline-First)</span>
                    <p className="text-[11px] text-amber-500/60">Force on-device Marathi engine without internet queries</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.offlineFirstMode}
                    onChange={e => handleSettingChange('offlineFirstMode', e.target.checked)}
                    className="w-5 h-5 accent-amber-500 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: AI PERSONAL MEMORY */}
          {activeTab === 'memory' && (
            <div className="space-y-4">
              <div className="p-3 bg-amber-950/20 border border-amber-500/20 rounded-xl text-xs text-amber-300">
                <p>
                  मृणीलच्या स्मृती या डिव्हाइसवर साठतात. Cloud AI सोबत शेअर करणे स्वतंत्र परवानगीनेच सुरू होईल.
                </p>
              </div>
              <div className="p-3 rounded-xl border border-amber-500/30 bg-black/70 text-xs text-amber-200 flex items-center justify-between gap-3">
                <div>
                  <strong className="text-amber-300">Cloud AI ला स्मृती पाठवण्याची परवानगी</strong>
                  <p className="mt-1 text-[11px] text-amber-400/70">OFF असेल तर तुमच्या वैयक्तिक memory entries server ला पाठवल्या जाणार नाहीत. Default OFF.</p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.cloudMemoryConsent}
                  onChange={e => handleSettingChange('cloudMemoryConsent', e.target.checked)}
                  aria-label="Allow personal memories to be sent to cloud AI"
                  className="w-5 h-5 accent-amber-500 cursor-pointer shrink-0"
                />
              </div>

              {/* Add Memory Form */}
              <form onSubmit={handleAddMemory} className="p-3 rounded-xl hud-panel space-y-2">
                <div className="text-xs font-mono text-amber-300 font-bold">नवीन स्मृती जोडा (Add Memory)</div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="की (उदा. आवडता छंद)"
                    value={newKey}
                    onChange={e => setNewKey(e.target.value)}
                    className="bg-black/80 border border-amber-500/30 rounded-lg px-3 py-1.5 text-xs text-amber-200 focus:outline-none focus:border-amber-400"
                    required
                  />
                  <select
                    value={newCategory}
                    onChange={e => setNewCategory(e.target.value as PersonalMemory['category'])}
                    className="bg-black/80 border border-amber-500/30 rounded-lg px-2 py-1.5 text-xs text-amber-200 focus:outline-none focus:border-amber-400"
                  >
                    <option value="personal">वैयक्तिक (Personal)</option>
                    <option value="preference">प्राधान्य (Preference)</option>
                    <option value="routine">दिनचर्या (Routine)</option>
                    <option value="contact">संपर्क (Contact)</option>
                  </select>
                </div>
                <input
                  type="text"
                  placeholder="तपशील (उदा. तंत्रज्ञान आणि कोडिंग करणे)"
                  value={newValue}
                  onChange={e => setNewValue(e.target.value)}
                  className="w-full bg-black/80 border border-amber-500/30 rounded-lg px-3 py-1.5 text-xs text-amber-200 focus:outline-none focus:border-amber-400"
                  required
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-black font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" /> स्मृती जतन करा
                  </button>
                </div>
              </form>

              {/* Memory List */}
              <div className="space-y-2">
                {memories.map(mem => (
                  <div
                    key={mem.id}
                    className="p-3 rounded-xl bg-black/60 border border-amber-500/20 flex items-center justify-between"
                  >
                    <div>
                      <div className="font-bold text-amber-300 text-xs">{mem.key}</div>
                      <div className="text-xs text-amber-200/90">{mem.value}</div>
                      <div className="text-[10px] text-amber-500/50 font-mono mt-0.5">
                        वर्गवारी: {mem.category}
                      </div>
                    </div>
                    <button
                      onClick={() => handleDeleteMemory(mem.id)}
                      aria-label={`Delete memory ${mem.key}`}
                      className="p-1.5 text-zinc-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: ANDROID DEVICE / DEVELOPER CONTROLS */}
          {activeTab === 'device' && (
            <div className="space-y-3 text-xs text-amber-200">
              <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-950/20 flex gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  <strong className="text-amber-300">OS-controlled settings</strong>
                  <p className="mt-1 text-amber-200/80">MRUNEEL फक्त Android Settings उघडतो. Permission, Developer Options, Accessibility किंवा special access स्वतःहून बदलत नाही. तिथे तू स्वतः निवड कर.</p>
                </div>
              </div>
              <div className="p-3 rounded-xl hud-panel space-y-2">
                <div className="font-bold text-amber-300 font-mono">Quick device actions (Android native)</div>
                <p className="text-[11px] text-amber-400/70">खालील controls फक्त तू बटण दाबल्यावर चालतील. Torch साठी Camera permission मागितली जाऊ शकते.</p>
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => androidDeviceActions.openScreen('wifi').then(() => setDeviceActionMsg('Wi-Fi settings opened')).catch(e => setDeviceActionMsg(e?.message || 'Could not open Wi-Fi settings'))}
                    className="p-2.5 rounded-lg border border-amber-500/30 bg-black/70 text-amber-200">📶 Wi-Fi settings</button>
                  <button onClick={() => androidDeviceActions.openScreen('bluetooth').then(() => setDeviceActionMsg('Bluetooth settings opened')).catch(e => setDeviceActionMsg(e?.message || 'Could not open Bluetooth settings'))}
                    className="p-2.5 rounded-lg border border-amber-500/30 bg-black/70 text-amber-200">ᛒ Bluetooth settings</button>
                  <button onClick={() => androidDeviceActions.openScreen('settings').then(() => setDeviceActionMsg('Android Settings opened')).catch(e => setDeviceActionMsg(e?.message || 'Could not open Settings'))}
                    className="p-2.5 rounded-lg border border-amber-500/30 bg-black/70 text-amber-200">⚙ Android Settings</button>
                  <button onClick={() => androidDeviceActions.openScreen('camera').then(() => setDeviceActionMsg('Camera app opened')).catch(e => setDeviceActionMsg(e?.message || 'Could not open camera'))}
                    className="p-2.5 rounded-lg border border-amber-500/30 bg-black/70 text-amber-200">📷 Camera app</button>
                  <button onClick={() => androidDeviceActions.openScreen('dialer').then(() => setDeviceActionMsg('Dialer opened; no call placed')).catch(e => setDeviceActionMsg(e?.message || 'Could not open dialer'))}
                    className="col-span-2 p-2.5 rounded-lg border border-amber-500/30 bg-black/70 text-amber-200">☎ Phone dialer (no call)</button>
                  <button onClick={() => androidDeviceActions.setTorch(!nativeTorch).then(r => { setNativeTorch(r.enabled); setDeviceActionMsg(r.enabled ? 'Torch ON' : 'Torch OFF'); }).catch(e => setDeviceActionMsg(e?.message || 'Torch action failed'))}
                    className="p-2.5 rounded-lg border border-amber-500/30 bg-black/70 text-amber-200 flex items-center justify-center gap-2"><Flashlight className="w-4 h-4"/>Torch {nativeTorch ? 'OFF' : 'ON'}</button>
                  <button onClick={() => androidDeviceActions.vibrate(120).then(() => setDeviceActionMsg('Vibration triggered')).catch(e => setDeviceActionMsg(e?.message || 'Vibration failed'))}
                    className="p-2.5 rounded-lg border border-amber-500/30 bg-black/70 text-amber-200">📳 Vibrate</button>
                  <button onClick={() => androidDeviceActions.volumeDown().then(r => setDeviceActionMsg('Music volume: '+r.volume+'/'+r.max)).catch(e => setDeviceActionMsg(e?.message || 'Volume action failed'))}
                    className="p-2.5 rounded-lg border border-amber-500/30 bg-black/70 text-amber-200">🔉 Volume −</button>
                  <button onClick={() => androidDeviceActions.volumeUp().then(r => setDeviceActionMsg('Music volume: '+r.volume+'/'+r.max)).catch(e => setDeviceActionMsg(e?.message || 'Volume action failed'))}
                    className="p-2.5 rounded-lg border border-amber-500/30 bg-black/70 text-amber-200">🔊 Volume +</button>
                  <button onClick={() => androidDeviceActions.getStatus().then(r => { setDeviceStatus(r); setNativeTorch(r.torchEnabled); setDeviceActionMsg('Device status refreshed'); }).catch(e => setDeviceActionMsg(e?.message || 'Status unavailable'))}
                    className="col-span-2 p-2.5 rounded-lg border border-amber-500/30 bg-black/70 text-amber-200 flex items-center justify-center gap-2"><Activity className="w-4 h-4"/>Read live device status</button>
                </div>
                {deviceActionMsg && <p className="text-emerald-300">{deviceActionMsg}</p>}
                {deviceStatus && <div className="text-[11px] text-amber-200/80 grid grid-cols-2 gap-1 border-t border-amber-500/20 pt-2">
                  <span>Battery: {deviceStatus.batteryLevel == null ? 'Unavailable' : deviceStatus.batteryLevel+'%'}</span>
                  <span>Charging: {deviceStatus.isCharging ? 'Yes' : 'No'}</span>
                  <span>Network: {deviceStatus.networkType} ({deviceStatus.isOnline ? 'Online' : 'Offline'})</span>
                  <span>Music volume: {deviceStatus.musicVolume}/{deviceStatus.musicVolumeMax}</span>
                </div>}
              </div>
              {[
                { title: 'App permissions / App info', detail: 'Camera, microphone, location आणि app permissions तपासा', fn: androidSettings.openAppSettings },
                { title: 'Developer Options', detail: 'USB debugging, animation scale व इतर developer settings (Android मध्ये आधी enable असणे आवश्यक)', fn: androidSettings.openDeveloperOptions },
                { title: 'Accessibility settings', detail: 'Accessibility service सेटिंग्ज; MRUNEEL सध्या service enable करत नाही', fn: androidSettings.openAccessibilitySettings },
                { title: 'Notification settings', detail: 'MRUNEEL notifications परवानगी / channel व्यवस्थापन', fn: androidSettings.openNotificationSettings },
                { title: 'Battery optimization', detail: 'Background battery restrictions पाहा; exemption स्वतः मंजूर कर', fn: androidSettings.openBatterySettings },
                { title: 'Voice input settings', detail: 'Voice input settings; default assistant selection may vary by Android version', fn: androidSettings.openAssistantSettings },
                { title: 'Exact alarms', detail: 'Exact alarm special access (Android 12+)', fn: androidSettings.openExactAlarmSettings },
              ].map(item => (
                <button key={item.title} onClick={() => item.fn().catch(err => window.alert(err?.message || 'Settings उघडता आले नाही'))}
                  className="w-full text-left p-3 rounded-xl bg-black/60 border border-amber-500/20 hover:border-amber-400/50 flex items-center justify-between gap-3">
                  <div><div className="font-bold text-amber-300">{item.title}</div><p className="mt-1 text-amber-400/70">{item.detail}</p></div>
                  <ExternalLink className="w-4 h-4 shrink-0 text-amber-400" />
                </button>
              ))}
              <p className="text-[11px] text-amber-500/60">Developer controls म्हणजे unrestricted access नाही. USB debugging आणि system-level control enable केल्याने security risk वाढू शकतो; गरज असेल तेव्हाच वापर.</p>
            </div>
          )}
          {/* TAB 3: SECURITY */}
          {activeTab === 'security' && (
            <div className="space-y-4 text-xs text-amber-200">
              <div className="p-3.5 rounded-xl hud-panel space-y-3">
                <div className="font-bold text-amber-300 font-mono flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-amber-400" />
                  <span>मास्टर पिन बदला (Update Master PIN)</span>
                </div>
                <form onSubmit={handleUpdatePin} className="space-y-3">
                  <p className="text-[11px] text-amber-400/80">
                    सध्याचा default PIN बदलून स्वतःचा PIN सेट करा. App lock सुरू करण्यापूर्वी custom PIN आवश्यक आहे.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      maxLength={4}
                      placeholder="४ अंकी पिन (e.g. 5678)"
                      value={newPinInput}
                      onChange={e => setNewPinInput(e.target.value.replace(/\D/g, ''))}
                      className="w-48 bg-black/80 border border-amber-500/40 rounded-lg px-3 py-2 text-amber-200 font-mono text-center tracking-widest text-sm focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="submit"
                      disabled={newPinInput.length !== 4}
                      className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-black font-bold text-xs cursor-pointer"
                    >
                      पिन बदला
                    </button>
                  </div>
                  {pinChangeMsg && (
                    <div className="text-emerald-400 font-mono text-xs">{pinChangeMsg}</div>
                  )}
                </form>
              </div>

              <div className="p-3.5 rounded-xl hud-panel space-y-3">
                <div className="font-bold text-amber-300 font-mono">बायोमेट्रिक ऑटो-लॉक</div>
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-amber-200">अॅप सुरू करताना PIN सुरक्षा लॉक विचारा</span>
                    <p className="text-[11px] text-amber-500/60">Require PIN on app launch; biometric unlock is not implemented yet</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.biometricLockEnabled}
                    onChange={e => handleSettingChange('biometricLockEnabled', e.target.checked)}
                    className="w-5 h-5 accent-amber-500 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
