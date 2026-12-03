export type CapabilityQuestion = 'settings' | 'capabilities' | 'coding' | null;

export function parseCapabilityQuestion(input: string): CapabilityQuestion {
  const value = input.trim().toLowerCase().replace(/[.!?]+$/g, '').replace(/\\s+/g, ' ');
  if (/\\b(settings|setting|सेटिंग|सेटिंग्स)\\b/.test(value) && /((which|what|कुठल्या|कोणत्या|कोणती|काय).*(settings|setting|सेटिंग)|settings.*(have|available|आहेत|आहेस)|सेटिंग.*आहेत)/.test(value)) return 'settings';
  if (/(तुझ्याकडे कोणती कोणती सेटिंग्स|तुझ्याकडे कोणत्या सेटिंग|settings do you have|what settings do you have|which settings)/.test(value)) return 'settings';
  if (/(स्वतःचं कोडिंग|स्वतःचे कोडिंग|coding करू शकतोस|code yourself|write your own code|self.?coding|coding agent)/.test(value)) return 'coding';
  if (/(तू काय करू शकतोस|तू काय करू शकतो|तुझ्याकडून काय|what can you do|your capabilities|what are your abilities|तू काय करू शकतोस)/.test(value)) return 'capabilities';
  return null;
}

export function getCapabilityAnswer(question: Exclude<CapabilityQuestion, null>, language = 'mr-IN'): string {
  const isEnglish = language === 'en-US';
  const isHindi = language === 'hi-IN';
  if (question === 'settings') {
    if (isEnglish) return 'My settings include language (Marathi, Hindi, English), voice speed and pitch, wake word, sound effects, offline-first mode, local memory, optional cloud-memory sync consent, app lock PIN and biometric lock where supported. Available options depend on Android permissions and device support.';
    if (isHindi) return 'मेरी सेटिंग्स में भाषा (मराठी, हिंदी, अंग्रेज़ी), आवाज़ की गति और पिच, वेक वर्ड, साउंड इफेक्ट्स, ऑफलाइन-फर्स्ट मोड, लोकल मेमरी, वैकल्पिक क्लाउड मेमरी सिंक की अनुमति, PIN और उपलब्ध होने पर बायोमेट्रिक लॉक शामिल हैं।';
    return 'माझ्या सेटिंग्जमध्ये भाषा (मराठी, हिंदी, इंग्रजी), आवाजाचा वेग व Pitch, Wake Word, Sound Effects, Offline-first Mode, Local Memory, स्वतंत्र संमतीवर Cloud Memory Sync, PIN आणि उपलब्ध असल्यास Biometric Lock आहेत. काही पर्याय Android परवानग्या व फोनच्या सपोर्टवर अवलंबून आहेत.';
  }
  if (question === 'coding') {
    if (isEnglish) return 'I can analyze project code, identify bugs, prepare bounded code patches and run configured tests through the development workflow. Applying changes, building, releasing and updating myself are not fully autonomous yet; sensitive or production changes require approval.';
    if (isHindi) return 'मैं प्रोजेक्ट का कोड समझ सकता हूँ, बग ढूँढ सकता हूँ, सीमित कोड पैच बना सकता हूँ और उपलब्ध टेस्ट चला सकता हूँ। खुद से हर बदलाव लागू करना, APK रिलीज़ करना और अपने-आप अपडेट होना अभी पूरी तरह स्वचालित नहीं है।';
    return 'हो, मी प्रोजेक्टचा कोड तपासू शकतो, बग शोधू शकतो, मर्यादित Patch तयार करू शकतो आणि उपलब्ध workflow मधून tests चालवू शकतो. पण स्वतःहून थेट प्रत्येक बदल लागू करणे, APK Release करणे आणि स्वतःला Update करणे अजून पूर्ण स्वयंचलित नाही. महत्त्वाच्या बदलांसाठी मंजुरी लागते.';
  }
  if (isEnglish) return 'I can chat in Marathi, Hindi and English; answer basic questions and calculations; save local notes and reminders; request alarms; read available battery/network data; open supported Android settings and launcher apps; and, when Accessibility is enabled, read visible labels and perform limited safe taps or scrolling. Calls and SMS require your final confirmation. Full Android OS control, guaranteed 24/7 wake word, a full offline generative model and unrestricted app automation are not available yet.';
  if (isHindi) return 'मैं मराठी, हिंदी और अंग्रेज़ी में बात कर सकता हूँ, सामान्य सवालों और गणित में मदद कर सकता हूँ, लोकल नोट्स और रिमाइंडर रख सकता हूँ, उपलब्ध बैटरी/नेटवर्क जानकारी पढ़ सकता हूँ, समर्थित Android सेटिंग्स और ऐप खोल सकता हूँ। Accessibility चालू होने पर स्क्रीन के दिखने वाले टेक्स्ट को पढ़ने और सीमित सुरक्षित टैप/स्क्रोल की सुविधा है। कॉल और SMS की अंतिम पुष्टि आपको करनी होगी। पूर्ण OS नियंत्रण और पूरी तरह ऑफलाइन AI अभी उपलब्ध नहीं हैं।';
  return 'मी मराठी, हिंदी आणि इंग्रजीत बोलू शकतो; मूलभूत प्रश्न व गणित सोडवू शकतो; स्थानिक Notes आणि Reminders ठेवू शकतो; गजराची विनंती करू शकतो; उपलब्ध Battery/Network माहिती वाचू शकतो; समर्थित Android Settings व launcher apps उघडू शकतो. Accessibility सुरू असेल तर स्क्रीनवरील दिसणारे labels वाचणे, मर्यादित सुरक्षित tap आणि scroll करता येते. Call/SMS तूच अंतिम मंजूर करतोस. पूर्ण Android OS नियंत्रण, खात्रीशीर 24/7 Wake Word आणि पूर्ण Offline Generative AI अजून उपलब्ध नाहीत.';
}
