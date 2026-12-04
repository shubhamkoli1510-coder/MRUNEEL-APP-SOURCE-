import { SupportedLanguage } from '../types/assistant';
import {
  ConversationalContext,
  getMarathiConversationalResponse,
  detectEmotion,
  EmotionType,
} from './marathiConversationalEngine';
import { solveMathOrLogic } from './localMathAndReasoning';
import { getLocalGeneralKnowledge } from './localGeneralKnowledge';
import { findAppKnowledge, formatAppKnowledge } from '../core/appKnowledge';

export interface OfflineAction {
  type:
    | 'SET_ALARM'
    | 'CHECK_BATTERY'
    | 'TOGGLE_TORCH'
    | 'ADD_NOTE'
    | 'SET_REMINDER'
    | 'OPEN_CAMERA'
    | 'OPEN_APP'
    | 'OPEN_INSTALLED_APP'
    | 'OPEN_SCREEN'
    | 'ADJUST_VOLUME'
    | 'DIAL_NUMBER'
    | 'COMPOSE_SMS'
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

  // APP KNOWLEDGE: explain common workflows locally without claiming arbitrary app control.
  const appKnowledge = findAppKnowledge(clean);
  if (appKnowledge) {
    return {
      type: 'GENERAL_RESPONSE',
      spokenResponse: formatAppKnowledge(appKnowledge, lang),
      actionTaken: 'Answered from the local app knowledge base; no third-party app was controlled',
      newContext: { ...context?.conversationalContext, lastTopic: 'knowledge', lastQuery: text }
    };
  }

  // 0. LOCAL SELF-KNOWLEDGE: identity, skills, and honest device-control inventory.
  // This must run before cloud fallback so MRUNEEL can explain itself offline.
  const asksSkills = /(?:काय\s*काय\s*(?:स्किल|कौशल्य|क्षमता|फीचर्स?)|(?:तुझ्याकडे|तुमच्याकडे|माझ्याकडे)\s*(?:काय\s*काय\s*)?(?:स्किल|कौशल्य|क्षमता|फीचर्स?)|skills?|capabilities|what can you do|तू\s*काय\s*काय\s*करू\s*शकतोस?)/i.test(clean);
  const asksDeviceControl = /(?:डिव्हाइस|फोन|मोबाईल|device|phone).*(?:कंट्रोल|control|नियंत्रण)|(?:कंट्रोल|control|नियंत्रण).*(?:डिव्हाइस|फोन|मोबाईल|device|phone)|काय\s*काय\s*कंट्रोल/i.test(clean);
  const asksFullProfile = /(?:तुझ्याबद्दल|तुमच्याबद्दल|तुझी\s*(?:पूर्ण|संपूर्ण)\s*माहिती|तुझ्याबद्दलची\s*(?:पूर्ण|संपूर्ण)\s*माहिती|about\s*you|your\s*(?:full\s*)?(?:details|profile|features)|पूर्ण\s*माहिती\s*दे)/i.test(clean);
  const asksSettings = /(?:तुझ्यात|तुझ्याकडे|तुमच्याकडे|तुझी|तुमची).*(?:सेटिंग|settings?)|(?:सेटिंग|settings?).*(?:काय|कोणते|कोणती|तुझी|तुझ्यात)/i.test(clean);
  const asksAboutSelf = asksSkills || asksDeviceControl || asksFullProfile || asksSettings;
  const asksCreator = /(?:तुला|तुम्हाला|तुला कोणी|who)\s*(?:कोणी\s*)?(?:बनवलं|बनवले|तयार केलं|created|made)|(?:कोणी|who).*(?:बनवलं|बनवले|तयार केलं|created|made)/i.test(clean);
  const asksIdentity = /(?:तुझं|तुझे|तुमचं|तुमचे|तुझं नाव|your)\s*(?:नाव|name)|(?:नाव काय|who are you|तू कोण)/i.test(clean);

