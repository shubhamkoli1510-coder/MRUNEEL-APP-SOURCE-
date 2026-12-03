import { SupportedLanguage } from '../types/assistant';
import {
  ConversationalContext,
  getMarathiConversationalResponse,
  detectEmotion,
  EmotionType,
} from './marathiConversationalEngine';
import { solveMathOrLogic } from './localMathAndReasoning';
import { getLocalGeneralKnowledge } from './localGeneralKnowledge';

export interface OfflineAction {
  type:
    | 'SET_ALARM'
    | 'CHECK_BATTERY'
    | 'TOGGLE_TORCH'
    | 'ADJUST_VOLUME'
    | 'OPEN_SCREEN'
    | 'OPEN_APP'
    | 'ADD_NOTE'
    | 'SET_REMINDER'
    | 'OPEN_CAMERA'
    | 'LOCK_SYSTEM'
    | 'MATHEMATICS'
    | 'GENERAL_KNOWLEDGE'
    | 'CONVERSATIONAL'
    | 'EMOTIONAL_SUPPORT'
    | 'INTERNET_LIMITATION'
    | 'GENERAL_RESPONSE'
    | 'UNKNOWN';
  spokenResponse: string;
  payload?: Record<string, unknown>;
  actionTaken?: string;
  newContext?: ConversationalContext;
  detectedEmotion?: EmotionType;
}

/**
 * Extracts a time string (HH:MM in 24h format) from text
 */
