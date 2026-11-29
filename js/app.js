// Aaram Se: the page.
//
// This file connects the pieces. It owns no rules of its own:
//   speech.js   hears and speaks
//   echo.js     tells the app's own voice from the caregiver's
//   intent.js   turns heard words into one label
//   flow.js     decides what happens next
//   script.js   holds every sentence the app can say
//   store.js    keeps the feed record in this browser
//
// Heard words -> label -> flow -> effects (say, save, show) -> screen.

import { STEPS, LINES, HINTS, DANGER_HINT, line } from './script.js';
import { classify, isStop, LABELS } from './intent.js';
import { initialState, reduce, expectOf, displayOf } from './flow.js';
import { createSpeech, estimateSpeakingMs } from './speech.js';
import { isEcho, afterEcho, lastSentence } from './echo.js';
import { createStore } from './store.js';

const SILENCE_MS = 60 * 1000; // after this long with no command, prompt once
const LOW_CONFIDENCE = 0.6; // below this, "ho gaya" is confirmed aloud first
const QUICK_AMOUNTS = [100, 150, 200, 250, 300];

// Phrases for the "no microphone" panel. They go through the same rules as speech.
const TEST_PHRASES = [
  { say: 'खाना देना है', label: 'Khana dena hai' },
  { say: 'हो गया', label: 'Ho gaya' },
  { say: 'ho gail', label: 'Ho gail (Bhojpuri)' },
  { say: 'feed done ho gaya', label: 'Feed done ho gaya (mixed)' },
  { say: 'हाँ', label: 'Haan' },
  { say: 'नहीं', label: 'Nahi' },
  { say: 'दोबारा', label: 'Dobara' },
  { say: 'रुको', label: 'Ruko' },
  { say: 'आगे चलो', label: 'Aage chalo' },
  { say: 'अभी नहीं हुआ', label: 'Abhi nahi hua' },
  { say: 'दो सौ एम एल', label: 'Do sau ml' },
  { say: 'dedh sau', label: 'Dedh sau (150)' },
  { say: '900 ml', label: '900 ml (too much)' },
  { say: 'दवाई भी दे दूँ?', label: 'Dawai bhi de doon?' },
  { say: 'खाँसी आ रही है', label: 'Khaansi aa rahi hai', kind: 'danger' },
  { say: 'cough aa raha hai', label: 'Cough aa raha hai (mixed)', kind: 'danger' },
  { say: 'आज मौसम बहुत अच्छा है और कल बारिश होगी', label: 'Television in the background', kind: 'noise' },
  { say: 'इस हफ़्ते का हाल बताओ', label: 'Is hafte ka haal batao' },
  { say: 'ठीक है', label: 'Theek hai' },
];

const MIC_NOTICES = {
  unsupported:
    'माइक बंद है। This browser cannot listen. Open this page in Google Chrome, or use the buttons on screen and the test panel.',
  insecure:
    'माइक बंद है। Browsers only allow the microphone on https or on localhost. Open the app at http://localhost:3000, or use the buttons on screen and the test panel.',
  'not-allowed':
    'माइक बंद है। The microphone is blocked. Allow it from the icon in the address bar and reload, or use the buttons on screen.',
  'service-not-allowed':
    'माइक बंद है। This browser does not allow speech recognition here. Open the page in Google Chrome, or use the buttons on screen.',
  'audio-capture': 'माइक बंद है। No microphone was found. Connect one, or use the buttons on screen.',
  network:
    'माइक बंद है। The speech service cannot be reached from this browser. Use Google Chrome with an internet connection, or use the buttons on screen.',
};

const $ = (id) => document.getElementById(id);

