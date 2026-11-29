// Understanding what the caregiver said.
//
// Speech recognition gives us text. This file turns that text into exactly one
// label from a fixed list, using plain word lists. No AI model and no key is
// needed, so the same words always give the same answer.
//
// It matches by meaning, not exact words, across:
//   - Hindi in Devanagari, which is what Chrome returns for hi-IN ("हो गया")
//   - Hindi in Roman letters, for typed input and English-mode recognition ("ho gaya")
//   - regional forms heard in homes ("ho gail")
//   - English and mixed sentences ("feed done ho gaya", "cough aa raha hai")
//
// Labels: STOP, PAUSE, RESUME, REPEAT, RECORD, START_FEED, NOT_YET, AMOUNT,
//         DONE, YES, NO, UNCLEAR, QUESTION, NOISE

const DEVANAGARI_DIGITS = '०१२३४५६७८९';

/**
 * Bring text to one plain form so that spelling variants compare equal.
 * Lower-cases, converts Devanagari digits, drops the nukta dot, treats
 * chandrabindu and anusvara as the same nasal mark, and removes punctuation.
 */
export function norm(text) {
  let t = String(text ?? '').normalize('NFC').toLowerCase();
  t = t.replace(/[०-९]/g, (digit) => String(DEVANAGARI_DIGITS.indexOf(digit)));
  t = t.replace(/़/g, ''); // nukta: ज़ -> ज, ड़ -> ड, फ़ -> फ
  t = t.replace(/ँ/g, 'ं'); // chandrabindu -> anusvara: हाँ -> हां
  t = t.replace(/[\u200B-\u200D\uFEFF]/g, ''); // zero-width characters
  t = t.replace(/टयूब/g, 'ट्यूब'); // a common spelling of "tube"
  // The same word endings are written two ways: दिये / दिए, गये / गए, रुकिये / रुकिए.
  t = t.replace(/िये(?![\u0900-\u097F])/g, 'िए').replace(/इये(?![\u0900-\u097F])/g, 'इए');
  t = t.replace(/गये(?![\u0900-\u097F])/g, 'गए').replace(/गयी(?![\u0900-\u097F])/g, 'गई');
  t = t.replace(/[।॥,.!?;:'"“”‘’`()[\]{}<>\-–—_/\\|…+=]+/g, ' ');
  t = t.replace(/(\d)(?=[^\d\s])/g, '$1 '); // "200ml" -> "200 ml"
  return t.replace(/\s+/g, ' ').trim();
}

/** Turn a list of phrases into token lists. A token ending in * matches a word start. */
function compile(phrases) {
  return phrases.map((phrase) => norm(phrase).split(' ').filter(Boolean));
}

function tokenMatches(token, pattern) {
  if (pattern.endsWith('*')) return token.startsWith(pattern.slice(0, -1));
  return token === pattern;
}

/** True when the pattern tokens appear next to each other, in order, in tokens. */
function containsSequence(tokens, pattern) {
  if (pattern.length === 0) return false;
  for (let start = 0; start + pattern.length <= tokens.length; start += 1) {
    let all = true;
    for (let offset = 0; offset < pattern.length; offset += 1) {
      if (!tokenMatches(tokens[start + offset], pattern[offset])) {
        all = false;
        break;
      }
    }
    if (all) return true;
  }
  return false;
}

function hasAny(tokens, patterns) {
  return patterns.some((pattern) => containsSequence(tokens, pattern));
}

function hasWord(tokens, words) {
  return tokens.some((token) => words.has(token));
}

function wordSet(words) {
  return new Set(words.map((word) => norm(word)));
}

// ---------------------------------------------------------------------------
// Word lists
// ---------------------------------------------------------------------------

// Danger signs. Any of these stops the feed at once.
const STOP = compile([
  // coughing
  'khaans*', 'khans*', 'khasi', 'khaasi', 'खांस*', 'खासी', 'cough*', 'कफ', 'कॉफ',
  // vomiting
  'ulti', 'ulati', 'ultee', 'ultiyan', 'उल्टी', 'उलटी', 'उल्टियां', 'vomit*', 'वोमिट*', 'वॉमिट*',
  // breathing
  'saans nahi', 'saans nahin', 'sans nahi', 'saans ruk*', 'saans phool*', 'saans fool*',
  'saans atak*', 'saans lene mein', 'saans mein dikkat', 'saans ki dikkat', 'saans ki takleef',
  'सांस नहीं', 'सांस नही', 'सांस रुक*', 'सांस फूल*', 'सांस अटक*', 'सांस लेने में',
  'सांस में दिक्कत', 'सांस की दिक्कत', 'सांस की तकलीफ',
  'dam ghut*', 'दम घुट*', "can't breathe", 'cannot breathe', 'can not breathe', 'not breathing',
  'breathless*', 'trouble breathing', 'breathing trouble', 'breathing problem',
  'difficulty breathing',
  // choking
  'chok*', 'चोक*', 'gala ghut*', 'गला घुट*', 'atak gaya', 'atak gayi', 'atak raha',
  'अटक गया', 'अटक गई', 'अटक गयी', 'अटक रहा', 'gale mein atak*', 'गले में अटक*',
  // the tube has moved or come out
  'tube nikal*', 'tube bahar', 'tube hil*', 'tube khisak*', 'tube out', 'tube came out',
  'tube moved', 'tube has moved', 'ट्यूब निकल*', 'ट्यूब बाहर', 'ट्यूब हिल*', 'ट्यूब खिसक*',
  'nali nikal*', 'नली निकल*', 'pipe nikal*', 'पाइप निकल*', 'nishaan hil*', 'nishan hil*',
  'निशान हिल*',
  // feed coming back
  'khana bahar', 'खाना बाहर', 'khana wapas', 'खाना वापस', 'naak se nikal*', 'नाक से निकल*',
  'muh se nikal*', 'munh se nikal*', 'मुंह से निकल*',
  // other red flags
  'neela pad*', 'नीला पड*', 'turning blue', 'behosh', 'बेहोश', 'unconscious', 'khoon', 'खून',
  'blood', 'bleeding', 'emergency', 'इमरजेंसी', 'bachao', 'बचाओ', 'help me',
]);

const PAUSE = compile([
  'ruko', 'ruk', 'rukiye', 'rukna', 'rukho', 'रुको', 'रुक', 'रुकिए', 'रुकिये', 'रुकना', 'रूको',
  'thehro', 'thahro', 'thehriye', 'ठहरो', 'ठहरिए', 'ek minute', 'ek minat', 'ek min', 'एक मिनट',
  'one minute', 'just a minute', 'wait', 'वेट', 'hold on', 'pause', 'पॉज', 'stop', 'स्टॉप',
  'roko', 'rokiye', 'रोको', 'रोकिए',
]);

const RESUME = compile([
  'aage', 'आगे', 'chalo', 'चलो', 'chaliye', 'चलिए', 'continue', 'कंटिन्यू', 'resume',
  'shuru karo', 'शुरू करो', 'go on', 'go ahead', 'carry on', 'wapas', 'वापस', 'back',
]);

const REPEAT = compile([
  'dobara', 'dubara', 'doobara', 'दोबारा', 'दुबारा', 'ek baar aur', 'ek bar aur', 'एक बार और',
  'ek baar phir', 'एक बार फिर', 'repeat', 'रिपीट', 'again', 'once more', 'kya bola', 'kya kaha',
  'kya boli', 'kya bole', 'क्या बोला', 'क्या कहा', 'क्या बोली', 'क्या बोले',
  'samajh nahi aaya', 'samajh nahin aaya', 'समझ नहीं आया', 'समझ नही आया',
  'sunai nahi diya', 'सुनाई नहीं दिया', 'suna nahi', 'सुना नहीं', 'say again', 'say that again',
]);

// "phir se" also means "again" inside a normal sentence ("phir se paani daal diya"),
// so it only counts as a request to repeat when the sentence is not also a "done".
const REPEAT_WEAK = compile(['phir se', 'fir se', 'फिर से']);

const RECORD = compile([
  'hafte ka haal', 'हफ्ते का हाल', 'hafte ka hisaab', 'हफ्ते का हिसाब', 'is hafte', 'इस हफ्ते',
  'haal batao', 'हाल बताओ', 'haal bataiye', 'हाल बताइए', 'hisaab batao', 'हिसाब बताओ',
  'record', 'रिकॉर्ड', 'rikord', 'kitni baar khana', 'कितनी बार खाना', 'this week', 'weekly',
  'report', 'रिपोर्ट',
]);

const START_FEED = compile([
  'khana dena', 'खाना देना', 'khana dene', 'खाना देने', 'khana khilana', 'खाना खिलाना',
  'khana khilane', 'खाना खिलाने', 'khana shuru', 'खाना शुरू', 'feed dena', 'feed dene',
  'feed karna', 'feed karni', 'फीड देना', 'फीड देनी', 'फीड करना', 'फीड करनी', 'feeding',
  'फीडिंग', 'start feed*', 'start the feed*', 'tube se khana', 'ट्यूब से खाना', 'give feed',
  'give the feed', 'feed him', 'feed her', 'feed the patient', 'time to feed',
]);

const NOT_YET = compile([
  'abhi nahi', 'abhi nahin', 'अभी नहीं', 'अभी नही', 'nahi hua', 'nahin hua', 'नहीं हुआ',
  'नही हुआ', 'nahi ho paya', 'नहीं हो पाया', 'ho raha hai', 'हो रहा है', 'kar rahi hoon',
  'कर रही हूं', 'kar raha hoon', 'कर रहा हूं', 'not yet', 'not done', 'still doing',
]);

const DONE = compile([
  'ho gaya', 'ho gya', 'hogaya', 'hogya', 'ho gayi', 'ho gai', 'ho gaye', 'ho gail', 'ho gayil',
  'हो गया', 'हो गयी', 'हो गई', 'हो गए', 'हो गये', 'हो गइल', 'होगया', 'ho chuka', 'हो चुका',
  'kar diya', 'kar diye', 'kar di', 'कर दिया', 'कर दिए', 'कर दी', 'kar liya', 'kar liye',
  'कर लिया', 'कर लिए', 'de diya', 'दे दिया', 'dho liya', 'dho liye', 'धो लिया', 'धो लिए',
  'laga diya', 'laga diye', 'लगा दिया', 'लगा दिए', 'daal diya', 'dal diya', 'डाल दिया',
  'baitha diya', 'बैठा दिया', 'done', 'डन', 'finished', 'complete', 'completed',
]);

// Answers. "Strong" words count anywhere in a short reply; "weak" ones ("ji", "ok",
// "na") are so common in ordinary talk that they only count in a very short reply.
const YES_STRONG = compile([
  'haan', 'han', 'haa', 'हां', 'yes', 'यस', 'yeah', 'yep', 'sahi', 'सही', 'bilkul', 'बिलकुल',
  'बिल्कुल', 'theek hai', 'thik hai', 'ठीक है', 'ठिक है', 'jagah par hai', 'जगह पर है',
  'likh lo', 'लिख लो', 'likh lijiye', 'लिख लीजिए', 'correct',
]);
const YES_WEAK = compile(['ji', 'जी', 'ok', 'okay', 'ओके', 'right', 'theek', 'thik', 'ठीक']);

const NO_STRONG = compile([
  'nahi', 'nahin', 'नहीं', 'नही', 'galat', 'गलत', 'wrong', 'mat likho', 'मत लिखो',
]);
const NO_WEAK = compile(['na', 'ना', 'no', 'नो', 'nai']);

const QUESTION_WORDS = wordSet([
  'kya', 'क्या', 'kaise', 'कैसे', 'kitna', 'kitni', 'kitne', 'कितना', 'कितनी', 'कितने', 'kab',
  'कब', 'kyon', 'kyun', 'kyu', 'क्यों', 'kaun', 'कौन', 'kahan', 'कहां', 'what', 'how', 'when',
  'why', 'which', 'should', 'can', 'doon', 'dun', 'दूं', 'karun', 'karu', 'karoon', 'करूं',
  'sakti', 'sakta', 'सकती', 'सकता', 'chahiye', 'चाहिए',
]);

const CARE_WORDS = wordSet([
  'dawai', 'dava', 'dawa', 'दवाई', 'दवा', 'goli', 'गोली', 'medicine', 'paani', 'pani', 'पानी',
  'water', 'khana', 'खाना', 'doodh', 'दूध', 'milk', 'tube', 'ट्यूब', 'syringe', 'सिरिंज',
  'karvat', 'करवट', 'doctor', 'डॉक्टर', 'nurse', 'नर्स', 'dard', 'दर्द', 'pain', 'bukhar',
  'बुखार', 'fever', 'feed', 'फीड', 'ml',
]);

// ---------------------------------------------------------------------------
// Amounts: "do sau ml", "dedh sau", "ढाई सौ", "200", "two hundred", "one fifty"
// ---------------------------------------------------------------------------

function numberMap(entries) {
  return new Map(Object.entries(entries).map(([word, value]) => [norm(word), value]));
}

const UNITS = numberMap({
  ek: 1, one: 1, 'एक': 1,
  do: 2, two: 2, 'दो': 2,
  teen: 3, tin: 3, three: 3, 'तीन': 3,
  char: 4, chaar: 4, four: 4, 'चार': 4,
  paanch: 5, panch: 5, five: 5, 'पाँच': 5,
});

const ENGLISH_UNITS = numberMap({ one: 1, two: 2, three: 3, four: 4 });

const TENS = numberMap({
  das: 10, ten: 10, 'दस': 10,
  bees: 20, bis: 20, twenty: 20, 'बीस': 20,
  pachees: 25, pachis: 25, pacchis: 25, 'पच्चीस': 25,
  tees: 30, tis: 30, thirty: 30, 'तीस': 30,
  chalis: 40, chaalis: 40, forty: 40, 'चालीस': 40,
  pachas: 50, pachaas: 50, fifty: 50, 'पचास': 50,
  saath: 60, sixty: 60, 'साठ': 60,
  sattar: 70, seventy: 70, 'सत्तर': 70,
  pachhattar: 75, pachattar: 75, 'पचहत्तर': 75,
  assi: 80, eighty: 80, 'अस्सी': 80,
  nabbe: 90, ninety: 90, 'नब्बे': 90,
});

const HUNDRED = wordSet(['sau', 'sou', 'hundred', 'सौ']);
const ONE_AND_HALF = wordSet(['dedh', 'derh', 'डेढ़']); // dedh sau = 150
const TWO_AND_HALF = wordSet(['dhai', 'adhai', 'ढाई', 'अढ़ाई']); // dhai sau = 250
const QUARTER_MORE = wordSet(['sawa', 'sava', 'सवा']); // sawa do sau = 225
const QUARTER_LESS = wordSet(['paune', 'पौने']); // paune do sau = 175
const HALF_MORE = wordSet(['saadhe', 'sadhe', 'साढ़े']); // saadhe teen sau = 350
const JOINERS = wordSet(['aur', 'and', 'और']);
const ML_WORDS = wordSet([
  'ml', 'mili', 'milli', 'millilitre', 'milliliter', 'millilitres', 'milliliters', 'एमएल',
  'मिली', 'मिलीलीटर', 'cc', 'सीसी',
]);
const ML_SPELLED = compile(['एम एल', 'em el', 'm l']);

function tensAfter(tokens, index) {
  let at = index;
  if (JOINERS.has(tokens[at])) at += 1;
  return TENS.has(tokens[at]) ? TENS.get(tokens[at]) : 0;
}

/**
 * Find an amount in a list of tokens.
 * Returns { value, hasUnit, tensOnly } or null when no number is present.
 * tensOnly marks a bare "pachas" or "assi", which only counts when an amount was asked for.
 */
export function parseAmount(tokens) {
  let value = null;
  let tensOnly = false;

  for (let i = 0; i < tokens.length && value === null; i += 1) {
    const token = tokens[i];
    const next = tokens[i + 1];
    const afterNext = tokens[i + 2];

    if (/^\d{2,4}$/.test(token)) {
      value = Number(token);
    } else if (/^[1-5]$/.test(token) && HUNDRED.has(next)) {
      value = Number(token) * 100 + tensAfter(tokens, i + 2); // "2 सौ", as some recognisers write it
    } else if (ONE_AND_HALF.has(token) && HUNDRED.has(next)) {
      value = 150;
    } else if (TWO_AND_HALF.has(token) && HUNDRED.has(next)) {
      value = 250;
    } else if (QUARTER_MORE.has(token) && HUNDRED.has(next)) {
      value = 125;
    } else if (QUARTER_MORE.has(token) && UNITS.has(next) && HUNDRED.has(afterNext)) {
      value = UNITS.get(next) * 100 + 25;
    } else if (QUARTER_LESS.has(token) && UNITS.has(next) && HUNDRED.has(afterNext)) {
      value = UNITS.get(next) * 100 - 25;
    } else if (HALF_MORE.has(token) && UNITS.has(next) && HUNDRED.has(afterNext)) {
      value = UNITS.get(next) * 100 + 50;
    } else if (UNITS.has(token) && HUNDRED.has(next)) {
      value = UNITS.get(token) * 100 + tensAfter(tokens, i + 2);
    } else if (HUNDRED.has(token)) {
      value = 100 + tensAfter(tokens, i + 1);
    } else if (ENGLISH_UNITS.has(token) && next === 'fifty') {
      value = ENGLISH_UNITS.get(token) * 100 + 50;
    } else if (TENS.has(token) && TENS.get(token) >= 50) {
      value = TENS.get(token);
      tensOnly = true;
    }
  }

  if (value === null) return null;
  const hasUnit = hasWord(tokens, ML_WORDS) || hasAny(tokens, ML_SPELLED);
  return { value, hasUnit, tensOnly };
}

// ---------------------------------------------------------------------------
// The classifier
// ---------------------------------------------------------------------------

// A real reply is short. A long sentence that happens to contain "ho gaya" or
// "haan" is far more likely to be the television or someone else talking.
const MAX_ANSWER_WORDS = 5;
const MAX_DONE_WORDS = 6;

/**
 * Label one heard phrase.
 * `expect` says what the app is waiting for, which settles the few phrases that
 * mean different things at different moments (a bare number, for example).
 *
 * The result may carry:
 *   value       the number of ml, for AMOUNT
 *   weak        true when the match is doubtful and should be confirmed aloud
 *   amountHint  a number of ml mentioned together with "done"
 *
 * @param {string} text  what was heard
 * @param {{expect?: string}} [context]
 * @returns {{name: string, value?: number, weak?: boolean, amountHint?: number}}
 */
export function classify(text, { expect = 'done' } = {}) {
  const tokens = norm(text).split(' ').filter(Boolean);
  if (tokens.length === 0) return { name: 'NOISE' };

  // Danger first. Nothing else is allowed to hide a stop word.
  if (hasAny(tokens, STOP)) return { name: 'STOP' };
  if (hasAny(tokens, PAUSE)) return { name: 'PAUSE' };
  if (hasAny(tokens, NOT_YET)) return { name: 'NOT_YET' };

  const done = hasAny(tokens, DONE);
  const amountExpected = expect === 'amount' || expect === 'confirmAmount';
  const atRest = expect === 'home' || expect === 'record';
  const amount = parseAmount(tokens);

  if (hasAny(tokens, REPEAT)) {
    // "dobara ho gaya" could be either, so ask instead of guessing.
    return done ? { name: 'DONE', weak: true } : { name: 'REPEAT' };
  }
  if (!done && hasAny(tokens, REPEAT_WEAK)) return { name: 'REPEAT' };
  if (hasAny(tokens, RECORD)) return { name: 'RECORD' };
  if (hasAny(tokens, START_FEED) && (atRest || !done)) return { name: 'START_FEED' };

  if (amount && amountExpected) return { name: 'AMOUNT', value: amount.value };
  if (amount && amount.hasUnit && !done) return { name: 'AMOUNT', value: amount.value };

  const short = tokens.length <= MAX_ANSWER_WORDS;
  const yes = hasAny(tokens, YES_STRONG) || (tokens.length <= 3 && hasAny(tokens, YES_WEAK));
  const no = hasAny(tokens, NO_STRONG) || (tokens.length <= 3 && hasAny(tokens, NO_WEAK));

  if (done) {
    if (no) return { name: 'UNCLEAR' }; // "ho gaya nahi", "nahi, ho gaya"
    const result = { name: 'DONE' };
    if (tokens.length > MAX_DONE_WORDS || hasWord(tokens, QUESTION_WORDS)) result.weak = true;
    if (amount && amount.hasUnit) result.amountHint = amount.value;
    return result;
  }

  if (short && yes && no) return { name: 'UNCLEAR' };
  if (short && yes) return { name: 'YES' };
  if (short && no) return { name: 'NO' };

  if (tokens.length <= 3 && hasAny(tokens, RESUME)) return { name: 'RESUME' };
  if (hasWord(tokens, QUESTION_WORDS) && hasWord(tokens, CARE_WORDS)) return { name: 'QUESTION' };
  return { name: 'NOISE' };
}

/** Quick check used while the app itself is talking: only stop words may interrupt. */
export function isStop(text) {
  return hasAny(norm(text).split(' ').filter(Boolean), STOP);
}

/** Short Hindi and English names for each label, shown on screen as "समझा". */
export const LABELS = {
  STOP: { hi: 'ख़तरा', en: 'danger word' },
  PAUSE: { hi: 'रुकना', en: 'pause' },
  RESUME: { hi: 'आगे चलना', en: 'go on' },
  REPEAT: { hi: 'दोबारा', en: 'repeat' },
  RECORD: { hi: 'हफ़्ते का हाल', en: 'record' },
  START_FEED: { hi: 'खाना देना', en: 'start feeding' },
  NOT_YET: { hi: 'अभी नहीं', en: 'not yet' },
  AMOUNT: { hi: 'मात्रा', en: 'amount' },
  DONE: { hi: 'हो गया', en: 'done' },
  YES: { hi: 'हाँ', en: 'yes' },
  NO: { hi: 'नहीं', en: 'no' },
  UNCLEAR: { hi: 'साफ़ नहीं', en: 'unclear' },
  QUESTION: { hi: 'सवाल', en: 'question' },
  NOISE: { hi: 'कोई आदेश नहीं', en: 'no command' },
};