export function extractTimeFromText(text: string): string | null {
  const lower = text.toLowerCase();

  // Matches "7:30", "07:30", "7:30 am", "8:15 pm"
  const colonMatch = lower.match(/(\d{1,2}):(\d{2})\s*(am|pm)?/);
  if (colonMatch) {
    let hours = parseInt(colonMatch[1], 10);
    const minutes = colonMatch[2].padStart(2, '0');
    const meridiem = colonMatch[3];
    if (meridiem === 'pm' && hours < 12) hours += 12;
    if (meridiem === 'am' && hours === 12) hours = 0;
    return `${hours.toString().padStart(2, '0')}:${minutes}`;
  }

  // Matches "7 am", "8 pm", "7 वाजता", "८ वाजता", "7 बजे"
  const devanagariDigits: Record<string, string> = {
    '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
    '५': '5', '६': '6', '७': '7', '८': '8', '९': '9'
  };
  let normalizedText = lower;
  for (const [d, num] of Object.entries(devanagariDigits)) {
    normalizedText = normalizedText.replaceAll(d, num);
  }

  const hourMatch = normalizedText.match(/(\d{1,2})\s*(am|pm|वाजता|बजे|o'clock)?/);
  if (hourMatch) {
    let hours = parseInt(hourMatch[1], 10);
    const meridiem = hourMatch[2];
    if (meridiem === 'pm' && hours < 12) hours += 12;
    if (hours >= 0 && hours <= 23) {
      return `${hours.toString().padStart(2, '0')}:00`;
    }
  }

  return null;
}

/**
 * Detect language of a given text prompt
 */
export function detectLanguage(text: string, preferred: SupportedLanguage = 'mr-IN'): SupportedLanguage {
  const hasDevanagari = /[\u0900-\u097F]/.test(text);
  if (!hasDevanagari) return 'en-US';

  const marathiMarkers = [
    'आहे', 'आहेत', 'करा', 'लावा', 'दाखवा', 'सांगा', 'नाही', 'मी', 'माझे', 'माझ्या', 'माझ्याकडे',
    'वाजता', 'मदत', 'कसे', 'काय', 'होय', 'वाटत', 'फार', 'खूप', 'उदास', 'राग', 'आनंद', 'ताण',
    'कधी', 'असतो', 'असतात', 'कोणती', 'कोणता', 'कोणते', 'किती', 'झाले', 'झाली', 'झाला', 'होतात',
    'राहिले', 'उरले', 'मिळाले', 'दिला', 'दिले', 'दिली', 'परत', 'केला', 'केली', 'केले', 'तुला',
    'आंबे', 'रुपये', 'अधिक', 'वजा', 'गुणिले', 'भागिले', 'टक्के', 'वर्ग', 'घन', 'सूत्र', 'दिन', 'भाषा'
  ];

  const hindiMarkers = [
    'है', 'हैं', 'करो', 'लगाओ', 'बताओ', 'बताइए', 'नहीं', 'मेरा', 'मेरी', 'मुझे', 'मुझको',
    'बजे', 'मदद', 'कैसे', 'कितना', 'क्या', 'समय', 'था', 'थी', 'होगी', 'होगा', 'सकते'
  ];

  const isMarathi = marathiMarkers.some(marker => text.includes(marker));
  const isHindi = hindiMarkers.some(marker => text.includes(marker));

  if (isMarathi && !isHindi) return 'mr-IN';
  if (isHindi && !isMarathi) return 'hi-IN';
  return preferred === 'hi-IN' ? 'hi-IN' : 'mr-IN';
}

/**
 * Executes offline intent parsing and response generation with deep Marathi conversational & emotional capabilities
 */
export function parseOfflineCommand(
  text: string,
  preferredLanguage: SupportedLanguage = 'mr-IN',
  context?: {
    batteryLevel?: number | null;
    isCharging?: boolean | null;
    conversationalContext?: ConversationalContext;
    honorific?: string;
  }
): OfflineAction {
  const clean = text.toLowerCase().trim();
  const lang = detectLanguage(text, preferredLanguage);
  const honorific = context?.honorific || (lang === 'mr-IN' ? 'सर' : (lang === 'hi-IN' ? 'श्रीमान' : 'Sir'));

  // 1. ALARM COMMANDS
  if (
    clean.includes('alarm') ||
    clean.includes('अलार्म') ||
    clean.includes('जागे करा') ||
    clean.includes('वेळ लावा')
  ) {
    const time = extractTimeFromText(clean);
    if (!time) {
      return { type: 'SET_ALARM', spokenResponse: lang === 'mr-IN' ? 'अलार्म किती वाजता लावायचा? वेळ सांग.' : lang === 'hi-IN' ? 'अलार्म किस समय लगाना है? समय बताइए।' : 'What time should I set the alarm for?', payload: {}, newContext: { ...context?.conversationalContext, lastTopic: 'alarm' } };
    }
    if (lang === 'mr-IN') {
      return {
        type: 'SET_ALARM',
        spokenResponse: `अलार्मची ${time} वाजताची वेळ अॅपमध्ये नोंदवली. पण फोनचा प्रत्यक्ष system alarm अजून सेट झालेला नाही.`,
        payload: { time, label: 'MRUNEEL अलार्म' },
        actionTaken: `अॅपमध्ये अलार्म नोंद: ${time} (system alarm नाही)`,
        newContext: { ...context?.conversationalContext, lastTopic: 'alarm' }
      };
    } else if (lang === 'hi-IN') {
      return {
        type: 'SET_ALARM',
        spokenResponse: `अलार्म की ${time} बजे वाली समय-सूचना ऐप में दर्ज है; फोन का system alarm अभी सेट नहीं हुआ है।`,
        payload: { time, label: 'MRUNEEL अलार्म' },
        actionTaken: `ऐपमध्ये अलार्म नोंद: ${time} (system alarm नाही)`,
        newContext: { ...context?.conversationalContext, lastTopic: 'alarm' }
      };
    } else {
      return {
        type: 'SET_ALARM',
        spokenResponse: `The ${time} alarm time is saved in the app list; the Android system alarm has not been scheduled.`,
        payload: { time, label: 'MRUNEEL Alarm' },
        actionTaken: `App alarm entry saved: ${time} (not an OS alarm)`,
        newContext: { ...context?.conversationalContext, lastTopic: 'alarm' }
      };
    }
  }

  // 2. BATTERY & SYSTEM TELEMETRY
  if (
    clean.includes('battery') ||
    clean.includes('चार्जिंग') ||
    clean.includes('बॅटरी') ||
    clean.includes('बैटरी') ||
    clean.includes('power level')
  ) {
    const levelPercent = context?.batteryLevel !== null && context?.batteryLevel !== undefined
      ? Math.round(context.batteryLevel * 100)
      : null;
    const chargingText = context?.isCharging === true ? 'चार्जिंग सुरू आहे' : context?.isCharging === false ? 'चार्जिंग सुरू नाही' : 'चार्जिंग स्थिती उपलब्ध नाही';

    if (lang === 'mr-IN') {
      return {
        type: 'CHECK_BATTERY',
        spokenResponse: levelPercent !== null ? `${honorific}, सध्या तुमच्या फोनची बॅटरी ${levelPercent}% आहे आणि डिव्हाइस ${chargingText}.` : `${honorific}, सध्या बॅटरीची अचूक माहिती उपलब्ध नाही. डिव्हाइस status तपासल्याशिवाय मी अंदाज सांगणार नाही.`,
        payload: { batteryLevel: levelPercent },
        actionTaken: levelPercent !== null ? `बॅटरी स्थिती: ${levelPercent}%` : 'बॅटरी माहिती उपलब्ध नाही',
        newContext: { ...context?.conversationalContext, lastTopic: 'battery' }
      };
    } else if (lang === 'hi-IN') {
      return {
        type: 'CHECK_BATTERY',
        spokenResponse: levelPercent !== null ? `${honorific}, फोन की बैटरी ${levelPercent}% है।` : `${honorific}, बैटरी की वास्तविक जानकारी उपलब्ध नहीं है; अनुमान नहीं बताऊँगा।`,
        payload: { batteryLevel: levelPercent },
        actionTaken: levelPercent !== null ? `बैटरी स्टेटस: ${levelPercent}%` : 'Battery status unavailable',
        newContext: { ...context?.conversationalContext, lastTopic: 'battery' }
      };
    } else {
      return {
        type: 'CHECK_BATTERY',
        spokenResponse: levelPercent !== null ? `Current device battery is ${levelPercent}%. ${context?.isCharging === true ? 'Charging.' : context?.isCharging === false ? 'Not charging.' : 'Charging state unavailable.'}` : `Current battery data is unavailable; I will not guess the percentage.`,
        payload: { batteryLevel: levelPercent },
        actionTaken: levelPercent !== null ? `Battery status: ${levelPercent}%` : 'Battery data unavailable',
        newContext: { ...context?.conversationalContext, lastTopic: 'battery' }
      };
    }
  }

  // 3. USER-REQUESTED APP LAUNCH: fixed native allowlist only
  const appAliases: Array<[RegExp, string, string]> = [
    [/whatsapp|व्हॉट्स.?अॅप|व्हाट्स.?एप/i, 'whatsapp', 'WhatsApp'],
    [/youtube|यूट्यूब/i, 'youtube', 'YouTube'],
    [/chrome|क्रोम/i, 'chrome', 'Chrome'],
    [/google maps|maps|नकाशे|गूगल मॅप/i, 'maps', 'Maps'],
    [/calculator|कॅल्क्युलेटर|गणक/i, 'calculator', 'Calculator'],
    [/phone app|फोन अॅप|फोन app/i, 'phone', 'Phone'],
    [/camera app|कॅमेरा अॅप/i, 'camera', 'Camera'],
    [/android settings|settings app|सेटिंग्ज अॅप/i, 'settings', 'Settings'],
  ];
  const appMatch = appAliases.find(([pattern]) => pattern.test(clean));
  if (appMatch && /(open|launch|उघड|चालू कर|खोल)/i.test(clean)) {
    const appId = appMatch[1];
    const label = appMatch[2];
    return {
      type: 'OPEN_APP',
      payload: { appId },
      spokenResponse: lang === 'mr-IN' ? label + ' अॅप उघडण्याची विनंती करतो.' : 'Requesting ' + label + ' to open.',
      actionTaken: label + ' launch requested',
    };
  }

  // 3. SAFE DEVICE BRIDGE COMMANDS (screen launches + bounded volume)
  const openScreenTarget =
    /wifi|wi-fi|वाय.?फाय|वाई.?फाय/.test(clean) ? 'wifi' :
    /bluetooth|ब्लूटूथ/.test(clean) ? 'bluetooth' :
    /open settings|settings उघड|सेटिंग्ज उघड|सेटिंग खोल|android settings/.test(clean) ? 'settings' :
    /phone camera|native camera|फोन कॅमेरा|कॅमेरा अॅप/.test(clean) ? 'camera' :
    /dialer|डायलर|फोन लावण्याचा स्क्रीन/.test(clean) ? 'dialer' : null;
  if (openScreenTarget && /(open|उघड|चालू कर|खोल|दाखव)/.test(clean)) {
    const targetLabels: Record<string, string> = { wifi: 'Wi-Fi settings', bluetooth: 'Bluetooth settings', settings: 'Android settings', camera: 'फोन कॅमेरा', dialer: 'फोन डायलर' };
    return {
      type: 'OPEN_SCREEN',
      payload: { target: openScreenTarget },
      spokenResponse: lang === 'mr-IN' ? `${targetLabels[openScreenTarget]} उघडतो. फोनची सेटिंग्ज तुझ्या नियंत्रणात राहतील.` : `Opening ${targetLabels[openScreenTarget]}. Android will keep system settings under your control.`,
      actionTaken: `${targetLabels[openScreenTarget]} उघडण्याची विनंती`,
    };
  }
  const volumeDirection =
    /(volume up|increase volume|आवाज वाढव|व्हॉल्यूम वाढव|आवाज मोठा)/.test(clean) ? 1 :
    /(volume down|decrease volume|आवाज कमी|व्हॉल्यूम कमी|आवाज छोटा)/.test(clean) ? -1 : 0;
  if (volumeDirection) {
    return {
      type: 'ADJUST_VOLUME',
      payload: { direction: volumeDirection },
      spokenResponse: lang === 'mr-IN' ? (volumeDirection > 0 ? 'आवाज एक पायरी वाढवतो.' : 'आवाज एक पायरी कमी करतो.') : (volumeDirection > 0 ? 'Increasing media volume one step.' : 'Decreasing media volume one step.'),
      actionTaken: volumeDirection > 0 ? 'मीडिया आवाज +१' : 'मीडिया आवाज −१',
    };
  }

  // 3. FLASHLIGHT / TORCH
  if (
    clean.includes('torch') ||
    clean.includes('flashlight') ||
    clean.includes('टॉर्च') ||
    clean.includes('फ्लॅश') ||
    clean.includes('दिवा')
  ) {
    const isTurnOn = !clean.includes('off') && !clean.includes('बंद');
    if (lang === 'mr-IN') {
      return {
        type: 'TOGGLE_TORCH',
        spokenResponse: isTurnOn ? `होय ${honorific}, मी टॉर्च चालू करत आहे.` : `टॉर्च बंद केली आहे ${honorific}.`,
        payload: { state: isTurnOn },
        actionTaken: isTurnOn ? 'टॉर्च चालू' : 'टॉर्च बंद',
        newContext: { ...context?.conversationalContext, lastTopic: 'torch' }
      };
    } else if (lang === 'hi-IN') {
      return {
        type: 'TOGGLE_TORCH',
        spokenResponse: isTurnOn ? `जी ${honorific}, टॉर्च चालू कर दी गई है।` : `टॉर्च बंद कर दी गई है।`,
        payload: { state: isTurnOn },
        actionTaken: isTurnOn ? 'टॉर्च ऑन' : 'टॉर्च ऑफ',
        newContext: { ...context?.conversationalContext, lastTopic: 'torch' }
      };
    } else {
      return {
        type: 'TOGGLE_TORCH',
        spokenResponse: isTurnOn ? 'Illumination active, Sir.' : 'Flashlight deactivated, Sir.',
        payload: { state: isTurnOn },
        actionTaken: isTurnOn ? 'Torch ON' : 'Torch OFF',
        newContext: { ...context?.conversationalContext, lastTopic: 'torch' }
      };
    }
  }

  // 4. NOTES & MEMOS
  if (
    clean.includes('note') ||
    clean.includes('नोट') ||
    clean.includes('टीप') ||
    clean.includes('लिहा') ||
    clean.includes('लिखो')
  ) {
    let content = text
      .replace(/^(मृणील|मिस्टर मृणील|mruneel|नोट लिहा|टीप लिहा|नोट करो|take note|write note|add note)\s*/i, '')
      .trim();
    if (!content) content = 'नवीन टीप (New Note)';

    if (lang === 'mr-IN') {
      return {
        type: 'ADD_NOTE',
        spokenResponse: `टीप MRUNEEL अॅपच्या स्थानिक यादीत सेव्ह केली: "${content}"`,
        payload: { content, title: 'मृणील टीप' },
        actionTaken: `टीप जतन केली: ${content}`,
        newContext: { ...context?.conversationalContext, lastTopic: 'note' }
      };
    } else if (lang === 'hi-IN') {
      return {
        type: 'ADD_NOTE',
        spokenResponse: `नोट MRUNEEL ऐप की स्थानीय सूची में सेव की: "${content}"`,
        payload: { content, title: 'मृणील नोट' },
        actionTaken: `नोट सुरक्षित की`,
        newContext: { ...context?.conversationalContext, lastTopic: 'note' }
      };
    } else {
      return {
        type: 'ADD_NOTE',
        spokenResponse: `Saved this note in the local MRUNEEL app list: "${content}"`,
        payload: { content, title: 'MRUNEEL Note' },
        actionTaken: `Note saved: ${content}`,
        newContext: { ...context?.conversationalContext, lastTopic: 'note' }
      };
    }
  }

  // 5. REMINDERS
  if (
    clean.includes('remind') ||
    clean.includes('reminder') ||
    clean.includes('रिमाइंडर') ||
    clean.includes('आठवण') ||
    clean.includes('स्मरणपत्र')
  ) {
    let reminderText = text
      .replace(/^(मृणील|mruneel|रिमाइंडर लावा|स्मरणपत्र ठेवा|remind me to|set reminder)\s*/i, '')
      .trim();
    if (!reminderText) reminderText = 'महत्त्वाचे कार्य (Important Task)';

    if (lang === 'mr-IN') {
      return {
        type: 'SET_REMINDER',
        spokenResponse: `स्मरणपत्र अॅपमध्ये नोंदवले: "${reminderText}". प्रत्यक्ष notification schedule अजून जोडलेला नाही.`,
        payload: { title: reminderText },
        actionTaken: `अॅपमध्ये स्मरणपत्र नोंद (notification नाही): ${reminderText}`,
        newContext: { ...context?.conversationalContext, lastTopic: 'reminder' }
      };
    } else if (lang === 'hi-IN') {
      return {
        type: 'SET_REMINDER',
        spokenResponse: `रिमाइंडर ऐप में दर्ज किया: "${reminderText}". Notification schedule अभी उपलब्ध नहीं है.`,
        payload: { title: reminderText },
        actionTaken: `अॅपमध्ये स्मरणपत्र नोंद (notification नाही): ${reminderText}`,
        newContext: { ...context?.conversationalContext, lastTopic: 'reminder' }
      };
    } else {
      return {
        type: 'SET_REMINDER',
        spokenResponse: `Reminder saved in the app list: "${reminderText}". A system notification has not been scheduled yet.`,
        payload: { title: reminderText },
        actionTaken: `App reminder saved (no notification scheduled): ${reminderText}`,
        newContext: { ...context?.conversationalContext, lastTopic: 'reminder' }
      };
    }
  }

  // 6. CAMERA / OBJECT SCANNER
  if (
    clean.includes('camera') ||
    clean.includes('scanner') ||
    clean.includes('कॅमेरा') ||
    clean.includes('स्कॅन') ||
    clean.includes('फोटो') ||
    clean.includes('बघ')
  ) {
    if (lang === 'mr-IN') {
      return {
        type: 'OPEN_CAMERA',
        spokenResponse: `ऑप्टिकल दृष्टी संवेदी सेन्सर्स सक्रिय करत आहे, ${honorific}. कॅमेरा व्ह्यूफाइंडर उघडला आहे.`,
        actionTaken: 'कॅमेरा उघडला',
        newContext: { ...context?.conversationalContext, lastTopic: 'camera' }
      };
    } else {
      return {
        type: 'OPEN_CAMERA',
        spokenResponse: 'Optical sensors engaged, Sir. Camera viewfinder is active.',
        actionTaken: 'Camera HUD Opened',
        newContext: { ...context?.conversationalContext, lastTopic: 'camera' }
      };
    }
  }

  // 7. SECURITY / LOCK SYSTEM
  if (
    clean.includes('lock') ||
    clean.includes('लॉक') ||
    clean.includes('बंद करा') ||
    clean.includes('सुरक्षा')
  ) {
    if (lang === 'mr-IN') {
      return {
        type: 'LOCK_SYSTEM',
        spokenResponse: `MRUNEEL अॅप लॉक सुरू करत आहे; Android फोनचा system lock सक्रिय केलेला नाही.`,
        actionTaken: 'MRUNEEL अॅप लॉक'
      };
    } else {
      return {
        type: 'LOCK_SYSTEM',
        spokenResponse: 'MRUNEEL app lock engaged. Android system lock was not triggered.',
        actionTaken: 'MRUNEEL app locked'
      };
    }
  }

  // 8. OFFLINE ASSISTANT IDENTITY
  if (
    /who are you|what is your name|your name|तुझं नाव|तुझे नाव|तुम्हारा नाम|तू कोण|तुम कौन हो|नाव काय/i.test(clean)
  ) {
    const answer = lang === 'mr-IN'
      ? 'मी JARVIS आहे — या फोनसाठी तयार केलेला वैयक्तिक AI सहाय्यक. मी OpenAI नाही. इंटरनेट नसताना माझी स्थानिक गणित, संभाषण, माहिती आणि परवानगीवर आधारित फोन-कंट्रोल फीचर्स चालतात.'
      : lang === 'hi-IN'
      ? 'मैं JARVIS हूँ — इस फोन के लिए बनाया गया व्यक्तिगत AI सहायक। मैं OpenAI नहीं हूँ। इंटरनेट के बिना मेरे स्थानीय गणित, बातचीत, जानकारी और अनुमति-आधारित फोन नियंत्रण काम करते हैं।'
      : 'I am JARVIS, a personal AI assistant built for this phone. I am not OpenAI. Offline, my local math, conversation, knowledge and permission-based phone-control features can work.';
    return { type: 'GENERAL_RESPONSE', spokenResponse: answer, newContext: { ...context?.conversationalContext, lastTopic: 'greeting' } };
  }

  // 9. OFFLINE PHONE-CONTROL CAPABILITY EXPLANATION (describe only; never claim an action ran)
  if (
    /what (can|phone) (controls?|control)|phone controls?|what can you control|तुझ्याकडे.*कंट्रोल|फोनचे.*कंट्रोल|मोबाईल.*कंट्रोल|फोन.*काय.*करू शकतो|कौन से कंट्रोल|फोन को क्या नियंत्रित/i.test(clean)
  ) {
    const answer = lang === 'mr-IN'
      ? 'JARVIS म्हणून मी इंटरनेटशिवायही काही कामे करू शकतो: गणित व सामान्य माहिती देणे, नोट्स/स्थानिक संभाषण हाताळणे, बॅटरीची उपलब्ध स्थिती वाचणे, आणि परवानगी व native support असल्यास अॅप उघडणे, Wi‑Fi/Bluetooth सेटिंग्ज उघडणे, आवाजाची पातळी बदलणे किंवा टॉर्च नियंत्रित करणे. Accessibility, Microphone आणि इतर Android परवानग्या तुलाच Settings मधून द्याव्या लागतात. मी परवानगी नसलेली कृती केल्याचा दावा करणार नाही.'
      : lang === 'hi-IN'
      ? 'मैं बिना इंटरनेट कुछ काम कर सकता हूँ: गणित व सामान्य जानकारी, स्थानीय नोट्स/बातचीत, उपलब्ध बैटरी स्थिति पढ़ना और अनुमति व native support होने पर ऐप खोलना, Wi‑Fi/Bluetooth सेटिंग खोलना, वॉल्यूम बदलना या टॉर्च नियंत्रित करना। Android की अनुमतियाँ आपको स्वयं देनी होंगी।'
      : 'Offline I can do math and local knowledge, handle local notes/conversation, read available battery status, and—when native support and Android permissions are present—open apps or Wi‑Fi/Bluetooth settings, adjust volume, and control the torch. You must grant Android permissions yourself. I will not claim an action succeeded unless the phone confirms it.';
    return { type: 'GENERAL_RESPONSE', spokenResponse: answer, newContext: { ...context?.conversationalContext, lastTopic: 'general' } };
  }

  // 10. GREETINGS
  if (/^(hello|hi|hey|नमस्कार|हाय|हॅलो)\b/i.test(clean)) {
    const answer = lang === 'mr-IN' ? 'हाय! मी JARVIS. बोल, काय मदत करू?' : lang === 'hi-IN' ? 'नमस्ते! मैं JARVIS हूँ। बताइए, क्या मदद करूँ?' : 'Hi, I am JARVIS. How can I help?';
    return { type: 'GENERAL_RESPONSE', spokenResponse: answer, newContext: { ...context?.conversationalContext, lastTopic: 'greeting' } };
  }

  // 9. LOCAL MATHEMATICAL REASONING & WORD PROBLEMS (100% Offline)
  const mathResult = solveMathOrLogic(text, context?.conversationalContext, honorific);
  if (mathResult) {
    return {
      type: 'MATHEMATICS',
      spokenResponse: mathResult.spokenResponse,
      actionTaken: mathResult.actionTaken,
      payload: {
        result: mathResult.result,
        numericValue: mathResult.numericValue,
        type: mathResult.type
      },
      newContext: {
        ...context?.conversationalContext,
        lastTopic: 'math',
        lastCalculationResult: mathResult.numericValue,
        lastQuery: text
      }
    };
  }

  // 10. LOCAL GENERAL KNOWLEDGE & FACT ENGINE (100% Offline)
  const gkResult = getLocalGeneralKnowledge(text, lang, honorific);
  if (gkResult) {
    return {
      type: 'GENERAL_KNOWLEDGE',
      spokenResponse: gkResult.answer,
      actionTaken: `माहिती: ${gkResult.topic}`,
      newContext: {
        ...context?.conversationalContext,
        lastTopic: 'knowledge',
        lastQuery: text
      }
    };
  }

  // 11. DEEP MARATHI CONVERSATIONAL & EMOTIONAL INTELLIGENCE
  const conversationResult = getMarathiConversationalResponse(text, context?.conversationalContext, honorific);
  if (conversationResult.matched) {
    return {
      type: conversationResult.detectedEmotion
        ? 'EMOTIONAL_SUPPORT'
        : conversationResult.requiresInternet
        ? 'INTERNET_LIMITATION'
        : 'CONVERSATIONAL',
      spokenResponse: conversationResult.response,
      detectedEmotion: conversationResult.detectedEmotion,
      newContext: {
        ...context?.conversationalContext,
        lastTopic: conversationResult.topic || 'general',
        lastEmotion: conversationResult.detectedEmotion,
        lastQuery: text
      }
    };
  }

  // 10. NON-REPETITIVE CONTEXT-AWARE INTELLIGENT FALLBACK
  // Never repeat the same command menu! Address the user's specific statement thoughtfully.
  const emotion = detectEmotion(text);
  if (lang === 'mr-IN') {
    return {
      type: 'UNKNOWN',
      spokenResponse: `${honorific}, मी आपले म्हणणे ("${text}") ऐकले. क्लाउड नेटवर्क उपलब्ध नाही आणि या विनंतीसाठी समर्थित स्थानिक कृती सापडली नाही. मी अंदाज किंवा खोटी action success सांगणार नाही.`,
      newContext: { ...context?.conversationalContext, lastTopic: 'general', lastQuery: text }
    };
  } else if (lang === 'hi-IN') {
    return {
      type: 'UNKNOWN',
      spokenResponse: `${honorific}, आपका संदेश सुना। नेटवर्क उपलब्ध नहीं है और इस अनुरोध के लिए समर्थित स्थानीय कार्रवाई नहीं मिली; मैं कोई सफलता का दावा नहीं करूँगा।`,
      newContext: { ...context?.conversationalContext, lastTopic: 'general', lastQuery: text }
    };
  } else {
    return {
      type: 'UNKNOWN',
      spokenResponse: `I heard: "${text}". Cloud access is unavailable and no supported local action matched this request, so I will not claim it completed.`,
      newContext: { ...context?.conversationalContext, lastTopic: 'general', lastQuery: text }
    };
  }
}
