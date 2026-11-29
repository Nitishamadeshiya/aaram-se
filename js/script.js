// The fixed script.
// Every sentence Aaram Se can speak lives in this file. Nothing is generated at
// run time, so a nurse can read this one file and approve or correct every word.
//
//   hi    Devanagari. This is what is spoken and what is shown large.
//   roman The same words in Roman letters, shown under the Hindi.
//   en    The meaning in English, shown small for people who do not read Hindi.
//
// DEMO CONTENT: these steps follow commonly published home tube-feeding guidance.
// They must be replaced by a checklist approved by the patient's own nurse
// before anyone uses this with a real patient.

export const STEPS = [
  {
    id: 'wash',
    short: { hi: 'हाथ धोना', en: 'Wash hands' },
    kind: 'done',
    hi: 'पहले साबुन से हाथ धो लीजिए।',
    roman: 'Pehle sabun se haath dho lijiye.',
    en: 'First, wash your hands with soap.',
  },
  {
    id: 'prop',
    short: { hi: 'आधा बैठाना', en: 'Prop up' },
    kind: 'done',
    hi: 'मरीज़ को दो तकिए लगाकर आधा बैठा दीजिए।',
    roman: 'Mareez ko do takiye lagakar aadha baitha dijiye.',
    en: 'Prop the patient up, half sitting, with two pillows.',
  },
  {
    id: 'mark',
    short: { hi: 'ट्यूब का निशान', en: 'Check the tube mark' },
    kind: 'yesno',
    hi: 'नाक के पास ट्यूब का निशान देखिए। निशान अपनी जगह पर है?',
    roman: 'Naak ke paas tube ka nishaan dekhiye. Nishaan apni jagah par hai?',
    en: 'Look at the mark on the tube near the nose. Is the mark in its place?',
  },
  {
    id: 'flush1',
    short: { hi: 'थोड़ा पानी', en: 'Flush with water' },
    kind: 'done',
    hi: 'सिरिंज से थोड़ा साफ़ पानी धीरे से डालिए।',
    roman: 'Syringe se thoda saaf paani dheere se daaliye.',
    en: 'Slowly push a little clean water through with the syringe.',
  },
  {
    id: 'feed',
    short: { hi: 'धीरे-धीरे खाना', en: 'Feed slowly' },
    kind: 'done',
    remind: 'slowly', // this step takes many minutes; the reminder says so
    hi: 'अब खाना धीरे-धीरे दीजिए।',
    roman: 'Ab khana dheere-dheere dijiye.',
    en: 'Now give the feed slowly.',
  },
  {
    id: 'flush2',
    short: { hi: 'पानी, ट्यूब बंद', en: 'Flush and close' },
    kind: 'done',
    hi: 'फिर थोड़ा पानी डालिए और ट्यूब बंद कीजिए।',
    roman: 'Phir thoda paani daaliye aur tube band kijiye.',
    en: 'Push a little water through again and close the tube.',
  },
  {
    id: 'amount',
    short: { hi: 'कितना दिया', en: 'Note the amount' },
    kind: 'amount',
    hi: 'कितना खाना दिया?',
    roman: 'Kitna khana diya?',
    en: 'How much feed did you give?',
  },
  {
    id: 'rest',
    short: { hi: 'आधा घंटा बैठाना', en: 'Keep upright' },
    kind: 'final',
    hi: 'मरीज़ को आधा घंटा ऐसे ही बैठाए रखिए। अगला खाना {feedHi} बजे। करवट {turnHi} बजे बदलनी है।',
    roman:
      'Mareez ko aadha ghanta aise hi baithaye rakhiye. Agla khana {feedRoman} baje. Karvat {turnRoman} baje badalni hai.',
    en: 'Keep the patient sitting like this for half an hour. Next feed at {feedEn}. Turn the patient at {turnEn}.',
  },
];