const els = {
  phone: $('phone'),
  status: $('status'),
  statusText: $('status-text'),
  startButton: $('start-button'),
  preview: $('preview'),
  homeHi: $('home-hi'),
  homeRoman: $('home-roman'),
  homeEn: $('home-en'),
  next: $('next'),
  scale: $('scale'),
  count: $('count'),
  lineHi: $('line-hi'),
  lineRoman: $('line-roman'),
  lineEn: $('line-en'),
  answers: $('answers'),
  hints: $('hints'),
  hintsWords: $('hints-words'),
  hintsEn: $('hints-en'),
  dangerHint: $('danger-hint'),
  dangerHi: $('danger-hi'),
  dangerEn: $('danger-en'),
  stopHi: $('stop-hi'),
  stopRoman: $('stop-roman'),
  stopEn: $('stop-en'),
  callButton: $('call-button'),
  callNumber: $('call-number'),
  stopBack: $('stop-back'),
  recordHi: $('record-hi'),
  recordRoman: $('record-roman'),
  recordEn: $('record-en'),
  feeds: $('feeds'),
  recordBack: $('record-back'),
  notice: $('notice'),
  saidRow: $('said-row'),
  saidHi: $('said-hi'),
  saidEn: $('said-en'),
  heardRow: $('heard-row'),
  heardText: $('heard-text'),
  heardMeaning: $('heard-meaning'),
  tester: $('tester'),
  typeForm: $('type-form'),
  typeInput: $('type-input'),
  chips: $('chips'),
  unsureToggle: $('unsure-toggle'),
  language: $('language'),
  dueTurn: $('due-turn'),
  resetData: $('reset-data'),
  factListening: $('fact-listening'),
  factSpeaking: $('fact-speaking'),
  factHelper: $('fact-helper'),
  factData: $('fact-data'),
};

const store = createStore();
store.seedOnce();

let state = initialState();
let config = { hospitalPhone: '108', llm: { enabled: false }, server: false };
let mic = { ok: true, reason: '' };
let armed = false; // the microphone has been switched on
let speakingNow = false;
let silenceTimer = null;
let spokenTimer = null;
let helperBusy = false;
let wakeLock = null;
let lastSaid = ''; // the words the app spoke most recently, to recognise its own voice

const speech = createSpeech({
  onHeard: (heard) => handleHeard(heard),
  onSpeaking: (value) => {
    speakingNow = value;
    renderStatus();
  },
  onMic: (info) => {
    mic = { ok: info.ok, reason: info.reason || '' };
    dispatch({ type: 'MIC', ok: info.ok });
    renderFacts();
  },
  onVoices: () => renderFacts(),
});

// ---------------------------------------------------------------------------
// From script references to words
// ---------------------------------------------------------------------------

function resolve(reference) {
  const source = reference.step !== undefined ? STEPS[reference.step] : LINES[reference.line];
  return line(source, reference.vars || {});
}

