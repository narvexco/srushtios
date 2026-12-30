/* Srushti Clinic — inbox message analysis and reply drafting.
   Works on-device (browser) and in Node (server) with no external AI keys.
   It never sends a message on its own: staff review and edit every draft. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CSCrmAI = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Unicode-aware word boundaries: JavaScript's \b only treats ASCII [A-Za-z0-9_] as word
     characters, so Hindi/Marathi (Devanagari) words would never match with \b. U() keeps
     the same zero-width boundary semantics but works for every Unicode letter/number. */
  var UB = '(?:(?<=[\\p{L}\\p{N}_])(?![\\p{L}\\p{N}_])|(?<![\\p{L}\\p{N}_])(?=[\\p{L}\\p{N}_]))';
  function U(re) { return new RegExp(re.source.replace(/\\b/g, UB), re.flags.replace(/u/g, '') + 'u'); }

  var CLINIC_PHONE = '+91 84214 41704';
  var OPD = '6:00 PM – 10:00 PM, Monday to Saturday';

  var LEX = {
    emergency: U(/\b(bleed(?:ing)?|heavy bleeding|severe|unbearable|faint(?:ing)?|unconscious|high fever|pus|swelling\s+(?:is\s+)?(?:worse|increas)|allergic|breath(?:ing)?|chest pain|emergency|urgent|turant|blood\s+aa|khoon|bahut\s+dard|tez\s+dard|खून|रक्तस्राव|तीव्र|भयंकर|श्वास|बेहोश|आपातकाल)\b/i),
    booking: U(/\b(book|booking|appointment|slot|schedule|consult(?:ation)?|milna|milne|samay|time\s+chahiye|appointment\s+chahiye|book\s+karna|अपॉइंटमेंट|बुकिंग|वेळ|भेट|वेळ\s+चाहिए|दिनांक)\b/i),
    reschedule: U(/\b(reschedul\w*|postpon\w*|move\s+(?:it|my|the)|change\s+(?:the\s+)?(?:time|date|slot)|shift\w*|cancel\w*|aage\s+karna|badal|रद्द|मुलस्थगित|वेळ\s+बदल|तारीख\s+बदल)\b/i),
    cancel: U(/\b(cancel\w*|cancel\s+karna|radd|रद्द|रद्द\s+करा)\b/i),
    aftercare: U(/\b(wash|shampoo|hair\s*wash|exercise|gym|workout|swim|medicine|medicin|tablet|dose|aftercare|after\s+care|side\s+effect|itching|itch|redness|scalp|pain|sore|heal|recover\w*|dandruff|oil|massage|sleep|alcohol|smoke|diet|food|धुवा|धुणे|व्यायाम|औषध|औषधे|दुखणे|खाज|पोषण|आहार)\b/i),
    pricing: U(/\b(price|pricing|cost|fee|fees|charge|charges|rate|amount|package|how\s+much|kitna|kitne|kharcha|पैसे|किंमत|शुल्क|खर्च|किती)\b/i),
    reports: U(/\b(report|reports|prescription|blood\s+test|lab|scan|test\s+result|dawa|medicine\s+list|पावती|रिपोर्ट|तपासणी|औषधे)\b/i),
    location: U(/\b(address|location|where|directions|map|parking|clinic\s+(?:is\s+)?where|patta|पता|ठिकाण|पार्किंग|कुठे|कहाँ)\b/i),
    timing: U(/\b(timing|timings|hours|open|close|closing|evening|opd|कब|समय|वेळ|केव्हा|कधी|उघडणे)\b/i),
    results: U(/\b(result|results|regrow\w*|improve\w*|before|after|photos?|pics?|picture|review|testimonial|परिणाम|फोटो|रिझल्ट)\b/i),
    thanks: U(/\b(thank|thanks|thankyou|dhanyavad|dhanyawad|धन्यवाद|आभार)\b/i),
    greeting: U(/^(hi|hello|hey|namaste|namaskar|हाय|हॅलो|नमस्कार|नमस्ते)\b/i),
  };

  var INTENT_LABELS = {
    emergency: 'Urgent medical concern',
    booking: 'New appointment request',
    reschedule: 'Reschedule request',
    cancel: 'Cancellation request',
    aftercare: 'Aftercare / treatment question',
    pricing: 'Pricing enquiry',
    reports: 'Reports or prescription question',
    location: 'Clinic location / parking',
    timing: 'Clinic timings',
    results: 'Results / photos enquiry',
    thanks: 'Thank you message',
    greeting: 'Greeting',
    general: 'General enquiry'
  };

  function textOf(m) { return String(m && (m.body || m.text || m.message) || '').trim(); }
  function isPatient(m) { var r = String(m && m.role || '').toLowerCase(); return r === 'user' || r === 'patient' || r === 'visitor' || r === 'inbound'; }

  function detectLanguage(text) {
    var dev = (String(text).match(/[\u0900-\u097F]/g) || []).length;
    if (dev >= 3) {
      var mr = (String(text).match(U(/\b(आहे|आहेत|काय|कसे|कशी|केव्हा|कुठे|मला|तुम्ही|आम्ही|करा|करू|हवे|हवी|नाही|भेट|वेळ|तारीख|पैसे|औषध|डॉक्टर|तपासणी|दुखत|खाज|धुणे)\b/g)) || []).length;
      if (mr >= 2) return 'mr';
      return /(आहे|आहेत|करा|हवे|केव्हा|कुठे)/.test(text) ? 'mr' : 'hi';
    }
    if (U(/\b(kya|hai|nahi|mujhe|mera|meri|kitna|kab|kaise|karna|chahiye|aap|doctor|appointment|dawa|dard|khujli|paisa|pata)\b/i).test(text) && U(/\b(mujhe|mera|meri|kya|hai|nahi|chahiye|karna|kab|kitna|aap)\b/i).test(text)) return 'hi';
    if (U(/\b(mala|kay|kase|kashi|kuthe|kewha|tumhi|ahe|aahe|hava|havi|karaycha|pahije|kitी|kitii|dog.jpeg)\b/i).test(text) && U(/\b(mala|tumhi|ahe|aahe|hava|havi|kuthe|kewha|kay|kase)\b/i).test(text)) return 'mr';
    return 'en';
  }

  function pickIntent(text, allText) {
    if (LEX.emergency.test(allText)) return 'emergency';
    if (LEX.cancel.test(text)) return 'cancel';
    if (LEX.reschedule.test(text)) return 'reschedule';
    if (LEX.booking.test(text)) return 'booking';
    if (LEX.aftercare.test(text) && /\?|how|can|should|kya|sakto|kay|wash|shampoo|exercise|medicine|side|pain|itch|swell|bleed/i.test(text)) return 'aftercare';
    if (LEX.pricing.test(text)) return 'pricing';
    if (LEX.reports.test(text)) return 'reports';
    if (LEX.location.test(text)) return 'location';
    if (LEX.timing.test(text)) return 'timing';
    if (LEX.results.test(text)) return 'results';
    if (LEX.thanks.test(text)) return 'thanks';
    if (LEX.greeting.test(text)) return 'greeting';
    return 'general';
  }

  function detectUrgency(text) {
    if (LEX.emergency.test(text)) return 'high';
    if (U(/\b(today|tonight|now|asap|immediately|urgent|jaldi|aaj|abhi|आज|आत्ता|लवकर|तातडी)\b/i).test(text)) return 'medium';
    return 'low';
  }

  function detectSentiment(text, intent) {
    if (U(/\b(worried|scared|anxious|tension|frightened|depressed|frustrat\w*|angry|upset|चिंता|घाबर|टेन्शन|काळजी)\b/i).test(text) || intent === 'emergency') return { key: 'concerned', label: 'Concerned' };
    if (U(/\b(thank|thanks|great|good|happy|helpful|धन्यवाद|आभार|छान|बरं)\b/i).test(text) || intent === 'thanks') return { key: 'positive', label: 'Positive' };
    return { key: 'neutral', label: 'Neutral' };
  }

  function clinicRefs(options) {
    var o = options || {};
    var c = o.clinic || {};
    return {
      phone: c.phone || CLINIC_PHONE,
      opd: c.opd || OPD,
      name: (o.patientName || '').split(/\s+/)[0] || ''
    };
  }

  var REPLIES = {
    en: {
      emergency: function (p) { return 'I’m sorry you’re dealing with this' + (p.name ? ', ' + p.name : '') + '. Please contact the clinic directly on WhatsApp at ' + p.phone + ' right away so the doctor can assess you. If symptoms are severe or getting worse quickly, please go to the nearest emergency hospital rather than waiting for a reply here.'; },
      booking: function (p) { return 'Thank you for reaching out' + (p.name ? ', ' + p.name : '') + '. Evening OPD runs ' + p.opd + '. Could you share your preferred day and time, and briefly mention your main concern? The clinic desk will confirm the next available slot with you on WhatsApp.'; },
      reschedule: function (p) { return 'No problem' + (p.name ? ', ' + p.name : '') + '. Please share your appointment reference number along with the new day and time that suits you. I’ll pass this to the clinic desk, who will confirm the change on WhatsApp.'; },
      cancel: function (p) { return 'I can help with that' + (p.name ? ', ' + p.name : '') + '. Please reply with your appointment reference number so the clinic desk can cancel the booking and free the slot. If you’d like to move it to another evening instead, just share a preferred day and time.'; },
      aftercare: function (p) { return 'Thanks for asking' + (p.name ? ', ' + p.name : '') + '. Please follow the aftercare instructions given at the clinic for your specific treatment — I can’t advise on medicines or treatment changes on chat. If you’re noticing increasing pain, swelling, redness, itching, or any unusual symptom, please message the clinic on WhatsApp at ' + p.phone + ' so the doctor can review it.'; },
      pricing: function (p) { return 'Thank you for your interest' + (p.name ? ', ' + p.name : '') + '. Treatment cost depends on what the doctor advises after examining you, so I can’t confirm pricing on chat. Evening OPD runs ' + p.opd + '. Would you like to book a consultation to get an exact estimate?'; },
      reports: function (p) { return 'Yes, you can share your previous prescriptions, blood reports or a medicine list' + (p.name ? ', ' + p.name : '') + '. Please bring them to your visit, or send clear photos to the clinic on WhatsApp at ' + p.phone + ' and the doctor will review them during consultation.'; },
      location: function (p) { return 'The clinic team shares the exact address and location pin on WhatsApp' + (p.name ? ', ' + p.name : '') + '. Please message ' + p.phone + ' and they will send directions. Evening OPD runs ' + p.opd + '.'; },
      timing: function (p) { return 'Evening OPD runs ' + p.opd + '. The doctor sees patients until the last patient is attended. Which evening would you like to visit?'; },
      results: function (p) { return 'Thank you for asking' + (p.name ? ', ' + p.name : '') + '. Every patient’s response is different, and the doctor can explain what is realistic for your concern after an assessment. We only share patient photos with documented consent. Would you like to book a consultation?'; },
      thanks: function (p) { return 'You’re very welcome' + (p.name ? ', ' + p.name : '') + '! Please message us on WhatsApp at ' + p.phone + ' whenever you need anything from Srushti Clinic.'; },
      greeting: function (p) { return 'Hello' + (p.name ? ' ' + p.name : '') + ', welcome to Srushti Clinic. Evening OPD runs ' + p.opd + '. How can I help you today — booking a consultation or a question about your treatment?'; },
      general: function (p) { return 'Thank you for your message' + (p.name ? ', ' + p.name : '') + '. Could you share a little more detail about your concern and a preferred evening for a consultation? Evening OPD runs ' + p.opd + '. The clinic desk will reply on WhatsApp at ' + p.phone + '.'; }
    },
    hi: {
      emergency: function (p) { return 'मुझे खेद है कि आपको यह परेशानी हो रही है' + (p.name ? ', ' + p.name : '') + '। कृपया तुरंत क्लिनिक के WhatsApp ' + p.phone + ' पर संपर्क करें ताकि डॉक्टर आपकी स्थिति देख सकें। अगर लक्षण गंभीर हैं या तेजी से बिगड़ रहे हैं, तो यहाँ जवाब का इंतज़ार करने के बजाय नज़दीकी आपातकालीन अस्पताल जाएँ।'; },
      booking: function (p) { return 'संपर्क करने के लिए धन्यवाद' + (p.name ? ', ' + p.name : '') + '। शाम की OPD ' + p.opd + ' तक चलती है। कृपया अपना पसंदीदा दिन और समय बताएँ, और अपनी मुख्य समस्या संक्षेप में लिखें। क्लिनिक डेस्क WhatsApp पर अगला उपलब्ध स्लॉट कन्फर्म करेगा।'; },
      reschedule: function (p) { return 'कोई बात नहीं' + (p.name ? ', ' + p.name : '') + '। कृपया अपना अपॉइंटमेंट रेफरेंस नंबर और नया दिन व समय बताएँ जो आपको सुविधाजनक हो। मैं यह क्लिनिक डेस्क को भेज दूँगा, जो WhatsApp पर बदलाव कन्फर्म करेगा।'; },
      cancel: function (p) { return 'मैं इसमें मदद कर सकता हूँ' + (p.name ? ', ' + p.name : '') + '। कृपया अपना अपॉइंटमेंट रेफरेंस नंबर भेजें ताकि क्लिनिक डेस्क बुकिंग रद्द कर स्लॉट खाली कर सके। अगर आप इसे किसी और शाम पर शिफ्ट करना चाहते हैं, तो पसंदीदा दिन और समय बताएँ।'; },
      aftercare: function (p) { return 'पूछने के लिए धन्यवाद' + (p.name ? ', ' + p.name : '') + '। कृपया अपने इलाज के लिए क्लिनिक में दिए गए aftercare निर्देशों का पालन करें — मैं चैट पर दवा या इलाज में बदलाव की सलाह नहीं दे सकता। अगर दर्द, सूजन, लालिमा, खुजली या कोई असामान्य लक्षण बढ़ रहा है, तो कृपया WhatsApp ' + p.phone + ' पर क्लिनिक को बताएँ ताकि डॉक्टर देख सकें।'; },
      pricing: function (p) { return 'रुचि दिखाने के लिए धन्यवाद' + (p.name ? ', ' + p.name : '') + '। इलाज का खर्च जाँच के बाद डॉक्टर की सलाह पर तय होता है, इसलिए मैं चैट पर कीमत कन्फर्म नहीं कर सकता। शाम की OPD ' + p.opd + ' चलती है। क्या आप सही अनुमान के लिए परामर्श बुक करना चाहेंगे?'; },
      reports: function (p) { return 'जी हाँ, आप अपने पुराने पर्चे, ब्लड रिपोर्ट या दवाओं की सूची साथ ला सकते हैं' + (p.name ? ', ' + p.name : '') + '। कृपया उन्हें विजिट पर लाएँ या साफ फोटो WhatsApp ' + p.phone + ' पर भेजें; डॉक्टर परामर्श के दौरान देखेंगे।'; },
      location: function (p) { return 'क्लिनिक टीम WhatsApp पर सही पता और लोकेशन पिन भेजती है' + (p.name ? ', ' + p.name : '') + '। कृपया ' + p.phone + ' पर मैसेज करें, वे दिशा-निर्देश भेज देंगे। शाम की OPD ' + p.opd + ' चलती है।'; },
      timing: function (p) { return 'शाम की OPD ' + p.opd + ' तक चलती है। डॉक्टर आखिरी मरीज़ आने तक मरीज़ों को देखते हैं। आप किस शाम आना चाहेंगे?'; },
      results: function (p) { return 'पूछने के लिए धन्यवाद' + (p.name ? ', ' + p.name : '') + '। हर मरीज़ का परिणाम अलग होता है और जाँच के बाद डॉक्टर बता सकते हैं कि आपकी समस्या में कितना सुधार संभव है। हम मरीज़ों की फोटो सिर्फ लिखित सहमति के साथ साझा करते हैं। क्या आप परामर्श बुक करना चाहेंगे?'; },
      thanks: function (p) { return 'आपका स्वागत है' + (p.name ? ', ' + p.name : '') + '! श्रुष्टि क्लिनिक से कुछ भी चाहिए तो WhatsApp ' + p.phone + ' पर मैसेज करें।'; },
      greeting: function (p) { return 'नमस्ते' + (p.name ? ' ' + p.name : '') + ', श्रुष्टि क्लिनिक में आपका स्वागत है। शाम की OPD ' + p.opd + ' चलती है। आज मैं आपकी कैसे मदद कर सकता हूँ — परामर्श बुकिंग या इलाज से जुड़ा सवाल?'; },
      general: function (p) { return 'आपके संदेश के लिए धन्यवाद' + (p.name ? ', ' + p.name : '') + '। कृपया अपनी समस्या के बारे में थोड़ा विस्तार से बताएँ और परामर्श के लिए पसंदीदा शाम चुनें। शाम की OPD ' + p.opd + ' चलती है। क्लिनिक डेस्क WhatsApp ' + p.phone + ' पर जवाब देगा।'; }
    },
    mr: {
      emergency: function (p) { return 'तुम्हाला हा त्रास होत आहे याचे वाईट वाटते' + (p.name ? ', ' + p.name : '') + '. कृपया लगेच क्लिनिकच्या WhatsApp ' + p.phone + ' वर संपर्क करा जेणेकरून डॉक्टर तुमची स्थिती पाहू शकतील. लक्षणे गंभीर असल्यास किंवा झपाट्याने वाढत असल्यास, येथे उत्तराची वाट न पाहता जवळच्या आपत्कालीन रुग्णालयात जा.'; },
      booking: function (p) { return 'संपर्क केल्याबद्दल धन्यवाद' + (p.name ? ', ' + p.name : '') + '. संध्याकाळची OPD ' + p.opd + ' पर्यंत असते. कृपया तुमचा पसंतीचा दिवस व वेळ सांगा आणि मुख्य तक्रार थोडक्यात लिहा. क्लिनिक डेस्क WhatsApp वर पुढील उपलब्ध स्लॉट कन्फर्म करेल.'; },
      reschedule: function (p) { return 'हरकत नाही' + (p.name ? ', ' + p.name : '') + '. कृपया तुमचा अपॉइंटमेंट रेफरन्स नंबर आणि नवीन दिवस व वेळ सांगा. मी हे क्लिनिक डेस्ककडे पाठवतो, ते WhatsApp वर बदल कन्फर्म करतील.'; },
      cancel: function (p) { return 'मी यात मदत करू शकतो' + (p.name ? ', ' + p.name : '') + '. कृपया तुमचा अपॉइंटमेंट रेफरन्स नंबर पाठवा जेणेकरून क्लिनिक डेस्क बुकिंग रद्द करून स्लॉट मोकळा करू शकेल. त्याऐवजी दुसऱ्या संध्याकाळी हलवायचे असल्यास पसंतीचा दिवस व वेळ सांगा.'; },
      aftercare: function (p) { return 'विचारल्याबद्दल धन्यवाद' + (p.name ? ', ' + p.name : '') + '. कृपया तुमच्या उपचारासाठी क्लिनिकमध्ये दिलेल्या aftercare सूचनांचे पालन करा — मी चॅटवर औषध किंवा उपचारात बदलाचा सल्ला देऊ शकत नाही. वेदना, सूज, लालसरपणा, खाज किंवा असामान्य लक्षणे वाढत असल्यास कृपया WhatsApp ' + p.phone + ' वर क्लिनिकला कळवा जेणेकरून डॉक्टर पाहू शकतील.'; },
      pricing: function (p) { return 'आवड दाखवल्याबद्दल धन्यवाद' + (p.name ? ', ' + p.name : '') + '. उपचाराचा खर्च तपासणीनंतर डॉक्टरांच्या सल्ल्यानुसार ठरतो, त्यामुळे मी चॅटवर किंमत कन्फर्म करू शकत नाही. संध्याकाळची OPD ' + p.opd + ' असते. अचूक अंदाजासाठी तुम्हाला सल्ला घ्यायचा आहे का?'; },
      reports: function (p) { return 'होय, तुम्ही जुनी प्रिस्क्रिप्शन, रक्त तपासणी अहवाल किंवा औषधांची यादी आणू शकता' + (p.name ? ', ' + p.name : '') + '. कृपया ती भेटीला आणा किंवा स्पष्ट फोटो WhatsApp ' + p.phone + ' वर पाठवा; डॉक्टर सल्ल्यादरम्यान पाहतील.'; },
      location: function (p) { return 'क्लिनिक टीम WhatsApp वर अचूक पत्ता आणि लोकेशन पिन पाठवते' + (p.name ? ', ' + p.name : '') + '. कृपया ' + p.phone + ' वर मेसेज करा, ते दिशा पाठवतील. संध्याकाळची OPD ' + p.opd + ' असते.'; },
      timing: function (p) { return 'संध्याकाळची OPD ' + p.opd + ' पर्यंत असते. डॉक्टर शेवटचा रुग्ण येईपर्यंत रुग्ण पाहतात. तुम्हाला कोणत्या संध्याकाळी यायचे आहे?'; },
      results: function (p) { return 'विचारल्याबद्दल धन्यवाद' + (p.name ? ', ' + p.name : '') + '. प्रत्येक रुग्णाचा प्रतिसाद वेगळा असतो आणि तपासणीनंतर डॉक्टर सांगू शकतील की तुमच्या तक्रारीत किती सुधारणा अपेक्षित आहे. आम्ही रुग्णांचे फोटो केवळ लेखी संमतीने शेअर करतो. तुम्हाला सल्ला घ्यायचा आहे का?'; },
      thanks: function (p) { return 'तुमचे स्वागत आहे' + (p.name ? ', ' + p.name : '') + '! श्रुष्टी क्लिनिककडून काहीही हवे असल्यास WhatsApp ' + p.phone + ' वर मेसेज करा.'; },
      greeting: function (p) { return 'नमस्कार' + (p.name ? ' ' + p.name : '') + ', श्रुष्टी क्लिनिकमध्ये तुमचे स्वागत आहे. संध्याकाळची OPD ' + p.opd + ' असते. आज मी तुम्हाला कशी मदत करू — सल्ला बुकिंग की उपचाराबद्दल प्रश्न?'; },
      general: function (p) { return 'तुमच्या संदेशाबद्दल धन्यवाद' + (p.name ? ', ' + p.name : '') + '. कृपया तुमच्या तक्रारीबद्दल थोडे अधिक सांगा आणि सल्ल्यासाठी पसंतीची संध्याकाळ निवडा. संध्याकाळची OPD ' + p.opd + ' असते. क्लिनिक डेस्क WhatsApp ' + p.phone + ' वर उत्तर देईल.'; }
    }
  };

  function extractEntities(text) {
    var out = [];
    var times = String(text).match(U(/\b\d{1,2}(?::\d{2})?\s*(?:am|pm|AM|PM|वाजता|वाजले|बजे)\b/g));
    if (times) out.push('Time mentioned: ' + times.slice(0, 3).join(', '));
    var days = String(text).match(U(/\b(?:mon|tue|wed|thu|fri|sat|sun)(?:day|sday|nesday|rsday|urday)?\b|\b(today|tomorrow|tonight|yesterday|parso|kal|aaj)\b|(?:सोमवार|मंगळवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार|आज|उद्या|कल|परसों|आत्ता)/gi));
    if (days) out.push('Day mentioned: ' + Array.from(new Set(days.map(function (x) { return x.toLowerCase(); }))).slice(0, 4).join(', '));
    var concerns = [];
    if (U(/\b(hair\s*fall|hairfall|hair\s*loss|bald|thinning|gappe|गंजापन|केस गळणे|बाल झड़ना)\b/i).test(text)) concerns.push('hair fall');
    if (U(/\b(prp|platelet|सीरम|प्लेटलेट)\b/i).test(text)) concerns.push('PRP');
    if (U(/\b(transplant|graft|transplantation)\b/i).test(text)) concerns.push('hair transplant');
    if (U(/\b(dandruff|scalp|itching|itch|खुजली|डँड्रफ|कोंडा|खाज)\b/i).test(text)) concerns.push('scalp / itching');
    if (U(/\b(acne|pimple|pigment|melasma|दाग|डाग|मुरुम)\b/i).test(text)) concerns.push('skin concern');
    if (concerns.length) out.push('Concern: ' + concerns.join(', '));
    return out;
  }

  function analyze(input) {
    var opts = input && !Array.isArray(input) ? input : { messages: input || [] };
    var messages = Array.isArray(opts.messages) ? opts.messages : [];
    var patientMsgs = messages.filter(isPatient).map(textOf).filter(Boolean);
    var allMsgs = messages.map(textOf).filter(Boolean);
    var recent = patientMsgs.slice(-6);
    var focus = recent.join('\n') || allMsgs.slice(-4).join('\n');
    if (!focus) {
      return {
        intent: 'general', intentLabel: INTENT_LABELS.general, language: 'en', languageLabel: 'English',
        sentiment: 'neutral', sentimentLabel: 'Neutral', urgency: 'low', summary: 'No patient message is available to analyse yet.',
        points: [], suggestedReply: 'Hello, thank you for messaging Srushti Clinic. How can we help you today?',
        confidence: 0, source: 'on-device'
      };
    }
    var last = recent[recent.length - 1] || allMsgs[allMsgs.length - 1] || focus;
    var language = detectLanguage(focus);
    var intent = pickIntent(last, last);
    if (intent === 'general' && last.length < 35 && recent.length > 1) intent = pickIntent(recent[recent.length - 2], recent[recent.length - 2]);
    var urgency = detectUrgency(last);
    var sent = detectSentiment(focus, intent);
    var refs = clinicRefs(opts);
    var points = extractEntities(focus);
    var patientCount = patientMsgs.length;
    if (patientCount > 1) points.unshift(patientCount + ' patient messages reviewed');
    if (U(/\b(?:ref(?:erence)?|#[0-9]{3,}|[0-9]{4,})\b/i).test(focus)) {
      var ref = focus.match(/(?:ref(?:erence)?\s*[:#]?\s*|#)(\d{3,})/i);
      if (ref) points.push('Reference: #' + ref[1]);
    }
    var summary = (opts.patientName ? opts.patientName + ' — ' : '') + INTENT_LABELS[intent].toLowerCase() +
      (points.length ? ' (' + points.slice(0, 3).join('; ') + ')' : '') + '. Latest message: “' + last.slice(0, 140) + (last.length > 140 ? '…' : '') + '”';
    var langTable = REPLIES[language] || REPLIES.en;
    var replyFn = langTable[intent] || langTable.general;
    var reply = replyFn(refs);
    // Acknowledge a second request when the latest message contains more than one topic.
    if ((intent === 'pricing' || intent === 'booking') && LEX.pricing.test(last) && LEX.booking.test(last)) {
      reply = language === 'hi' ? 'परामर्श का समय तय करने के लिए कृपया अपना पसंदीदा दिन और समय बताएँ। इलाज का खर्च जाँच के बाद डॉक्टर बता सकेंगे।' :
        language === 'mr' ? 'सल्ल्यासाठी तुमचा पसंतीचा दिवस आणि वेळ सांगा. उपचाराचा खर्च तपासणीनंतर डॉक्टर सांगू शकतील.' :
        'Thank you for your enquiry' + (refs.name ? ', ' + refs.name : '') + '. Please share your preferred day and time for a consultation. The doctor can discuss treatment costs after assessing your concern.';
    }
    var confidence = Math.min(0.95, 0.55 + (recent.length ? 0.15 : 0) + (intent !== 'general' ? 0.2 : 0) + (language !== 'en' ? 0.05 : 0));
    return {
      intent: intent,
      intentLabel: INTENT_LABELS[intent],
      language: language,
      languageLabel: language === 'hi' ? 'Hindi' : (language === 'mr' ? 'Marathi' : 'English'),
      sentiment: sent.key,
      sentimentLabel: sent.label,
      urgency: urgency,
      summary: summary,
      points: points,
      suggestedReply: reply,
      confidence: Math.round(confidence * 100) / 100,
      source: 'on-device'
    };
  }

  return { analyze: analyze, detectLanguage: detectLanguage, pickIntent: pickIntent, INTENT_LABELS: INTENT_LABELS, version: '1.0.0' };
});