  if (asksAboutSelf) {
    const reply = lang === 'mr-IN'
      ? `मी MRUNEEL आहे—तुझा JARVIS-शैलीतील फोन सहाय्यक. माझी ऑनलाइन उत्तरे Render वरील Gemini API कडून येतात; काही ऑफलाइन कामे फोनवरील स्थानिक कोड करतो. माझी कामे: मराठी-हिंदी-इंग्रजी संभाषण, मूलभूत गणित, निवडक स्थानिक सामान्यज्ञान, आवाजातून प्रश्न, नोट्स व स्मरणपत्रांची नोंद, अलार्मची विनंती, उपलब्ध बॅटरी/नेटवर्क माहिती, कॅमेरा स्क्रीन आणि टॉर्च नियंत्रणाचा प्रयत्न. सेटिंग्जमध्ये वापरकर्ता नाव व संबोधन, भाषा, आवाजाचा वेग व pitch, wake word, sound effects, offline-first mode, स्थानिक स्मृती, स्वतंत्र cloud-memory sync संमती, PIN आणि उपलब्ध biometric पर्याय आहेत. Cloud Memory साठी Supabase जोडले आहे; प्रत्यक्ष वापरासाठी sign-in, redirect व build configuration पूर्ण असणे आवश्यक आहे. मर्यादा: निवडक किंवा launcher यादीत दिसणारे अॅप उघडण्याची विनंती करता येते; त्या अॅपमध्ये प्रत्येक काम आपोआप करता येत नाही. कॉलसाठी Dialer आणि SMS साठी draft उघडतो, पण Call/Send तूच दाबतोस. पूर्ण Android OS नियंत्रण, स्क्रीन बंद असताना खात्रीशीर 24/7 wake-word, संपूर्ण generative offline AI आणि स्वतःहून थेट production code बदलणे अजून पूर्ण/पडताळलेले नाही. अलार्म/रिमाइंडरची नोंद झाली म्हणजे Android ने वेळेवर सूचना दिली याची हमी नाही. सेटिंग्ज बदलायच्या असतील तर Settings उघड.`
      : lang === 'hi-IN'
        ? `मैं MRUNEEL हूँ। मैं मराठी, हिंदी और अंग्रेज़ी में बातचीत, बुनियादी गणित, चुना हुआ ऑफलाइन सामान्य ज्ञान, नोट्स और रिमाइंडर दर्ज करना, अलार्म अनुरोध, उपलब्ध बैटरी/नेटवर्क जानकारी, कैमरा स्क्रीन और टॉर्च नियंत्रण का प्रयास कर सकता हूँ। सेटिंग्स में भाषा, आवाज़ की गति/pitch, wake word, sound effects, offline mode, memory, cloud sync consent और PIN शामिल हैं। पूर्ण फोन नियंत्रण, हर ऐप में काम, कॉल/मैसेज भेजना, भरोसेमंद 24/7 wake word और पूर्ण offline generative AI अभी पूरे या सत्यापित नहीं हैं।`
        : 'I am MRUNEEL. I support Marathi/Hindi/English conversation, basic math, selected offline facts, notes and reminder entries, alarm requests, available battery/network readings, camera view, and attempted torch control. Settings include language, voice speed/pitch, wake word, sound effects, offline-first mode, local memory, separate cloud-sync consent, PIN, and available biometric options. MRUNEEL can request launch of allowlisted apps or apps visible in Android launcher list, but cannot yet perform every task inside every app. It opens the dialer or an SMS draft for review; the user must press Call or Send. Full Android control, reliable 24/7 screen-off wake word, fully generative offline AI, and direct autonomous production-code changes are not yet complete or verified.';
    return {
      type: 'GENERAL_RESPONSE',
      spokenResponse: reply,
      newContext: { ...context?.conversationalContext, lastTopic: 'general', lastQuery: text }
    };
  }

  if (asksIdentity || asksCreator) {
    const reply = lang === 'mr-IN'
      ? 'माझं नाव मृणील—MRUNEEL. हा तुझ्या JARVIS-शैलीतील सहाय्यक प्रोजेक्टचा भाग आहे. सध्या माझी ऑनलाइन बुद्धिमत्ता Gemini सर्व्हरवर आणि ऑफलाइन उत्तरं स्थानिक नियम व गणिताच्या कोडवर चालतात. मला स्वतःहून कोड लिहून फोनमध्ये कायमचे बदल करता येत नाहीत.'
      : lang === 'hi-IN'
        ? 'मेरा नाम मृणील (MRUNEEL) है। मैं आपके JARVIS-शैली के सहायक प्रोजेक्ट का हिस्सा हूँ। अभी ऑनलाइन जवाब Gemini सर्वर से और ऑफलाइन जवाब स्थानीय नियमों व गणित कोड से आते हैं।'
        : 'I am MRUNEEL, part of your JARVIS-style assistant project. Online answers use the Gemini backend; offline answers currently come from local rules and math code. I cannot independently rewrite or permanently modify my own app.';
    return {
      type: 'GENERAL_RESPONSE',
      spokenResponse: reply,
      newContext: { ...context?.conversationalContext, lastTopic: 'greeting', lastQuery: text }
    };
  }