/** Say some lines and show them. With a tag, tell the flow when they have been said. */
function speak(parts, tag) {
  const lines = parts.map(resolve);
  const hi = lines.map((l) => l.hi).join(' ');
  lastSaid = hi;
  els.saidHi.textContent = hi;
  els.saidEn.textContent = lines.map((l) => l.en).join(' ');
  els.saidRow.hidden = false;

  clearTimeout(spokenTimer);
  const started = Date.now();
  const needed = estimateSpeakingMs(hi);
  const announce = () => {
    clearTimeout(spokenTimer);
    dispatch({ type: 'SPOKEN', tag });
  };
  // If the browser never reports the end of the sentence, move on anyway.
  if (tag) spokenTimer = setTimeout(announce, needed + 6000);

  speech.say(hi.replace(/["“”]/g, ''), {
    onEnd: (completed) => {
      if (!tag) return;
      // A device with no Hindi voice "finishes" at once without a sound. Keep the
      // words on screen for roughly as long as they would have taken to say.
      const shortest = completed ? needed * 0.6 : needed;
      clearTimeout(spokenTimer);
      spokenTimer = setTimeout(announce, Math.max(0, shortest - (Date.now() - started)));
    },
  });
}

// ---------------------------------------------------------------------------
// The loop: event -> flow -> effects -> screen
// ---------------------------------------------------------------------------

function dispatch(event) {
  const result = reduce(state, event, { now: new Date(), summary: store.summary() });
  state = result.state;
  for (const effect of result.effects) runEffect(effect);
  render();
}

function runEffect(effect) {
  switch (effect.type) {
    case 'say':
      speak(effect.parts, effect.tag);
      break;
    case 'log':
      store.add(effect.entry);
      break;
    case 'schedule':
      store.setSchedule({ feedAt: effect.feedAt, turnAt: effect.turnAt });
      break;
    case 'timer':
      clearTimeout(silenceTimer);
      if (effect.op === 'reset') silenceTimer = setTimeout(() => dispatch({ type: 'SILENCE' }), SILENCE_MS);
      break;
    case 'flash':
      if (effect.kind === 'ok') flashOk();
      break;
    default:
      break;
  }
}

function flashOk() {
  els.phone.classList.remove('flash-ok');
  void els.phone.offsetWidth; // restart the animation
  els.phone.classList.add('flash-ok');
  setTimeout(() => els.phone.classList.remove('flash-ok'), 700);
}

// ---------------------------------------------------------------------------
// Hearing
// ---------------------------------------------------------------------------

/**
 * One result from the recogniser, or one typed phrase from the test panel.
 *
 * Order matters here:
 *   1. A danger word acts at once: half-heard, low confidence, or while the app is talking.
 *   2. Anything that is the app's own voice coming back through the microphone is dropped.
 *   3. Only then is the phrase treated as something the caregiver said.
 */
function handleHeard({ final, alternatives, guarded = false, began = '', justSpoke = false }) {
  const expect = expectOf(state);
  if (expect === 'start' || alternatives.length === 0) return;

  const danger = alternatives.find((alt) => isStop(alt.text));
  if (danger) {
    showHeard(danger.text, 'STOP');
    dispatch({ type: 'HEARD', intent: { name: 'STOP' }, unsure: false, raw: danger.text });
    return;
  }
  if (!final) {
    // While the app talks, the half-heard words are mostly its own voice. Show nothing.
    if (!guarded && began !== 'speaking') showHeard(alternatives[0].text, null, 'listening');
    return;
  }

  // Whose voice was it? See echo.js.
  const best = alternatives[0].text;
  let candidates = alternatives;
  let onlyPause = guarded; // while the app talks, "ruko" is the only other word that gets through
  if (!guarded && (began || justSpoke) && lastSaid) {
    const rest = afterEcho(best, lastSaid);
    if (rest === '') return ignore(best, 'echo'); // the end of the app's own sentence, arriving late
    if (rest) {
      // A reply spoken straight after the app's sentence: keep only the reply.
      candidates = alternatives
        .map((alt) => ({ ...alt, text: afterEcho(alt.text, lastSaid) || '' }))
        .filter((alt) => alt.text);
    } else if (began === 'speaking') {
      onlyPause = true; // she spoke over the app; too mixed up to trust
    } else if (isEcho(best, lastSentence(lastSaid))) {
      return ignore(best, 'echo');
    }
    // Otherwise it is a quick reply, heard cleanly: carry on.
  }

  // Take the first alternative that means something. Accents often put the
  // right words second or third in the recogniser's list.
  let intent = { name: 'NOISE' };
  let index = 0;
  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = classify(candidates[i].text, { expect });
    if (candidate.name !== 'NOISE') {
      intent = candidate;
      index = i;
      break;
    }
  }
  const heard = candidates[index];

  if (onlyPause && intent.name !== 'PAUSE') {
    return ignore(best, isEcho(best, lastSaid) ? 'echo' : 'spoke-over');
  }

  const unsure = index > 0 || (heard.confidence > 0 && heard.confidence < LOW_CONFIDENCE);
  showHeard(heard.text, intent.name, unsure || intent.weak ? 'unsure' : '');

  if (intent.name === 'NOISE') askHelper(heard.text, expect);
  dispatch({ type: 'HEARD', intent, unsure, raw: heard.text });
  return undefined;
}

/**
 * Something was heard and deliberately not acted on.
 * The app's own voice is dropped quietly, so the "सुना" line keeps showing the
 * last thing SHE said. If she spoke over the app, she is told why nothing happened.
 */
function ignore(text, why) {
  els.heardRow.dataset.ignored = why; // read by the browser tests
  els.heardRow.dataset.ignoredText = text;
  if (why === 'spoke-over') showHeard(text, null, 'ignored');
  return undefined;
}

function showHeard(text, intentName, flag = '') {
  els.heardRow.hidden = false;
  if (flag !== 'ignored') delete els.heardRow.dataset.ignored;
  els.heardText.textContent = `“${text}”`;
  let meaning = '';
  if (flag === 'listening') meaning = '…';
  else if (flag === 'ignored') meaning = 'not acted on: the app was speaking. Please say it again.';
  else if (intentName) {
    meaning = `understood as: ${LABELS[intentName].en}`;
    if (flag === 'unsure') meaning += ', not sure';
    if (flag === 'helper') meaning += ' (AI helper)';
  }
  els.heardMeaning.textContent = meaning;
}

/** Feed a typed or tapped phrase through exactly the same path as speech. */
function simulate(text) {
  const phrase = String(text || '').trim();
  if (!phrase) return;
  if (state.screen === 'start') begin();
  handleHeard({
    final: true,
    alternatives: [{ text: phrase, confidence: els.unsureToggle.checked ? 0.4 : 0.95 }],
    guarded: false,
  });
}

/** A touch on an on-screen answer. Used when the voice has failed or there is no microphone. */
function answer(name, value) {
  dispatch({ type: 'HEARD', intent: { name, value }, unsure: false, raw: '(touch)' });
}

