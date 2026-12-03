/**
 * MRUNEEL App Knowledge Base.
 * This is guidance, not a claim of direct control over third-party apps.
 * Actions that change accounts, send data, spend money, delete content or contact people
 * always require the user's review and confirmation in the target app.
 */

export interface AppKnowledgeEntry {
  id: string;
  names: string[];
  purpose: string;
  workflows: string[];
  safety: string;
}

const APP_KNOWLEDGE: AppKnowledgeEntry[] = [
  { id: 'whatsapp', names: ['whatsapp', 'व्हॉट्सअॅप', 'व्हॉट्सॲप'], purpose: 'मेसेज, व्हॉइस/व्हिडिओ कॉल, फोटो-फाइल शेअरिंग आणि ग्रुप संभाषण', workflows: ['चॅट उघडून संपर्क किंवा ग्रुप शोधणे', 'मेसेज लिहिणे, पाठवण्यापूर्वी तपासणे', 'व्हॉइस नोट, फोटो किंवा डॉक्युमेंट जोडणे', 'व्हॉइस/व्हिडिओ कॉल सुरू करण्यापूर्वी संपर्क तपासणे', 'ग्रुप माहिती, mute आणि privacy पर्याय समजून घेणे'], safety: 'मेसेज पाठवणे, कॉल, ग्रुपमध्ये पोस्ट आणि फाइल शेअर करण्यापूर्वी वापरकर्त्याची पुष्टी आवश्यक.' },
  { id: 'youtube', names: ['youtube', 'यूट्यूब'], purpose: 'व्हिडिओ, संगीत, शिकवण्या, Shorts आणि चॅनेल', workflows: ['Search मध्ये विषय किंवा चॅनेल शोधणे', 'फिल्टर वापरून व्हिडिओ निवडणे', 'व्हिडिओ captions आणि playback speed वापरणे', 'प्लेलिस्ट आणि Watch later समजून घेणे'], safety: 'लॉगिन, कमेंट, अपलोड, सदस्यता किंवा खरेदी यासाठी वापरकर्त्याची पुष्टी आवश्यक.' },
  { id: 'chrome', names: ['chrome', 'क्रोम', 'browser', 'ब्राउझर'], purpose: 'वेबसाइट, शोध, डाउनलोड आणि वेब फॉर्म', workflows: ['Address bar मध्ये URL किंवा प्रश्न टाकणे', 'Tabs, bookmarks आणि history वापरणे', 'वेबसाइट permissions तपासणे', 'डाउनलोड केलेली फाइल शोधणे'], safety: 'पासवर्ड, OTP, पेमेंट आणि वैयक्तिक फॉर्म MRUNEEL ने स्वतः भरू किंवा submit करू नयेत.' },
  { id: 'gmail', names: ['gmail', 'जीमेल', 'ईमेल', 'email'], purpose: 'ईमेल पाठवणे, प्राप्त करणे, शोधणे आणि attachments', workflows: ['Inbox आणि folders तपासणे', 'प्रेषक किंवा विषयाने मेल शोधणे', 'नवीन मेलचा मसुदा तयार करणे', 'attachment जोडण्यापूर्वी फाइल तपासणे'], safety: 'ईमेल पाठवणे, forward करणे, delete करणे किंवा attachment शेअर करणे यापूर्वी स्पष्ट पुष्टी आवश्यक.' },
  { id: 'maps', names: ['google maps', 'maps', 'नकाशे', 'गूगल मॅप्स'], purpose: 'ठिकाणे, मार्ग, वाहतूक आणि जवळची ठिकाणे', workflows: ['ठिकाण किंवा पत्ता शोधणे', 'कार, चालणे किंवा सार्वजनिक वाहतुकीचा मार्ग पाहणे', 'पर्यायी मार्ग व अंदाजित वेळ तुलना करणे', 'ठिकाणाचे reviews आणि वेळा तपासणे'], safety: 'लोकेशन शेअरिंग किंवा बाह्य बुकिंग करण्यापूर्वी पुष्टी आवश्यक.' },
  { id: 'phone', names: ['phone', 'dialer', 'फोन', 'डायलर'], purpose: 'कॉल, संपर्क आणि call history', workflows: ['नंबर किंवा संपर्क शोधणे', 'Dialer उघडून नंबर तपासणे', 'Call history पाहणे', 'कॉलपूर्वी योग्य SIM निवडणे'], safety: 'MRUNEEL फक्त Dialer उघडतो; कॉल वापरकर्त्यानेच सुरू करायचा.' },
  { id: 'messages', names: ['messages', 'sms', 'मेसेजेस', 'संदेश'], purpose: 'SMS आणि संभाषणे', workflows: ['संपर्क किंवा संभाषण शोधणे', 'SMS मसुदा तयार करणे', 'प्राप्त संदेश वाचणे', 'spam/report पर्याय समजून घेणे'], safety: 'SMS पाठवणे, OTP शेअर करणे किंवा संदेश delete करणे वापरकर्त्याच्या पुष्टीशिवाय नाही.' },
  { id: 'camera', names: ['camera', 'कॅमेरा'], purpose: 'फोटो, व्हिडिओ आणि कॅमेरा सेटिंग्ज', workflows: ['फोटो किंवा व्हिडिओ मोड निवडणे', 'फोकस, zoom आणि flash वापरणे', 'समोरचा/मागचा कॅमेरा बदलणे', 'Gallery मध्ये फोटो तपासणे'], safety: 'कॅमेरा वापरताना Android permission आणि दृश्यमान camera indicator लागू राहतात.' },
  { id: 'gallery', names: ['gallery', 'photos', 'google photos', 'गॅलरी', 'फोटो'], purpose: 'फोटो, व्हिडिओ, अल्बम आणि backup', workflows: ['अल्बम व तारीख वापरून फोटो शोधणे', 'फोटो crop किंवा share करणे', 'backup स्थिती तपासणे', 'trash मधील वस्तू समजून घेणे'], safety: 'फोटो delete, share किंवा cloud backup बदलण्यापूर्वी पुष्टी आवश्यक.' },
  { id: 'instagram', names: ['instagram', 'इन्स्टाग्राम'], purpose: 'फोटो, Reels, Stories, संदेश आणि creators', workflows: ['खाते किंवा विषय शोधणे', 'Feed, Reels आणि Stories पाहणे', 'DM चा मसुदा तयार करणे', 'privacy आणि account settings शोधणे'], safety: 'पोस्ट, DM पाठवणे, follow/unfollow आणि खरेदीपूर्वी पुष्टी आवश्यक.' },
  { id: 'facebook', names: ['facebook', 'फेसबुक'], purpose: 'पोस्ट, groups, pages, events आणि संदेश', workflows: ['व्यक्ती, पेज किंवा ग्रुप शोधणे', 'Feed आणि events पाहणे', 'पोस्टचा मसुदा तयार करणे', 'privacy settings शोधणे'], safety: 'पोस्ट, कमेंट, मित्र विनंती, संदेश आणि खाते बदलण्यापूर्वी पुष्टी आवश्यक.' },
  { id: 'telegram', names: ['telegram', 'टेलिग्राम'], purpose: 'चॅट, channels, groups आणि files', workflows: ['चॅट किंवा channel शोधणे', 'मेसेजचा मसुदा तयार करणे', 'फाइल किंवा media शोधणे', 'notifications आणि privacy सेटिंग्ज पाहणे'], safety: 'मेसेज, channel post, file share किंवा account बदलण्यापूर्वी पुष्टी आवश्यक.' },
  { id: 'calendar', names: ['calendar', 'कॅलेंडर'], purpose: 'कार्यक्रम, भेटी आणि वेळापत्रक', workflows: ['दिवस/आठवड्याचे कार्यक्रम पाहणे', 'नवीन event मसुदा तयार करणे', 'reminder आणि recurrence तपासणे', 'वेळ क्षेत्र तपासणे'], safety: 'इतरांना invitation पाठवणे किंवा event delete करणे यापूर्वी पुष्टी आवश्यक.' },
  { id: 'clock', names: ['clock', 'घड्याळ'], purpose: 'अलार्म, timer, stopwatch आणि world clock', workflows: ['अलार्म वेळ आणि repeat सेट करणे', 'timer सुरू करणे', 'stopwatch वापरणे', 'वेगवेगळ्या शहरांची वेळ पाहणे'], safety: 'अलार्म प्रत्यक्ष सेव्ह झाला आहे का हे Android Clock मध्ये तपासावे.' },
  { id: 'files', names: ['files', 'my files', 'file manager', 'माय फाइल्स', 'फाइल्स'], purpose: 'डाउनलोड, documents, storage आणि folders', workflows: ['Downloads आणि folders शोधणे', 'फाइल प्रकारानुसार sort करणे', 'फाइल copy किंवा move करणे', 'storage जागा तपासणे'], safety: 'फाइल delete, overwrite किंवा बाहेर share करण्यापूर्वी पुष्टी आवश्यक.' },
  { id: 'settings', names: ['settings', 'सेटिंग्ज'], purpose: 'Android device, network, display, sound, permissions आणि accounts', workflows: ['Wi-Fi आणि Bluetooth settings उघडणे', 'App permissions व notifications तपासणे', 'Battery आणि storage तपासणे', 'Display, sound आणि accessibility पर्याय शोधणे'], safety: 'Security, privacy, developer, accessibility किंवा account setting बदलण्यापूर्वी पुष्टी आवश्यक.' },
  { id: 'play store', names: ['play store', 'google play', 'प्ले स्टोअर'], purpose: 'अॅप्स शोधणे, install/update आणि subscriptions', workflows: ['अॅप नाव व developer शोधणे', 'reviews आणि permissions तपासणे', 'updates आणि installed apps पाहणे'], safety: 'Install, subscription, in-app purchase किंवा payment साठी वापरकर्त्याची स्पष्ट पुष्टी आवश्यक.' },
];

