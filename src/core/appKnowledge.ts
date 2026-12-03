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
  {"id":"phonepe","names":["phonepe","फोनपे"],"purpose":"UPI पेमेंट, पैसे पाठवणे/मागणे आणि बिल भरणे","workflows":["UPI ID किंवा QR तपासणे","पेमेंटपूर्वी प्राप्तकर्त्याचे नाव व रक्कम तपासणे","Transaction history आणि receipts पाहणे"],"safety":"UPI PIN/OTP गोपनीय; पेमेंट वापरकर्त्याने स्वतः मंजूर करावे."},
  {"id":"google pay","names":["google pay","gpay","गूगल पे"],"purpose":"UPI, recharge, bills आणि पैसे पाठवणे","workflows":["UPI ID किंवा QR शोधणे","बिल व recharge पर्याय पाहणे","Transaction history तपासणे"],"safety":"UPI PIN/OTP गोपनीय; पैसे पाठवणे किंवा collect request मंजूर करणे वापरकर्त्यानेच करावे."},
  {"id":"paytm","names":["paytm","पेटीएम"],"purpose":"UPI, wallet, recharge, bills आणि ticket services","workflows":["UPI व wallet विभाग शोधणे","Recharge किंवा biller निवडणे","Transaction status व support पाहणे"],"safety":"Payment, wallet transfer आणि UPI PIN वापरकर्त्याच्या नियंत्रणात राहतील."},
  {"id":"amazon","names":["amazon","अमेझॉन"],"purpose":"ऑनलाइन खरेदी, orders, returns आणि digital services","workflows":["Search व filters वापरणे","Reviews, seller व delivery तपासणे","Cart, order status व return policy पाहणे"],"safety":"Order, payment किंवा return submit करण्यापूर्वी पुष्टी आवश्यक."},
  {"id":"flipkart","names":["flipkart","फ्लिपकार्ट"],"purpose":"ऑनलाइन खरेदी, offers, orders आणि returns","workflows":["वस्तू शोधणे व compare करणे","Seller ratings व return policy तपासणे","Cart व order tracking पाहणे"],"safety":"खरेदी, payment किंवा return submit करण्यापूर्वी पुष्टी आवश्यक."},
  {"id":"swiggy","names":["swiggy","स्विगी"],"purpose":"Food delivery, restaurants आणि grocery","workflows":["Delivery address तपासणे","Restaurant व menu पाहणे","Cart आणि order tracking पाहणे"],"safety":"Order, tip, payment किंवा address share करण्यापूर्वी पुष्टी आवश्यक."},
  {"id":"zomato","names":["zomato","झोमॅटो"],"purpose":"Food delivery, restaurants आणि dining discovery","workflows":["Restaurant व menu शोधणे","Ratings, price व delivery time पाहणे","Cart व order tracking पाहणे"],"safety":"Order, payment किंवा booking अंतिम करण्यापूर्वी पुष्टी आवश्यक."},
  {"id":"uber","names":["uber","उबर"],"purpose":"Cab booking, rides आणि trip history","workflows":["Pickup व destination तपासणे","Ride category व fare estimate तुलना करणे","Driver details व trip history पाहणे"],"safety":"Ride request व payment अंतिम करण्यापूर्वी पुष्टी आवश्यक."},
  {"id":"ola","names":["ola","ओला"],"purpose":"Cab आणि mobility booking","workflows":["Pickup व destination भरणे","Ride type व fare तपासणे","Driver details व support पाहणे"],"safety":"Ride book करणे आणि payment मंजूर करण्यापूर्वी पुष्टी आवश्यक."},
  {"id":"spotify","names":["spotify","स्पॉटिफाय"],"purpose":"Music, podcasts, playlists आणि audio streaming","workflows":["गाणे/कलाकार शोधणे","Playlist व queue वापरणे","Audio quality व downloads पाहणे"],"safety":"Subscription किंवा खरेदीपूर्वी पुष्टी आवश्यक."},
  {"id":"netflix","names":["netflix","नेटफ्लिक्स"],"purpose":"Movies, series आणि streaming profiles","workflows":["Title किंवा genre शोधणे","Profiles व My List वापरणे","Audio/subtitle भाषा बदलणे"],"safety":"Plan किंवा subscription बदलण्यापूर्वी पुष्टी आवश्यक."},
  {"id":"irctc","names":["irctc","आयआरसीटीसी"],"purpose":"Train search, timetable, PNR आणि railway ticketing","workflows":["Train route व timetable शोधणे","Date, class व availability तपासणे","PNR status व cancellation rules पाहणे"],"safety":"Booking, passenger details, cancellation व payment वापरकर्त्याने स्वतः तपासून मंजूर करावे."},
  {"id":"truecaller","names":["truecaller","ट्रूकॉलर"],"purpose":"Caller identification, spam filtering आणि contacts","workflows":["Number lookup वापरणे","Spam labels समजून घेणे","Call blocking व privacy permissions पाहणे"],"safety":"Contacts access, call recording व data sharing साठी स्पष्ट संमती आवश्यक."},
  {"id":"zoom","names":["zoom","झूम"],"purpose":"Video meetings, webinars आणि screen sharing","workflows":["Meeting ID ने join करणे","Mic/camera controls वापरणे","Chat व participant list पाहणे"],"safety":"Join, screen share व recording करण्यापूर्वी पुष्टी आवश्यक."},
  {"id":"microsoft teams","names":["microsoft teams","teams"],"purpose":"Work chat, meetings, teams आणि files","workflows":["Chat व channels शोधणे","Meeting join करणे","Files व notifications पाहणे"],"safety":"Message, file share किंवा बाह्य invite आधी पुष्टी आवश्यक."},
  {"id":"google drive","names":["google drive","drive","गूगल ड्राइव्ह"],"purpose":"Cloud files, folders आणि document sharing","workflows":["File/folder search करणे","Recent व shared files पाहणे","Share permissions तपासणे"],"safety":"File delete किंवा access बदलण्यापूर्वी पुष्टी आवश्यक."},
  {"id":"google meet","names":["google meet","meet"],"purpose":"Video आणि audio meetings","workflows":["Meeting link/code ने join करणे","Mic/camera controls वापरणे","Captions व layout बदलणे"],"safety":"Join किंवा screen share करण्यापूर्वी पुष्टी आवश्यक."},
  {"id":"chatgpt","names":["chatgpt","चॅटजीपीटी"],"purpose":"AI chat, writing, learning, coding आणि analysis","workflows":["स्पष्ट प्रश्न व संदर्भ देणे","फाइल जोडून सारांश/विश्लेषण मागणे","Draft तयार करून तपासणे"],"safety":"Passwords व private keys देऊ नयेत; AI उत्तरातील महत्त्वाचे दावे पडताळावेत."},
  {"id":"gemini","names":["gemini","जेमिनी"],"purpose":"AI assistant, research, writing आणि multimodal help","workflows":["प्रश्न किंवा काम स्पष्ट सांगणे","Supported files/images देणे","उत्तरातील स्रोत व तथ्य तपासणे"],"safety":"खाजगी माहिती देण्यापूर्वी privacy तपासा आणि AI output पडताळा."},
  {"id":"linkedin","names":["linkedin","लिंक्डइन"],"purpose":"Professional profile, jobs, networking आणि posts","workflows":["Jobs व filters शोधणे","Company profile पाहणे","Resume/profile सुधारणा व post draft करणे"],"safety":"Job application, connection request किंवा post पाठवण्यापूर्वी पुष्टी आवश्यक."},
  {"id":"outlook","names":["outlook","मायक्रोसॉफ्ट आउटलुक"],"purpose":"Email, calendar, contacts आणि work scheduling","workflows":["Inbox शोधणे","Email draft तयार करणे","Calendar व meeting पाहणे"],"safety":"Email send, invite किंवा delete करण्यापूर्वी पुष्टी आवश्यक."},
  {"id":"jiosaavn","names":["jiosaavn","जिओसावन"],"purpose":"Indian music, podcasts आणि playlists","workflows":["गाणे/कलाकार शोधणे","Playlist व queue वापरणे","Language/genre निवडणे"],"safety":"Subscription किंवा खरेदीपूर्वी पुष्टी आवश्यक."},
  {"id":"samsung internet","names":["samsung internet","samsung browser"],"purpose":"Web browsing, tabs, bookmarks आणि downloads","workflows":["Address bar मध्ये शोधणे","Tabs व bookmarks वापरणे","Downloads व site permissions तपासणे"],"safety":"Passwords, OTP आणि payment details MRUNEEL ने हाताळू नयेत."},
  {"id":"samsung health","names":["samsung health"],"purpose":"Activity, fitness, sleep आणि wellness tracking","workflows":["Dashboard व trends पाहणे","Activity व goals तपासणे","Connected devices/settings पाहणे"],"safety":"Health data संवेदनशील; share किंवा sync करण्यापूर्वी स्पष्ट संमती आवश्यक."},
];