  // 0.4 CALL / SMS: open Android confirmation UI only; never place/send directly.
  const normalizedDigits = text.trim().replace(/[०-९]/g, d => '०१२३४५६७८९'.indexOf(d).toString());
  const smsMatch = normalizedDigits.match(/(?:send\s+(?:an?\s+)?sms|text|sms|मेसेज\s+पाठव|संदेश\s+भेजो)\s+(?:to\s+)?([+\d][\d\s().-]{6,18})\s+(?:message\s+)?(.{2,})$/i);
  if (smsMatch) {
    const phoneNumber = smsMatch[1].replace(/[^\d+]/g, '');
    const message = smsMatch[2].trim();
    if (/^\+?\d{7,15}$/.test(phoneNumber) && message.length <= 500) {
      return {
        type: 'COMPOSE_SMS',
        spokenResponse: lang === 'mr-IN' ? 'SMS तयार केला आहे. पाठवण्यापूर्वी Messages मध्ये तपासून तूच Send दाब.' : 'SMS draft opened. Review it and press Send yourself.',
        payload: { phoneNumber, message },
        actionTaken: 'Opened SMS composer for user review; not sent',
        newContext: { ...context?.conversationalContext, lastTopic: 'general' }
      };
    }
  }
  const dialMatch = normalizedDigits.match(/(?:call|dial|phone|कॉल\s+कर|फोन\s+लाव|नंबर\s+लाव)\s+([+\d][\d\s().-]{6,18})$/i);
  if (dialMatch) {
    const phoneNumber = dialMatch[1].replace(/[^\d+]/g, '');
    if (/^\+?\d{7,15}$/.test(phoneNumber)) {
      return {
        type: 'DIAL_NUMBER',
        spokenResponse: lang === 'mr-IN' ? 'Dialer उघडतो. नंबर तपासून कॉल करण्यासाठी तूच Call दाब.' : 'Opening the dialer. Review the number and press Call yourself.',
        payload: { phoneNumber },
        actionTaken: 'Opened dialer for user confirmation; no call placed',
        newContext: { ...context?.conversationalContext, lastTopic: 'general' }
      };
    }
  }

  // 0.5 SAFE APP / SYSTEM SCREEN LAUNCH: launch only named, allowlisted destinations.
  const appAliases: Array<[string, string]> = [
    ['whatsapp', 'whatsapp'], ['व्हॉट्सअॅप', 'whatsapp'], ['व्हॉट्सॲप', 'whatsapp'],
    ['youtube', 'youtube'], ['यूट्यूब', 'youtube'],
    ['chrome', 'chrome'], ['क्रोम', 'chrome'],
    ['gmail', 'gmail'], ['जीमेल', 'gmail'],
    ['google maps', 'maps'], ['maps', 'maps'], ['नकाशे', 'maps']
  ];
  const genericAppMatch = clean.match(/^(?:open|launch)\s+app\s+(.{2,50})$/i)
    || clean.match(/^अॅप\s+उघड\s+(.{2,50})$/i)
    || clean.match(/^app\s+(.{2,50})\s+उघड$/i);
  if (genericAppMatch) {
    const appName = genericAppMatch[1].trim();
    return {
      type: 'OPEN_INSTALLED_APP',
      spokenResponse: lang === 'mr-IN' ? appName + ' अॅप शोधून उघडण्याचा प्रयत्न करतो.' : 'Looking for ' + appName + ' and opening it.',
      payload: { appName },
      actionTaken: 'Requested launch of installed app by visible launcher name',
      newContext: { ...context?.conversationalContext, lastTopic: 'general' }
    };
  }
  const requestedApp = appAliases.find(([alias]) => clean.includes(alias));
  if (requestedApp && /(?:open|launch|उघड|चालू कर|दाखव)/i.test(clean)) {
    return {
      type: 'OPEN_APP',
      spokenResponse: lang === 'mr-IN' ? requestedApp[1] + ' उघडण्याचा प्रयत्न करतो.' : 'Opening ' + requestedApp[1] + '.',
      payload: { appId: requestedApp[1] },
      actionTaken: 'App launch requested: ' + requestedApp[1],
      newContext: { ...context?.conversationalContext, lastTopic: 'general' }
    };
  }
  const screenAliases: Array<[RegExp, string]> = [
    [/(?:open|show)\s+(?:android\s+)?settings|सेटिंग्ज?\s+उघड/, 'settings'],
    [/(?:open|show)\s+(?:wi-?fi)(?:\s+settings)?|वाई.?फाय\s+उघड/, 'wifi'],
    [/(?:open|show)\s+bluetooth|ब्लूटूथ\s+उघड/, 'bluetooth'],
    [/(?:open|show)\s+(?:phone\s+)?camera|कॅमेरा\s+उघड/, 'camera'],
    [/(?:open|show)\s+(?:phone\s+)?dialer|डायलर\s+उघड/, 'dialer'],
    [/(?:open|show)\s+messages|मेसेजेस?\s+उघड/, 'messages']
  ];
  const requestedScreen = screenAliases.find(([pattern]) => pattern.test(clean));
  if (requestedScreen) {
    return {
      type: 'OPEN_SCREEN',
      spokenResponse: lang === 'mr-IN' ? 'Android ' + requestedScreen[1] + ' स्क्रीन उघडतो.' : 'Opening Android ' + requestedScreen[1] + '.',
      payload: { target: requestedScreen[1] },
      actionTaken: 'System screen requested: ' + requestedScreen[1],
      newContext: { ...context?.conversationalContext, lastTopic: 'general' }
    };
  }

