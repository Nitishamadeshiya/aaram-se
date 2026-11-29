// The voice flow, as one pure function.
//
//   reduce(state, event, context) -> { state, effects }
//
// It never touches the microphone, the speaker, the screen or storage. It only
// decides what happens next and returns a list of effects for app.js to carry
// out. That keeps every rule of the flow in one place and lets tests walk a
// whole feed without a browser.
//
// The two rules everything else follows:
//   1. Never move to the next step on a guess.
//   2. A danger word stops the feed immediately, however unsure we are.

import { STEPS } from './script.js';
import { spokenTime } from './hindi-time.js';

export const MIN_ML = 50;
export const MAX_ML = 500;
export const FEED_GAP_MS = 3 * 60 * 60 * 1000; // next feed in 3 hours
export const TURN_GAP_MS = 2 * 60 * 60 * 1000; // turn the patient in 2 hours
export const UNMATCHED_BEFORE_PROMPT = 3; // phrases that match no command
export const PROMPTS_BEFORE_TAP = 2; // then a touch on the screen is accepted
export const FIRST_FEED_STEP = 3; // from here on, something is going down the tube

export function initialState() {
  return {
    screen: 'start', // start | home | task | stop | record
    step: -1, // index into STEPS while screen is 'task'
    sub: 'idle', // await | confirmDone | yesno | amount | confirmAmount | final | idle
    paused: false,
    pendingAmount: null, // ml waiting for a "haan"
    amountHint: null, // ml mentioned earlier together with "ho gaya"
    unmatched: 0, // phrases at this step that matched no command
    prompts: 0, // times the app has had to prompt at this step
    reminded: false, // "main sun rahi hoon" has been said at this step
    tapEnabled: false, // a touch anywhere counts as "ho gaya"
    noisy: false, // the voice has already failed once in this feed: keep the buttons, stop prompting
    micBlocked: false,
    stopKind: null, // feed | tube | general
    times: null, // spoken clock times for the last step
    summary: null, // the week's numbers, while the record is on screen
  };
}

/** What the app is waiting to hear. The classifier uses this to settle ambiguous phrases. */
export function expectOf(state) {
  if (state.screen !== 'task') return state.screen;
  if (state.paused) return 'paused';
  switch (state.sub) {
    case 'await':
      return 'done';
    case 'confirmDone':
      return 'confirm';
    default:
      return state.sub; // yesno | amount | confirmAmount | final
  }
}

/** The line that belongs on screen for a state, as a script reference. */
export function displayOf(state) {
  if (state.screen === 'home' || state.screen === 'start') return { line: 'welcome' };
  if (state.screen === 'record') {
    return state.summary && state.summary.n + state.summary.k > 0
      ? { line: 'record', vars: state.summary }
      : { line: 'recordEmpty' };
  }
  if (state.screen === 'stop') return { line: stopLine(state.stopKind) };
  if (state.paused) return { line: 'pause' };
  if (state.sub === 'confirmDone') return { line: 'unsure' };
  if (state.sub === 'confirmAmount') return { line: 'amountConfirm', vars: { n: state.pendingAmount } };
  if (state.sub === 'final') return { step: state.step, vars: state.times };
  return { step: state.step };
}

function stopLine(kind) {
  if (kind === 'tube') return 'stopTube';
  if (kind === 'feed') return 'stopFeed';
  return 'stopGeneral';
}

function inRange(ml) {
  return Number.isFinite(ml) && ml >= MIN_ML && ml <= MAX_ML;
}

/**
 * @param {object} state    from initialState() or a previous reduce()
 * @param {object} event    START | HEARD | SILENCE | TAP | SPOKEN | MIC | BACK
 * @param {object} [context] { now: Date, summary: {n, ml, k} }
 * @returns {{state: object, effects: object[]}}
 */