export function findAppKnowledge(question: string): AppKnowledgeEntry | null {
  const clean = question.toLocaleLowerCase().trim();
  const asksHow = /काय\s*करू|कसं\s*वापर|कसे\s*वापर|काय\s*काम|माहिती\s*दे|शिकव|वापरायचं|वापरायचे|kasa|kashi|kase|vapraycha|vapraychi|help|how\s+to|what\s+can|how\s+do|use\s+/i.test(clean);
  if (!asksHow) return null;
  const entry = APP_KNOWLEDGE
    .flatMap(app => app.names.map(name => ({ app, name })))
    .filter(item => {
      const name = item.name.toLocaleLowerCase();
      if (/^[a-z0-9 ]+$/i.test(name)) {
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(clean);
      }
      return clean.includes(name);
    })
    .sort((a, b) => b.name.length - a.name.length)[0]?.app;
  if (entry) return entry;

  // Generic fallback for any other named app: teach safe navigation without inventing app-specific features.
  const unknownMatch = clean.match(/(?:how to use|what can i do in)\s+(.{2,40}?)(?:\s+app)?[?!.]*$/i)\n    || clean.match(/^(.{2,40}?)\\s+(?:kasa|kashi|kase)\\s+(?:vapraycha|vapraychi|use|chalaycha)/i)
    || clean.match(/^(.{2,40}?)\s+(?:app|अॅप)\s+(?:कसं|कसे|कसा|वापरायचं|वापरायचे|use|help)/i)
    || clean.match(/^(.{2,40}?)\s+(?:कसं|कसे)\s+वापरायचं/i);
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