/**
 * Optional second opinion for phrases the word lists did not recognise.
 * Only runs when the server has an AI key. Its answer is never trusted to move
 * a step on by itself: "done" and "yes" from the helper are confirmed aloud.
 */
async function askHelper(text, expect) {
  if (!config.server || !config.llm || !config.llm.enabled || helperBusy) return;
  const at = { screen: state.screen, step: state.step, sub: state.sub };
  helperBusy = true;
  try {
    const response = await fetch('api/classify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, expect }),
    });
    if (!response.ok) return;
    const data = await response.json();
    if (!data || !LABELS[data.label] || data.label === 'NOISE') return;
    if (at.screen !== state.screen || at.step !== state.step || at.sub !== state.sub) return; // too late
    showHeard(text, data.label, 'helper');
    dispatch({
      type: 'HEARD',
      intent: { name: data.label, value: data.value, weak: data.label !== 'STOP' },
      unsure: false,
      raw: text,
    });
  } catch {
    // The helper is optional. The word lists have already answered.
  } finally {
    helperBusy = false;
  }
}

// ---------------------------------------------------------------------------
// Starting
// ---------------------------------------------------------------------------

/** The one touch: it lets the browser play sound and ask for the microphone. */
function begin() {
  if (state.screen !== 'start') return;

  let blocked = '';
  if (!speech.canListen) blocked = 'unsupported';
  else if (globalThis.isSecureContext === false) blocked = 'insecure';

  if (blocked) {
    mic = { ok: false, reason: blocked };
    dispatch({ type: 'MIC', ok: false });
  }
  dispatch({ type: 'START' });

  if (!blocked) {
    armed = true;
    speech.listen();
  }
  keepAwake();
  renderFacts();
}