export function reduce(state, event, context = {}) {
  const now = context.now instanceof Date ? context.now : new Date();
  const effects = [];
  let s = { ...state };

  const say = (parts, extra = {}) => effects.push({ type: 'say', parts, ...extra });
  const timer = (op) => effects.push({ type: 'timer', op });

  // What to say again when asked to repeat, or when prompting.
  const currentParts = () => {
    if (s.sub === 'confirmDone') return [{ line: 'unsure' }];
    if (s.sub === 'confirmAmount') return [{ line: 'amountConfirm', vars: { n: s.pendingAmount } }];
    if (s.sub === 'final') return [{ step: s.step, vars: s.times }];
    return [{ step: s.step }];
  };

  const reminderParts = () => {
    if (s.sub === 'await') return [{ line: STEPS[s.step].remind || 'listening' }];
    if (s.sub === 'yesno') return [{ line: 'yesNo' }];
    return currentParts();
  };

  function enterStep(index, prefix = []) {
    const step = STEPS[index];
    s = {
      ...s,
      screen: 'task',
      step: index,
      paused: false,
      pendingAmount: null,
      unmatched: 0,
      prompts: 0,
      reminded: false,
      tapEnabled: s.micBlocked || s.noisy,
    };

    if (step.kind === 'final') {
      const feed = spokenTime(new Date(now.getTime() + FEED_GAP_MS));
      const turn = spokenTime(new Date(now.getTime() + TURN_GAP_MS));
      s.sub = 'final';
      s.times = {
        feedHi: feed.hi, feedRoman: feed.roman, feedEn: feed.en,
        turnHi: turn.hi, turnRoman: turn.roman, turnEn: turn.en,
      };
      effects.push({ type: 'schedule', feedAt: feed.at.getTime(), turnAt: turn.at.getTime() });
      say([...prefix, { step: index, vars: s.times }], { tag: 'final' });
      timer('clear');
      return;
    }

    if (step.kind === 'amount' && inRange(s.amountHint)) {
      // She already said the amount with "ho gaya", so go straight to confirming it.
      s.sub = 'confirmAmount';
      s.pendingAmount = s.amountHint;
      s.amountHint = null;
      say([...prefix, { line: 'amountConfirm', vars: { n: s.pendingAmount } }]);
    } else {
      s.sub = step.kind === 'done' ? 'await' : step.kind;
      say([...prefix, { step: index }]);
    }
    timer('reset');
  }

  function advance() {
    effects.push({ type: 'flash', kind: 'ok' });
    enterStep(s.step + 1, [{ line: 'ack' }]);
  }

  function goHome(parts) {
    s = {
      ...s,
      screen: 'home',
      step: -1,
      sub: 'idle',
      paused: false,
      pendingAmount: null,
      amountHint: null,
      tapEnabled: false,
      noisy: false,
      stopKind: null,
      summary: null,
    };
    if (parts) say(parts);
    timer('clear');
  }

  function goStop(kind, heard) {
    if (s.screen === 'task') {
      effects.push({
        type: 'log',
        entry: { at: now.getTime(), status: 'stopped', ml: null, step: s.step + 1, reason: kind, heard: heard || '' },
      });
    }
    s = {
      ...s,
      screen: 'stop',
      stopKind: kind,
      paused: false,
      sub: 'idle',
      pendingAmount: null,
      amountHint: null,
      tapEnabled: false,
    };
    say([{ line: stopLine(kind) }], { interrupt: true });
    timer('clear');
    effects.push({ type: 'flash', kind: 'stop' });
  }

  function showRecord() {
    const summary = context.summary || { n: 0, ml: 0, k: 0 };
    s = { ...s, screen: 'record', step: -1, sub: 'idle', summary };
    say([summary.n + summary.k > 0 ? { line: 'record', vars: summary } : { line: 'recordEmpty' }]);
    timer('clear');
  }

  // The voice is not getting through. Say so once per feed, and from then on
  // keep the on-screen answers up instead of asking again and again.
  function giveUpOnVoice(parts = []) {
    s.tapEnabled = true;
    s.noisy = true;
    say([...parts, { line: 'stuck' }]);
  }

  // The app had to ask. After two asks at one step, accept a touch on the screen.
  function ask(parts) {
    s.prompts += 1;
    if (s.prompts >= PROMPTS_BEFORE_TAP && !s.tapEnabled) giveUpOnVoice(parts);
    else say(parts);
    timer('reset');
  }

  // Three stray phrases in a row: someone is talking, but not to the app.
  function strayTalk() {
    s.unmatched = 0;
    if (s.noisy) return; // already said; repeating it over the television helps nobody
    if (!s.reminded) {
      s.reminded = true;
      s.prompts += 1;
      say(reminderParts());
      timer('reset');
      return;
    }
    if (!s.tapEnabled) {
      s.prompts += 1;
      if (s.prompts >= PROMPTS_BEFORE_TAP) giveUpOnVoice();
      timer('reset');
    }
  }

  // A minute with no command. Feeding is slow, so silence is normal: remind
  // her once at each step that the app is still there, then stay quiet.
  function quietTooLong() {
    if (s.reminded) return;
    s.reminded = true;
    say(reminderParts());
  }

  function noise() {
    s.unmatched += 1;
    if (s.unmatched >= UNMATCHED_BEFORE_PROMPT) strayTalk();
  }

  function takeAmount(ml) {
    if (!inRange(ml)) {
      s.sub = 'amount';
      s.pendingAmount = null;
      ask([{ line: 'amountRetry' }]);
      return;
    }
    s.sub = 'confirmAmount';
    s.pendingAmount = ml;
    say([{ line: 'amountConfirm', vars: { n: ml } }]);
    timer('reset');
  }

  function saveFeed() {
    effects.push({ type: 'log', entry: { at: now.getTime(), status: 'completed', ml: s.pendingAmount } });
    effects.push({ type: 'flash', kind: 'ok' });
    enterStep(s.step + 1, [{ line: 'saved' }]);
  }

  function heardInTask(intent, doubtful, raw) {
    const name = intent.name;

    if (s.sub === 'final') {
      if (name === 'REPEAT') say(currentParts(), { tag: 'final' });
      return;
    }

    if (s.paused) {
      if (name === 'RESUME' || name === 'REPEAT') {
        s.paused = false;
        say(currentParts());
        timer('reset');
        return;
      }
      if (name !== 'DONE') return; // stay paused and stay quiet
      s.paused = false; // "ho gaya" during a pause: carry on as normal below
    }

    if (name === 'PAUSE') {
      s.paused = true;
      say([{ line: 'pause' }]);
      timer('clear');
      return;
    }
    if (name === 'REPEAT') {
      say(currentParts());
      timer('reset');
      return;
    }
    if (name === 'QUESTION') {
      // The app never answers a medical question. It says so and repeats the step.
      say([{ line: 'question' }, ...currentParts()]);
      timer('reset');
      return;
    }
    if (name === 'NOT_YET') {
      if (s.sub === 'confirmDone') s.sub = 'await';
      say([{ line: 'notYet' }]);
      timer('reset');
      return;
    }

    switch (s.sub) {
      case 'await':
        if (name === 'DONE') {
          if (inRange(intent.amountHint)) s.amountHint = intent.amountHint;
          if (doubtful) {
            s.sub = 'confirmDone';
            ask([{ line: 'unsure' }]);
          } else {
            advance();
          }
        } else if (name === 'YES' || name === 'UNCLEAR') {
          ask([{ line: 'sayDone' }]); // "haan" alone is not "done"
        } else if (name === 'NO') {
          say([{ line: 'notYet' }]);
          timer('reset');
        } else {
          noise();
        }
        break;

      case 'confirmDone':
        if (name === 'YES' || name === 'DONE') advance();
        else if (name === 'NO') {
          s.sub = 'await';
          say([{ line: 'notYet' }]);
          timer('reset');
        } else if (name === 'UNCLEAR') ask([{ line: 'unsure' }]);
        else noise();
        break;

      case 'yesno':
        if (name === 'YES') {
          if (doubtful) ask([{ line: 'yesNo' }]);
          else advance();
        } else if (name === 'NO') {
          goStop('tube', raw); // the mark has moved: do not feed
        } else if (name === 'DONE' || name === 'UNCLEAR') {
          ask([{ line: 'yesNo' }]);
        } else {
          noise();
        }
        break;

      case 'amount':
        if (name === 'AMOUNT') takeAmount(intent.value);
        else if (name === 'DONE' || name === 'YES' || name === 'NO' || name === 'UNCLEAR') {
          ask([{ step: s.step }]);
        } else noise();
        break;

      case 'confirmAmount':
        if (name === 'YES' || name === 'DONE' || (name === 'AMOUNT' && intent.value === s.pendingAmount)) {
          saveFeed();
        } else if (name === 'AMOUNT') {
          takeAmount(intent.value);
        } else if (name === 'NO') {
          s.sub = 'amount';
          s.pendingAmount = null;
          say([{ step: s.step }]);
          timer('reset');
        } else if (name === 'UNCLEAR') {
          ask([{ line: 'amountConfirm', vars: { n: s.pendingAmount } }]);
        } else noise();
        break;

      default:
        break;
    }
  }

  function heard(intent, unsure, raw) {
    if (!intent || s.screen === 'start') return;
    const name = intent.name;
    const doubtful = unsure === true || intent.weak === true;

    // Rule 2: a danger word acts at once, from any screen, at any confidence.
    if (name === 'STOP') {
      if (s.screen !== 'stop') {
        goStop(s.screen === 'task' && s.step >= FIRST_FEED_STEP ? 'feed' : 'general', raw);
      }
      return;
    }

    if (s.screen === 'home') {
      if (name === 'START_FEED') {
        s.amountHint = null;
        enterStep(0, [{ line: 'startFeed' }]);
      } else if (name === 'RECORD') showRecord();
      else if (name === 'QUESTION') say([{ line: 'question' }]);
      return;
    }

    if (s.screen === 'record') {
      if (name === 'START_FEED') {
        s.amountHint = null;
        enterStep(0, [{ line: 'startFeed' }]);
      } else if (name === 'RECORD' || name === 'REPEAT') showRecord();
      else if (name === 'YES' || name === 'DONE' || name === 'RESUME') goHome([{ line: 'ack' }]);
      else if (name === 'QUESTION') say([{ line: 'question' }]);
      return;
    }

    if (s.screen === 'stop') {
      if (name === 'REPEAT') say([{ line: stopLine(s.stopKind) }], { interrupt: true });
      else if (name === 'YES' || name === 'DONE' || name === 'RESUME') goHome([{ line: 'ack' }]);
      return;
    }

    heardInTask(intent, doubtful, raw);
  }

  switch (event.type) {
    case 'START':
      if (s.screen === 'start') {
        goHome(s.micBlocked ? [{ line: 'welcome' }, { line: 'micBlocked' }] : [{ line: 'welcome' }]);
      }
      break;

    case 'HEARD':
      heard(event.intent, event.unsure, event.raw);
      break;

    case 'SILENCE':
      if (s.screen === 'task' && !s.paused && s.sub !== 'final') quietTooLong();
      break;

    case 'TAP':
      // A touch stands in for "ho gaya" only once the voice has failed, and never for an answer.
      if (s.screen === 'task' && s.tapEnabled && !s.paused && (s.sub === 'await' || s.sub === 'confirmDone')) {
        advance();
      }
      break;

    case 'SPOKEN':
      if (event.tag === 'final' && s.screen === 'task' && s.sub === 'final') goHome();
      break;

    case 'MIC':
      s.micBlocked = !event.ok;
      if (!event.ok) {
        if (s.screen === 'task' && s.sub !== 'final') s.tapEnabled = true;
        if (s.screen !== 'start') say([{ line: 'micBlocked' }]);
      }
      break;

    case 'BACK':
      if (s.screen === 'stop' || s.screen === 'record') goHome([{ line: 'welcome' }]);
      break;

    default:
      break;
  }

  return { state: s, effects };
}