  // 1. ALARM COMMANDS
  if (
    clean.includes('alarm') ||
    clean.includes('अलार्म') ||
    clean.includes('जागे करा') ||
    clean.includes('वेळ लावा')
  ) {
    const time = extractTimeFromText(clean);
    if (!time) {
      return {
        type: 'GENERAL_RESPONSE',
        spokenResponse: lang === 'mr-IN'
          ? 'गजर लावण्यासाठी किती वाजता ते सांग. उदाहरणार्थ, सकाळी ७:३०.'
          : lang === 'hi-IN'
            ? 'अलार्म लगाने के लिए समय बताइए, जैसे सुबह 7:30।'
            : 'What time should I set the alarm for? For example, 7:30 AM.',
        newContext: { ...context?.conversationalContext, lastTopic: 'alarm' }
      };
    }
    if (lang === 'mr-IN') {
      return {
        type: 'SET_ALARM',
        spokenResponse: `नक्कीच ${honorific}, मी ${time} वाजताचा अलार्म सक्रिय केला आहे. वेळेवर मी आपल्याला सावध करेन.`,
        payload: { time, label: 'MRUNEEL अलार्म' },
        actionTaken: `अलार्म सेट: ${time}`,
        newContext: { ...context?.conversationalContext, lastTopic: 'alarm' }
      };
    } else if (lang === 'hi-IN') {
      return {
        type: 'SET_ALARM',
        spokenResponse: `जी ${honorific}, मैंने ${time} बजे का अलार्म सक्रिय कर दिया है।`,
        payload: { time, label: 'MRUNEEL अलार्म' },
        actionTaken: `अलार्म सेट: ${time}`,
        newContext: { ...context?.conversationalContext, lastTopic: 'alarm' }
      };
    } else {
      return {
        type: 'SET_ALARM',
        spokenResponse: `Confirmed, Sir. I have configured your alarm for ${time}.`,
        payload: { time, label: 'MRUNEEL Alarm' },
        actionTaken: `Alarm set: ${time}`,
        newContext: { ...context?.conversationalContext, lastTopic: 'alarm' }
      };
    }
  }

  // 1.5 MEDIA VOLUME: bounded one-step adjustment only.
  if (/^(?:volume up|increase volume|आवाज वाढव|आवाज मोठा कर)$/.test(clean)) {
    return {
      type: 'ADJUST_VOLUME',
      spokenResponse: lang === 'mr-IN' ? 'मीडिया आवाज एक पायरी वाढवतो.' : 'Increasing media volume by one step.',
      payload: { direction: 1 },
      actionTaken: 'Media volume +1 step',
      newContext: { ...context?.conversationalContext, lastTopic: 'general' }
    };
  }
  if (/^(?:volume down|decrease volume|आवाज कमी कर|आवाज लहान कर)$/.test(clean)) {
    return {
      type: 'ADJUST_VOLUME',
      spokenResponse: lang === 'mr-IN' ? 'मीडिया आवाज एक पायरी कमी करतो.' : 'Decreasing media volume by one step.',
      payload: { direction: -1 },
      actionTaken: 'Media volume -1 step',
      newContext: { ...context?.conversationalContext, lastTopic: 'general' }
    };
  }