export function findAppKnowledge(question: string): AppKnowledgeEntry | null {
  const clean = question.toLocaleLowerCase().trim();
  const asksHow = /काय\s*करू|कसं\s*वापर|कसे\s*वापर|काय\s*काम|माहिती\s*दे|शिकव|help|how\s+to|what\s+can|how\s+do|use\s+/i.test(clean);
  if (!asksHow) return null;
  const entry = APP_KNOWLEDGE
    .flatMap(app => app.names.map(name => ({ app, name })))
    .filter(item => {
      const name = item.name.toLocaleLowerCase();
      if (/^[a-z0-9 ]+$/i.test(name)) {
        const escaped = name.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\    .filter(item => clean.includes(item.name.toLocaleLowerCase()))');
        return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(clean);
      }
      return clean.includes(name);
    })
    .sort((a, b) => b.name.length - a.name.length)[0]?.app;
  if (entry) return entry;

  // Generic fallback for any other named app: teach safe navigation without inventing app-specific features.
  const unknownMatch = clean.match(/(?:how to use|what can i do in)\\s+(.{2,40}?)(?:\\s+app)?[?!.]*$/i)
    || clean.match(/^(.{2,40}?)\\s+(?:app|अॅप)\\s+(?:कसं|कसे|कसा|वापरायचं|वापरायचे|use|help)/i)
    || clean.match(/^(.{2,40}?)\\s+(?:कसं|कसे)\\s+वापरायचं/i);
  const appName = unknownMatch?.[1]?.trim();
  if (!appName || /^(?:this|that|the|an?)$/i.test(appName)) return null;
  return {
    id: appName,
    names: [appName],
    purpose: 'या अॅपची विशिष्ट माहिती अजून स्थानिक ज्ञानसंचात नाही.',
    workflows: [
      'अॅप उघडून त्याचे Home, Search आणि Menu पर्याय समजून घेणे',
      'काम करण्यापूर्वी योग्य खाते आणि स्क्रीन तपासणे',
      'Settings मधील permissions, privacy आणि notifications पाहणे',
      'फॉर्म किंवा कृती submit करण्यापूर्वी तपशील पुन्हा तपासणे',
      'स्क्रीनवर दिसणारा पर्याय सांगितल्यास MRUNEEL कडून पुढचे मार्गदर्शन घेणे'
    ],
    safety: 'पासवर्ड, OTP, पेमेंट, मेसेज पाठवणे, delete आणि account/security बदल वापरकर्त्याच्या पुष्टीशिवाय करू नयेत.'
  };
}

export function formatAppKnowledge(entry: AppKnowledgeEntry, language: 'mr-IN' | 'hi-IN' | 'en-US' = 'mr-IN'): string {
  if (language === 'en-US') {
    return `${entry.id}: ${entry.purpose}. Common tasks: ${entry.workflows.join('; ')}. Safety: ${entry.safety} This is guidance; direct automation inside this app is available only where an explicit supported integration exists.`;
  }
  if (language === 'hi-IN') {
    return `${entry.id} का उपयोग: ${entry.purpose}। आप ये काम कर सकते हैं: ${entry.workflows.join('، ')}। सुरक्षा: ${entry.safety} यह मार्गदर्शन है; हर ऐप के अंदर स्वतः नियंत्रण उपलब्ध होने का दावा नहीं है।`;
  }
  return `${entry.id} कशासाठी: ${entry.purpose}. यात ही कामं करता येतात: ${entry.workflows.join('، ')}. सुरक्षितता: ${entry.safety} ही वापरण्याची माहिती आहे; प्रत्येक अॅपमध्ये थेट आपोआप नियंत्रण उपलब्ध आहे असा दावा नाही.`;
}