export const LINES = {
  welcome: {
    hi: 'नमस्ते। बोलिए, क्या करना है?',
    roman: 'Namaste. Boliye, kya karna hai?',
    en: 'Hello. Tell me, what do you need to do?',
  },
  startFeed: {
    hi: 'ठीक है। आठ स्टेप हैं। हर स्टेप के बाद "हो गया" बोलिए।',
    roman: "Theek hai. Aath step hain. Har step ke baad 'ho gaya' boliye.",
    en: 'All right. There are eight steps. After each step, say "ho gaya" (done).',
  },
  ack: { hi: 'ठीक है।', roman: 'Theek hai.', en: 'OK.' },
  saved: { hi: 'लिख लिया।', roman: 'Likh liya.', en: 'Noted.' },
  pause: {
    hi: 'ठीक है, मैं रुकी हूँ। तैयार हों तो "आगे चलो" बोलिए।',
    roman: "Theek hai, main ruki hoon. Taiyaar hon to 'aage chalo' boliye.",
    en: 'OK, I am waiting. When you are ready, say "aage chalo" (go on).',
  },
  notYet: {
    hi: 'कोई बात नहीं। आराम से कीजिए।',
    roman: 'Koi baat nahi. Aaram se kijiye.',
    en: 'No problem. Take your time.',
  },
  sayDone: {
    hi: 'हो जाए तो "हो गया" बोलिए।',
    roman: "Ho jaaye to 'ho gaya' boliye.",
    en: 'When it is done, say "ho gaya".',
  },
  listening: {
    hi: 'मैं सुन रही हूँ। हो जाए तो "हो गया" बोलिए।',
    roman: "Main sun rahi hoon. Ho jaaye to 'ho gaya' boliye.",
    en: 'I am listening. When it is done, say "ho gaya".',
  },
  slowly: {
    hi: 'आराम से दीजिए, जल्दी नहीं है। हो जाए तो "हो गया" बोलिए।',
    roman: "Aaram se dijiye, jaldi nahi hai. Ho jaaye to 'ho gaya' boliye.",
    en: 'Take your time, there is no hurry. When it is done, say "ho gaya".',
  },
  unsure: {
    hi: 'आपने "हो गया" बोला? "हाँ" बोलिए।',
    roman: "Aapne 'ho gaya' bola? 'Haan' boliye.",
    en: 'Did you say "ho gaya"? Say "haan" (yes).',
  },
  yesNo: {
    hi: '"हाँ" या "नहीं" बोलिए।',
    roman: "'Haan' ya 'nahi' boliye.",
    en: 'Say "haan" (yes) or "nahi" (no).',
  },
  stuck: {
    hi: 'मुझे ठीक से सुनाई नहीं दे रहा। फ़ोन पास रखिए, या स्क्रीन पर कहीं भी छुइए।',
    roman: 'Mujhe theek se sunai nahi de raha. Phone paas rakhiye, ya screen par kahin bhi chhuiye.',
    en: 'I cannot hear you clearly. Keep the phone closer, or touch anywhere on the screen.',
  },
  micBlocked: {
    hi: 'माइक बंद है। माइक चालू कीजिए।',
    roman: 'Mic band hai. Mic chalu kijiye.',
    en: 'The microphone is off. Turn the microphone on.',
  },
  amountConfirm: {
    hi: '{n} एम एल लिख लूँ?',
    roman: '{n} ml likh loon?',
    en: 'Shall I note {n} ml?',
  },
  amountRetry: {
    hi: 'फिर से बताइए, कितने एम एल दिया?',
    roman: 'Phir se bataiye, kitne ml diya?',
    en: 'Tell me again, how many ml did you give?',
  },
  question: {
    hi: 'इसका जवाब मैं नहीं दे सकती। नर्स से पूछिए।',
    roman: 'Iska jawab main nahi de sakti. Nurse se poochhiye.',
    en: 'I cannot answer that. Please ask the nurse.',
  },
  stopFeed: {
    hi: 'अभी खाना रोक दीजिए। ट्यूब बंद कीजिए। सिर ऊँचा रखिए। हॉस्पिटल को फ़ोन कीजिए।',
    roman: 'Abhi khana rok dijiye. Tube band kijiye. Sir uncha rakhiye. Hospital ko phone kijiye.',
    en: 'Stop the feed now. Close the tube. Keep the head raised. Call the hospital.',
  },
  stopTube: {
    hi: 'खाना मत दीजिए। ट्यूब अपनी जगह पर नहीं है। हॉस्पिटल को फ़ोन कीजिए।',
    roman: 'Khana mat dijiye. Tube apni jagah par nahi hai. Hospital ko phone kijiye.',
    en: 'Do not give the feed. The tube is not in its place. Call the hospital.',
  },
  stopGeneral: {
    hi: 'मरीज़ का सिर ऊँचा रखिए। हॉस्पिटल को फ़ोन कीजिए।',
    roman: 'Mareez ka sir uncha rakhiye. Hospital ko phone kijiye.',
    en: "Keep the patient's head raised. Call the hospital.",
  },
  record: {
    hi: 'इस हफ़्ते {n} बार खाना दिया, कुल {ml} एम एल। {k} बार रोकना पड़ा।',
    roman: 'Is hafte {n} baar khana diya, kul {ml} ml. {k} baar rokna pada.',
    en: 'This week: feeds given {n}, {ml} ml in total. Feeds stopped early: {k}.',
  },
  recordEmpty: {
    hi: 'इस हफ़्ते अभी कोई खाना नहीं लिखा है।',
    roman: 'Is hafte abhi koi khana nahi likha hai.',
    en: 'No feeds have been noted this week yet.',
  },
  turnDue: {
    hi: 'करवट बदलने का समय हो गया है।',
    roman: 'Karvat badalne ka samay ho gaya hai.',
    en: 'It is time to turn the patient.',
  },
  feedDue: {
    hi: 'खाना देने का समय हो गया है।',
    roman: 'Khana dene ka samay ho gaya hai.',
    en: 'It is time for the next feed.',
  },
};

// What she can say at each moment, shown small under the instruction.
// Keyed by what the app is waiting for (see expectOf in flow.js).
const YES_OR_NO = { say: ['हाँ', 'नहीं'], en: 'Say “haan” (yes) or “nahi” (no).' };

export const HINTS = {
  done: { say: ['हो गया', 'दोबारा', 'रुको'], en: 'Say “ho gaya” (done), “dobara” (repeat) or “ruko” (wait).' },
  confirm: YES_OR_NO,
  yesno: YES_OR_NO,
  confirmAmount: YES_OR_NO,
  amount: { say: ['दो सौ एम एल'], en: 'Say the amount, for example “do sau ml” (200 ml).' },
  paused: { say: ['आगे चलो'], en: 'Say “aage chalo” (go on).' },
};

// Shown through the whole feed, so she knows she can interrupt at any moment.
export const DANGER_HINT = {
  say: ['खाँसी', 'उल्टी'],
  hi: 'कुछ गड़बड़ लगे तो बस बोल दीजिए: “खाँसी”, “उल्टी”।',
  en: 'If anything looks wrong, just say it: “khaansi” (cough), “ulti” (vomit). The feed stops at once.',
};

/** Replace {name} placeholders in one string. Unknown names are left as they are. */
export function fill(template, vars = {}) {
  return String(template).replace(/\{(\w+)\}/g, (whole, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole,
  );
}

/** Return a script line with its placeholders filled in, in all three forms. */
export function line(source, vars = {}) {
  return {
    hi: fill(source.hi, vars),
    roman: fill(source.roman, vars),
    en: fill(source.en, vars),
  };
}