async function keepAwake() {
  try {
    if (navigator.wakeLock && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch {
    wakeLock = null; // not allowed here; the app still works
  }
}

// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------

function setLines(hiEl, romanEl, enEl, reference) {
  const text = resolve(reference);
  hiEl.textContent = text.hi;
  romanEl.textContent = text.roman;
  enEl.textContent = text.en;
}

function render() {
  document.body.dataset.screen = state.screen;
  renderStatus();
  renderNotice();
  if (state.screen === 'home') renderHome();
  else if (state.screen === 'task') renderTask();
  else if (state.screen === 'stop') renderStop();
  else if (state.screen === 'record') renderRecord();
}

function renderStatus() {
  let mode = 'idle';
  let text = 'तैयार';
  if (state.screen !== 'start') {
    if (speakingNow) {
      mode = 'speaking';
      text = 'बोल रही हूँ';
    } else if (!mic.ok) {
      mode = 'blocked';
      text = 'माइक बंद';
    } else if (state.paused) {
      mode = 'paused';
      text = 'रुकी हूँ';
    } else if (armed) {
      mode = 'listening';
      text = 'सुन रही हूँ';
    }
  }
  els.status.dataset.mode = mode;
  els.statusText.textContent = text;
}

function renderNotice() {
  const show = !mic.ok && state.screen !== 'start';
  els.notice.hidden = !show;
  if (show) els.notice.textContent = MIC_NOTICES[mic.reason] || MIC_NOTICES['not-allowed'];
}

function clock(at) {
  return new Date(at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
}

function renderHome() {
  setLines(els.homeHi, els.homeRoman, els.homeEn, displayOf(state));
  const schedule = store.schedule();
  const parts = [];
  if (schedule && schedule.turnAt) parts.push(['करवट बदलनी है', clock(schedule.turnAt)]);
  if (schedule && schedule.feedAt) parts.push(['अगला खाना', clock(schedule.feedAt)]);
  els.next.replaceChildren();
  els.next.hidden = parts.length === 0;
  parts.forEach(([label, time], i) => {
    if (i > 0) els.next.append(document.createElement('br'));
    const strong = document.createElement('b');
    strong.textContent = time;
    els.next.append(`${label}: `, strong);
  });
}

function makeButton(hi, en, className, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `button ${className}`;
  const top = document.createElement('span');
  top.lang = 'hi';
  top.textContent = hi;
  button.append(top);
  if (en) {
    const small = document.createElement('span');
    small.className = 'button-en';
    small.lang = 'en';
    small.textContent = en;
    button.append(small);
  }
  button.addEventListener('click', onClick);
  return button;
}

/** On-screen answers. They appear only when the voice has failed or there is no microphone. */
function renderAnswers() {
  const box = els.answers;
  box.replaceChildren();
  const show = state.tapEnabled && state.sub !== 'final';
  box.hidden = !show;
  if (!show) return;

  if (state.paused) {
    box.append(makeButton('आगे चलो', 'Go on', 'button-primary', () => answer('RESUME')));
  } else if (state.sub === 'await' || state.sub === 'confirmDone') {
    box.append(makeButton('हो गया', 'Done. You can also touch anywhere.', 'button-primary', () => dispatch({ type: 'TAP' })));
  } else if (state.sub === 'yesno' || state.sub === 'confirmAmount') {
    const row = document.createElement('div');
    row.className = 'answers-row';
    row.append(
      makeButton('हाँ', 'Yes', 'button-primary', () => answer('YES')),
      makeButton('नहीं', 'No', 'button-ghost', () => answer('NO')),
    );
    box.append(row);
  } else if (state.sub === 'amount') {
    const row = document.createElement('div');
    row.className = 'amounts';
    QUICK_AMOUNTS.forEach((ml) => {
      row.append(makeButton(`${ml} ml`, '', 'button-amount', () => answer('AMOUNT', ml)));
    });
    box.append(row);
  }
}

/** The few words she can say right now, shown small under the instruction. */
function renderHints() {
  const hint = HINTS[expectOf(state)];
  els.hints.hidden = !hint;
  els.dangerHint.hidden = state.sub === 'final';
  if (!hint) return;
  els.hintsWords.replaceChildren();
  hint.say.forEach((words) => {
    const item = document.createElement('b');
    item.textContent = `“${words}”`;
    els.hintsWords.append(item, ' ');
  });
  els.hintsEn.textContent = hint.en;
}

function renderTask() {
  const items = els.scale.children;
  for (let i = 0; i < items.length; i += 1) {
    items[i].classList.toggle('is-done', i < state.step);
    items[i].classList.toggle('is-current', i === state.step);
    if (i === state.step) items[i].setAttribute('aria-current', 'step');
    else items[i].removeAttribute('aria-current');
  }
  els.scale.style.setProperty('--fill', `${((state.step + 0.5) / STEPS.length) * 100}%`);
  els.count.textContent = `${state.step + 1} / ${STEPS.length}  ${STEPS[state.step].short.hi}`;
  setLines(els.lineHi, els.lineRoman, els.lineEn, displayOf(state));
  els.lineHi.classList.toggle('is-long', els.lineHi.textContent.length > 48);
  renderHints();
  renderAnswers();
}

function renderStop() {
  setLines(els.stopHi, els.stopRoman, els.stopEn, displayOf(state));
  els.callButton.href = `tel:${config.hospitalPhone}`;
  els.callNumber.textContent = config.hospitalPhone;
}

function when(at) {
  try {
    return new Date(at).toLocaleString('hi-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return new Date(at).toLocaleString();
  }
}

function renderRecord() {
  setLines(els.recordHi, els.recordRoman, els.recordEn, displayOf(state));
  els.feeds.replaceChildren();
  store
    .entries()
    .slice(0, 12)
    .forEach((entry) => {
      const item = document.createElement('li');
      const time = document.createElement('span');
      time.className = 'feed-when';
      time.textContent = when(entry.at);
      const what = document.createElement('span');
      what.className = 'feed-what';
      if (entry.status === 'stopped') {
        item.classList.add('is-stopped');
        what.textContent = 'रोकना पड़ा';
      } else {
        what.textContent = `${entry.ml} ml`;
      }
      if (entry.sample) {
        const tag = document.createElement('span');
        tag.className = 'feed-tag';
        tag.lang = 'en';
        tag.textContent = 'sample';
        what.append(tag);
      }
      item.append(time, what);
      els.feeds.append(item);
    });
}

function renderFacts() {
  if (!speech.canListen) {
    els.factListening.textContent = 'Not available in this browser. Open the page in Google Chrome.';
  } else if (!mic.ok) {
    els.factListening.textContent = 'Microphone is off. The buttons on screen and this panel still work.';
  } else {
    els.factListening.textContent = `Your browser's speech recognition (${speech.language()}). In Chrome the sound goes to Google to be turned into text. No key.`;
  }

  if (!speech.canSpeak) els.factSpeaking.textContent = 'No speech output in this browser. The words are shown on screen.';
  else if (speech.hasHindiVoice()) els.factSpeaking.textContent = "Your browser's Hindi voice. No key.";
  else els.factSpeaking.textContent = 'No Hindi voice found on this device. The words are still shown on screen.';

  if (!config.server) els.factHelper.textContent = 'Off on this copy, which is plain files with no server. The app does not need it.';
  else if (config.llm && config.llm.enabled) els.factHelper.textContent = `On (${config.llm.model}). Only labels unclear phrases.`;
  else els.factHelper.textContent = 'Key not set. Optional: the app works fully without it.';

  els.factData.textContent = store.persistent
    ? 'The feed record is saved only in this browser. There are no accounts and no database.'
    : 'Storage is blocked here, so the feed record lasts only until this page is closed.';
}

// ---------------------------------------------------------------------------
// Reminders: say it once when a turn or a feed falls due while the app is open
// ---------------------------------------------------------------------------

function checkReminders() {
  if (state.screen !== 'home' || speakingNow) return;
  const schedule = store.schedule();
  if (!schedule) return;
  const now = Date.now();
  if (schedule.turnAt && now >= schedule.turnAt) {
    store.setSchedule({ ...schedule, turnAt: null });
    speak([{ line: 'turnDue' }]);
    renderHome();
  } else if (schedule.feedAt && now >= schedule.feedAt) {
    store.setSchedule({ ...schedule, feedAt: null });
    speak([{ line: 'feedDue' }]);
    renderHome();
  }
}

// ---------------------------------------------------------------------------
// Set up the page
// ---------------------------------------------------------------------------

function build() {
  STEPS.forEach((step, i) => {
    const preview = document.createElement('li');
    preview.dataset.n = String(i + 1);
    const hi = document.createElement('span');
    hi.className = 'preview-hi';
    hi.lang = 'hi';
    hi.textContent = step.short.hi;
    const en = document.createElement('span');
    en.className = 'preview-en';
    en.lang = 'en';
    en.textContent = step.short.en;
    preview.append(hi, en);
    els.preview.append(preview);

    const tick = document.createElement('li');
    tick.textContent = String(i + 1);
    tick.title = step.short.en;
    els.scale.append(tick);
  });

  els.dangerHi.textContent = DANGER_HINT.hi;
  els.dangerEn.textContent = DANGER_HINT.en;

  TEST_PHRASES.forEach((phrase) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.textContent = phrase.label;
    chip.title = phrase.say;
    if (phrase.kind) chip.dataset.kind = phrase.kind;
    chip.addEventListener('click', () => simulate(phrase.say));
    els.chips.append(chip);
  });
}

function listen() {
  els.startButton.addEventListener('click', begin);

  document.querySelectorAll('[data-say]').forEach((button) => {
    button.addEventListener('click', () => simulate(button.dataset.say));
  });

  els.stopBack.addEventListener('click', () => dispatch({ type: 'BACK' }));
  els.recordBack.addEventListener('click', () => dispatch({ type: 'BACK' }));

  // Once the voice has failed twice at a step, a touch anywhere counts as "ho gaya".
  els.phone.addEventListener('click', (event) => {
    if (state.screen !== 'task' || !state.tapEnabled) return;
    if (event.target.closest('button, a, input, select, summary')) return;
    dispatch({ type: 'TAP' });
  });

  els.typeForm.addEventListener('submit', (event) => {
    event.preventDefault();
    simulate(els.typeInput.value);
    els.typeInput.value = '';
  });

  els.language.addEventListener('change', () => {
    speech.setLanguage(els.language.value);
    renderFacts();
  });

  els.dueTurn.addEventListener('click', () => {
    if (state.screen === 'start') begin();
    const schedule = store.schedule() || { feedAt: null, turnAt: null };
    store.setSchedule({ ...schedule, turnAt: Date.now() - 1000 });
    checkReminders();
    render();
  });

  els.resetData.addEventListener('click', () => {
    store.reset();
    render();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && armed && !wakeLock) keepAwake();
    if (document.visibilityState !== 'visible') wakeLock = null;
  });

  setInterval(checkReminders, 15 * 1000);
}

async function loadConfig() {
  try {
    const response = await fetch('api/config', { headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error('no server');
    const data = await response.json();
    config = {
      hospitalPhone: String(data.hospitalPhone || '108'),
      llm: data.llm && typeof data.llm === 'object' ? data.llm : { enabled: false },
      server: data.static !== true, // the live link is plain files with no server behind it
    };
  } catch {
    config = { ...config, server: false }; // served as plain files: everything still works
  }
  renderFacts();
  render();
}

build();
listen();
render();
renderFacts();
loadConfig();