  // 2. BATTERY & SYSTEM TELEMETRY
  if (
    clean.includes('battery') ||
    clean.includes('चार्जिंग') ||
    clean.includes('बॅटरी') ||
    clean.includes('बैटरी') ||
    clean.includes('power level')
  ) {
    if (context?.batteryLevel === null || context?.batteryLevel === undefined) {
      return {
        type: 'GENERAL_RESPONSE',
        spokenResponse: lang === 'mr-IN'
          ? 'फोनची बॅटरी माहिती सध्या मिळत नाही; त्यामुळे टक्केवारी सांगू शकत नाही.'
          : lang === 'hi-IN'
            ? 'फोन की बैटरी जानकारी अभी उपलब्ध नहीं है, इसलिए प्रतिशत नहीं बता सकता।'
            : 'Battery telemetry is unavailable, so I cannot report the current percentage.',
        newContext: { ...context?.conversationalContext, lastTopic: 'battery' }
      };
    }
    const levelPercent = Math.round(context.batteryLevel * 100);
    const isCharging = context?.isCharging === true
      ? 'चार्जिंग सुरू आहे'
      : context?.isCharging === false
        ? 'चार्जिंग सुरू नाही'
        : 'चार्जिंगची स्थिती उपलब्ध नाही';

    if (lang === 'mr-IN') {
      return {
        type: 'CHECK_BATTERY',
        spokenResponse: `${honorific}, सध्या तुमच्या फोनची बॅटरी ${levelPercent}% आहे आणि डिव्हाइस ${isCharging}. सर्व अंतर्गत सिस्टीम सामान्य आहेत.`,
        payload: { batteryLevel: levelPercent },
        actionTaken: `बॅटरी स्थिती तपासली: ${levelPercent}%`,
        newContext: { ...context?.conversationalContext, lastTopic: 'battery' }
      };
    } else if (lang === 'hi-IN') {
      return {
        type: 'CHECK_BATTERY',
        spokenResponse: `${honorific}, फोन की बैटरी ${levelPercent}% है। सभी सिस्टम सामान्य रूप से चल रहे हैं।`,
        payload: { batteryLevel: levelPercent },
        actionTaken: `बैटरी स्टेटस: ${levelPercent}%`,
        newContext: { ...context?.conversationalContext, lastTopic: 'battery' }
      };
    } else {
      return {
        type: 'CHECK_BATTERY',
        spokenResponse: `Sir, current device battery level is at ${levelPercent}%. Power management systems are operating within optimal parameters.`,
        payload: { batteryLevel: levelPercent },
        actionTaken: `Battery checked: ${levelPercent}%`,
        newContext: { ...context?.conversationalContext, lastTopic: 'battery' }
      };
    }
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
        spokenResponse: `मी तुमची टीप स्थानिक मेमरीमध्ये सुरक्षित केली आहे: "${content}"`,
        payload: { content, title: 'मृणील टीप' },
        actionTaken: `टीप जतन केली: ${content}`,
        newContext: { ...context?.conversationalContext, lastTopic: 'note' }
      };
    } else if (lang === 'hi-IN') {
      return {
        type: 'ADD_NOTE',
        spokenResponse: `मैंने आपकी नोट सुरक्षित कर ली है: "${content}"`,
        payload: { content, title: 'मृणील नोट' },
        actionTaken: `नोट सुरक्षित की`,
        newContext: { ...context?.conversationalContext, lastTopic: 'note' }
      };
    } else {
      return {
        type: 'ADD_NOTE',
        spokenResponse: `I have recorded your note in local secure memory: "${content}"`,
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
        spokenResponse: `मी स्मरणपत्र नोंदवले आहे: "${reminderText}". योग्य वेळी मी आपल्याला सूचित करेन.`,
        payload: { title: reminderText },
        actionTaken: `रिमाइंडर सेट: ${reminderText}`,
        newContext: { ...context?.conversationalContext, lastTopic: 'reminder' }
      };
    } else if (lang === 'hi-IN') {
      return {
        type: 'SET_REMINDER',
        spokenResponse: `रिमाइंडर जोड़ दिया गया है: "${reminderText}".`,
        payload: { title: reminderText },
        actionTaken: `रिमाइंडर सेट: ${reminderText}`,
        newContext: { ...context?.conversationalContext, lastTopic: 'reminder' }
      };
    } else {
      return {
        type: 'SET_REMINDER',
        spokenResponse: `Reminder registered: "${reminderText}". I will notify you at the appropriate time, Sir.`,
        payload: { title: reminderText },
        actionTaken: `Reminder set: ${reminderText}`,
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
        spokenResponse: `सिस्टीम बायोमेट्रिक सुरक्षा लॉक सक्रिय करण्यात आली आहे, ${honorific}.`,
        actionTaken: 'सिस्टीम लॉक'
      };
    } else {
      return {
        type: 'LOCK_SYSTEM',
        spokenResponse: 'Biometric and PIN security protocols engaged. System locked, Sir.',
        actionTaken: 'System Locked'
      };
    }
  }

  // 8. IDENTITY & GREETINGS
  if (
    clean.includes('who are you') ||
    clean.includes('नाव काय') ||
    clean.includes('तू कोण') ||
    clean.includes('तुम कौन हो') ||
    clean.includes('hello') ||
    clean.includes('नमस्कार') ||
    clean.includes('हाय') ||
    clean.includes('hi')
  ) {
    if (lang === 'mr-IN') {
      return {
        type: 'GENERAL_RESPONSE',
        spokenResponse: `नमस्कार! मी मृणील (MRUNEEL), तुमचा प्रगत वैयक्तिक एआय सहाय्यक. जार्व्हिसच्या संकल्पनेवर आधारित, मी मराठी, हिंदी आणि इंग्रजीत बोलू शकतो आणि ऑफलाइनही तुमची कामे सांभाळू शकतो.`,
        newContext: { ...context?.conversationalContext, lastTopic: 'greeting' }
      };
    } else if (lang === 'hi-IN') {
      return {
        type: 'GENERAL_RESPONSE',
        spokenResponse: `नमस्ते! मैं मृणील (MRUNEEL) हूँ, आपका आधुनिक पर्सनल एआई असिस्टेंट।`,
        newContext: { ...context?.conversationalContext, lastTopic: 'greeting' }
      };
    } else {
      return {
        type: 'GENERAL_RESPONSE',
        spokenResponse: 'Greetings, Sir. I am MRUNEEL, your personal AI assistant inspired by JARVIS, built with dual-core online intelligence and offline autonomy.',
        newContext: { ...context?.conversationalContext, lastTopic: 'greeting' }
      };
    }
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
      spokenResponse: `${honorific}, मी आपले म्हणणे ("${text}") ऐकले. सध्या डिव्हाइस ऑफलाइन असल्याने या विषयावर सखोल माहिती देण्यासाठी क्लाउड नेटवर्क उपलब्ध नाही. मी खोटे उत्तर देणार नाही; तरीही आपले गजर, बॅटरी, स्मरणपत्रे किंवा नोट्स यासारखे सर्व स्थानिक प्रोटोकॉल पूर्णपणे सक्रिय आहेत.`,
      newContext: { ...context?.conversationalContext, lastTopic: 'general', lastQuery: text }
    };
  } else if (lang === 'hi-IN') {
    return {
      type: 'UNKNOWN',
      spokenResponse: `${honorific}, मैंने आपका संदेश ("${text}") सुना। वर्तमान में ऑफलाइन होने के कारण इस विषय पर विस्तृत उत्तर सीमित है, लेकिन आपके सभी डिवाइस कमांड्स सक्रिय हैं।`,
      newContext: { ...context?.conversationalContext, lastTopic: 'general', lastQuery: text }
    };
  } else {
    return {
      type: 'UNKNOWN',
      spokenResponse: `Understood, Sir. While operating in autonomous offline mode, cloud database access for "${text}" is restricted. Device hardware controls, alarms, and personal notes remain fully operational.`,
      newContext: { ...context?.conversationalContext, lastTopic: 'general', lastQuery: text }
    };
  }
}
