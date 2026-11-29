// Tests for the voice flow. Each one walks the flow with events, the way the
// page does, and checks what the app would say and save. No browser needed.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialState, reduce, expectOf, displayOf } from '../public/js/flow.js';
import { classify } from '../public/js/intent.js';

const NOW = new Date(2026, 10, 29, 14, 10); // 29 Nov 2026, 2:10 pm

/** A tiny driver: keeps the state, collects everything said and saved. */
function session() {
  let state = initialState();
  const said = [];
  const logged = [];
  let last = [];

  function send(event) {
    const result = reduce(state, event, { now: NOW, summary: { n: 5, ml: 1000, k: 1 } });
    state = result.state;
    last = result.effects;
    for (const effect of result.effects) {
      if (effect.type === 'say') said.push(effect.parts.map((part) => part.line || `step${part.step + 1}`).join('+'));
      if (effect.type === 'log') logged.push(effect.entry);
    }
    return result;
  }

  return {
    send,
    /** Say a phrase: it is classified exactly as the page would classify it. */
    hear(text, { unsure = false } = {}) {
      return send({ type: 'HEARD', intent: classify(text, { expect: expectOf(state) }), unsure, raw: text });
    },
    get state() {
      return state;
    },
    said,
    logged,
    lastSaid: () => said[said.length - 1],
    lastEffects: () => last,
  };
}

function startedFeed() {
  const s = session();
  s.send({ type: 'START' });
  s.hear('khana dena hai');
  return s;
}

test('nothing happens before the start touch', () => {
  const s = session();
  s.hear('khana dena hai');
  assert.equal(s.state.screen, 'start');
  assert.equal(s.said.length, 0);
});

test('a whole feed, start to finish, by voice', () => {
  const s = session();
  s.send({ type: 'START' });
  assert.equal(s.state.screen, 'home');
  assert.equal(s.lastSaid(), 'welcome');

  s.hear('खाना देना है');
  assert.equal(s.state.screen, 'task');
  assert.equal(s.state.step, 0);
  assert.equal(s.lastSaid(), 'startFeed+step1');

  s.hear('हो गया'); // hands washed
  assert.equal(s.lastSaid(), 'ack+step2');
  s.hear('laga diye'); // pillows
  assert.equal(s.lastSaid(), 'ack+step3');
  assert.equal(expectOf(s.state), 'yesno');
  s.hear('haan'); // the mark is in place
  assert.equal(s.lastSaid(), 'ack+step4');
  s.hear('paani daal diya');
  assert.equal(s.lastSaid(), 'ack+step5');
  s.hear('ho gail'); // Bhojpuri
  assert.equal(s.lastSaid(), 'ack+step6');
  s.hear('done');
  assert.equal(s.lastSaid(), 'ack+step7');
  assert.equal(expectOf(s.state), 'amount');

  s.hear('do sau ml');
  assert.equal(s.lastSaid(), 'amountConfirm');
  assert.equal(s.state.pendingAmount, 200);
  assert.equal(s.logged.length, 0, 'nothing is saved before she confirms');

  s.hear('haan');
  assert.deepEqual(s.logged, [{ at: NOW.getTime(), status: 'completed', ml: 200 }]);
  assert.equal(s.lastSaid(), 'saved+step8');
  assert.equal(s.state.sub, 'final');

  // 2:10 pm + 3 hours is 5:10, spoken as 5 o'clock; the turn is at 4.
  assert.equal(s.state.times.feedRoman, 'shaam paanch');
  assert.equal(s.state.times.turnRoman, 'shaam chaar');
  const schedule = s.lastEffects().find((effect) => effect.type === 'schedule');
  assert.equal(new Date(schedule.feedAt).getHours(), 17);
  assert.equal(new Date(schedule.turnAt).getHours(), 16);

  s.send({ type: 'SPOKEN', tag: 'final' });
  assert.equal(s.state.screen, 'home');
});

test('rule 1: it never moves on without a clear "ho gaya"', () => {
  const s = startedFeed();
  for (const phrase of ['haan', 'theek hai', 'aaj mausam achha hai', 'nahi', 'abhi nahi hua', 'sharma ji aa gaye']) {
    s.hear(phrase);
    assert.equal(s.state.step, 0, `"${phrase}" must not advance the step`);
  }
  s.send({ type: 'SILENCE' });
  s.send({ type: 'SILENCE' });
  assert.equal(s.state.step, 0, 'silence must not advance the step');
});

test('a touch counts as "ho gaya" only after the voice has failed', () => {
  const s = startedFeed();
  s.send({ type: 'TAP' });
  assert.equal(s.state.step, 0, 'a touch does nothing while the voice is working');
  const noise = 'aaj mausam bahut achha hai aur kal baarish hogi';
  for (let i = 0; i < 6; i += 1) s.hear(noise);
  assert.equal(s.lastSaid(), 'stuck');
  assert.equal(s.state.step, 0);
  s.send({ type: 'TAP' });
  assert.equal(s.state.step, 1);
});

test('rule 2: a danger word stops the feed at once, from any step', () => {
  for (let steps = 0; steps < 6; steps += 1) {
    const s = startedFeed();
    for (let i = 0; i < steps; i += 1) s.hear(i === 2 ? 'haan' : 'ho gaya');
    assert.equal(s.state.step, steps);
    s.hear('खाँसी आ रही है');
    assert.equal(s.state.screen, 'stop', `stop at step ${steps + 1}`);
    assert.equal(s.logged[0].status, 'stopped');
    assert.equal(s.logged[0].step, steps + 1);
    const stop = s.lastEffects().find((effect) => effect.type === 'say');
    assert.equal(stop.interrupt, true, 'the stop line cuts off whatever was being said');
  }
});

test('the stop line matches the moment', () => {
  const early = startedFeed();
  early.hear('saans nahi aa rahi'); // before anything has gone down the tube
  assert.equal(early.lastSaid(), 'stopGeneral');

  const feeding = startedFeed();
  ['ho gaya', 'ho gaya', 'haan', 'ho gaya'].forEach((phrase) => feeding.hear(phrase));
  feeding.hear('cough aa raha hai');
  assert.equal(feeding.lastSaid(), 'stopFeed');
  assert.equal(displayOf(feeding.state).line, 'stopFeed');
});

test('a danger word is acted on even when recognition is unsure', () => {
  const s = startedFeed();
  s.hear('ulti', { unsure: true });
  assert.equal(s.state.screen, 'stop');
});

test('"nahi" at the tube-mark check stops before any feed is given', () => {
  const s = startedFeed();
  s.hear('ho gaya');
  s.hear('ho gaya');
  s.hear('nahi');
  assert.equal(s.state.screen, 'stop');
  assert.equal(s.state.stopKind, 'tube');
  assert.equal(s.lastSaid(), 'stopTube');
});

test('an unsure "haan" at the tube-mark check is asked again', () => {
  const s = startedFeed();
  s.hear('ho gaya');
  s.hear('ho gaya');
  s.hear('haan', { unsure: true });
  assert.equal(s.state.step, 2);
  assert.equal(s.lastSaid(), 'yesNo');
  s.hear('haan');
  assert.equal(s.state.step, 3);
});

test('a low-confidence "ho gaya" is confirmed aloud first', () => {
  const s = startedFeed();
  s.hear('ho gaya', { unsure: true });
  assert.equal(s.state.step, 0);
  assert.equal(s.state.sub, 'confirmDone');
  assert.equal(s.lastSaid(), 'unsure');
  s.hear('haan');
  assert.equal(s.state.step, 1);
});

test('saying "nahi" to the confirmation keeps her on the step', () => {
  const s = startedFeed();
  s.hear('ho gaya', { unsure: true });
  s.hear('nahi');
  assert.equal(s.state.step, 0);
  assert.equal(s.state.sub, 'await');
  assert.equal(s.lastSaid(), 'notYet');
});

test('repeat, pause and resume', () => {
  const s = startedFeed();
  s.hear('dobara');
  assert.equal(s.lastSaid(), 'step1');

  s.hear('ruko');
  assert.equal(s.state.paused, true);
  assert.equal(s.lastSaid(), 'pause');
  assert.equal(expectOf(s.state), 'paused');

  const before = s.said.length;
  s.hear('aaj mausam achha hai');
  s.send({ type: 'SILENCE' });
  assert.equal(s.said.length, before, 'while paused it stays quiet');

  s.hear('aage chalo');
  assert.equal(s.state.paused, false);
  assert.equal(s.lastSaid(), 'step1');
  assert.equal(s.state.step, 0);
});

test('"ho gaya" during a pause carries on', () => {
  const s = startedFeed();
  s.hear('ek minute');
  s.hear('ho gaya');
  assert.equal(s.state.paused, false);
  assert.equal(s.state.step, 1);
});

test('a medical question gets the fixed refusal and the step again', () => {
  const s = startedFeed();
  s.hear('dawai bhi de doon?');
  assert.equal(s.lastSaid(), 'question+step1');
  assert.equal(s.state.step, 0);
});

test('noise: three stray phrases prompt once, then a touch is accepted, then silence', () => {
  const s = startedFeed();
  const noise = 'aaj mausam bahut achha hai aur kal baarish hogi';
  s.hear(noise);
  s.hear(noise);
  assert.equal(s.lastSaid(), 'startFeed+step1', 'two stray phrases are ignored');
  s.hear(noise);
  assert.equal(s.lastSaid(), 'listening');
  assert.equal(s.state.tapEnabled, false);

  s.hear(noise);
  s.hear(noise);
  s.hear(noise);
  assert.equal(s.lastSaid(), 'stuck');
  assert.equal(s.state.tapEnabled, true);

  const before = s.said.length;
  for (let i = 0; i < 9; i += 1) s.hear(noise);
  s.send({ type: 'SILENCE' });
  assert.equal(s.said.length, before, 'after that it does not keep talking over the television');
  assert.equal(s.state.step, 0);
});

test('a minute of silence gets one reminder per step, and silence is never called a hearing failure', () => {
  const s = startedFeed();
  s.send({ type: 'SILENCE' });
  assert.equal(s.lastSaid(), 'listening');
  const before = s.said.length;
  s.send({ type: 'SILENCE' });
  s.send({ type: 'SILENCE' });
  assert.equal(s.said.length, before, 'feeding is slow: after one reminder the app stays quiet');
  assert.equal(s.state.tapEnabled, false);

  s.hear('ho gaya');
  s.send({ type: 'SILENCE' });
  assert.equal(s.lastSaid(), 'listening', 'the next step gets its own reminder');
});

test('at the slow feeding step the reminder says "aaram se", there is no hurry', () => {
  const s = startedFeed();
  ['ho gaya', 'ho gaya', 'haan', 'ho gaya'].forEach((phrase) => s.hear(phrase));
  assert.equal(s.state.step, 4);
  s.send({ type: 'SILENCE' });
  assert.equal(s.lastSaid(), 'slowly');
});

test('once the voice has failed in a feed, the buttons stay and the app stops asking', () => {
  const s = startedFeed();
  const noise = 'aaj mausam bahut achha hai aur kal baarish hogi';
  for (let i = 0; i < 6; i += 1) s.hear(noise);
  assert.equal(s.lastSaid(), 'stuck');
  s.send({ type: 'TAP' });
  assert.equal(s.state.step, 1);
  assert.equal(s.state.tapEnabled, true, 'the on-screen answers stay for the rest of this feed');

  const before = s.said.length;
  for (let i = 0; i < 9; i += 1) s.hear(noise);
  assert.equal(s.said.length, before, '"I cannot hear you" is said once per feed, not at every step');

  s.hear('khaansi'); // end this feed
  s.hear('theek hai');
  s.hear('khana dena hai');
  assert.equal(s.state.tapEnabled, false, 'the next feed starts by voice again');
  assert.equal(s.state.noisy, false);
});

test('each new step starts with a clean count', () => {
  const s = startedFeed();
  s.hear('ho gaya', { unsure: true }); // one ask at this step
  assert.equal(s.state.prompts, 1);
  s.hear('haan');
  assert.equal(s.state.step, 1);
  assert.equal(s.state.prompts, 0);
  assert.equal(s.state.reminded, false);
  assert.equal(s.state.tapEnabled, false);
});

test('amounts: out of range is asked again, and a correction replaces the first number', () => {
  const s = startedFeed();
  ['ho gaya', 'ho gaya', 'haan', 'ho gaya', 'ho gaya', 'ho gaya'].forEach((phrase) => s.hear(phrase));
  assert.equal(s.state.step, 6);

  s.hear('900 ml');
  assert.equal(s.lastSaid(), 'amountRetry');
  assert.equal(s.state.pendingAmount, null);

  s.hear('do sau');
  assert.equal(s.state.pendingAmount, 200);
  s.hear('nahi');
  assert.equal(s.state.sub, 'amount');
  assert.equal(s.lastSaid(), 'step7');

  s.hear('dhai sau');
  assert.equal(s.state.pendingAmount, 250);
  s.hear('nahi dedh sau'); // a correction while confirming
  assert.equal(s.state.pendingAmount, 150);
  s.hear('haan');
  assert.equal(s.logged[0].ml, 150);
});

test('repeating the same amount counts as confirming it', () => {
  const s = startedFeed();
  ['ho gaya', 'ho gaya', 'haan', 'ho gaya', 'ho gaya', 'ho gaya', 'do sau ml'].forEach((phrase) => s.hear(phrase));
  s.hear('haan do sau ml');
  assert.equal(s.logged[0].ml, 200);
});

test('an amount said with "ho gaya" is remembered and only confirmed later', () => {
  const s = startedFeed();
  ['ho gaya', 'ho gaya', 'haan', 'ho gaya'].forEach((phrase) => s.hear(phrase));
  s.hear('do sau ml de diya'); // at the feeding step
  assert.equal(s.state.step, 5);
  s.hear('ho gaya');
  assert.equal(s.state.step, 6);
  assert.equal(s.state.sub, 'confirmAmount');
  assert.equal(s.lastSaid(), 'ack+amountConfirm');
});

test('the weekly record', () => {
  const s = session();
  s.send({ type: 'START' });
  s.hear('is hafte ka haal batao');
  assert.equal(s.state.screen, 'record');
  assert.equal(s.lastSaid(), 'record');
  assert.deepEqual(displayOf(s.state), { line: 'record', vars: { n: 5, ml: 1000, k: 1 } });
  s.hear('theek hai');
  assert.equal(s.state.screen, 'home');
});

test('leaving the stop screen', () => {
  const s = startedFeed();
  s.hear('khaansi');
  assert.equal(s.state.screen, 'stop');
  s.hear('ho gaya'); // not "theek hai", but still an acknowledgement
  assert.equal(s.state.screen, 'home');

  const again = startedFeed();
  again.hear('khaansi');
  again.send({ type: 'BACK' });
  assert.equal(again.state.screen, 'home');
});

test('no microphone: the app says so and the screen takes over', () => {
  const s = session();
  s.send({ type: 'MIC', ok: false });
  s.send({ type: 'START' });
  assert.equal(s.lastSaid(), 'welcome+micBlocked');
  s.hear('khana dena hai'); // typed in the test panel
  assert.equal(s.state.tapEnabled, true, 'on-screen answers are available from the first step');
  s.send({ type: 'TAP' });
  assert.equal(s.state.step, 1);
});

test('a touch never answers a yes/no or an amount', () => {
  const s = session();
  s.send({ type: 'MIC', ok: false });
  s.send({ type: 'START' });
  s.hear('khana dena hai');
  s.send({ type: 'TAP' });
  s.send({ type: 'TAP' });
  assert.equal(s.state.step, 2);
  s.send({ type: 'TAP' });
  assert.equal(s.state.step, 2, 'the tube-mark check needs a real yes or no');
});

test('the microphone failing mid-step', () => {
  const s = startedFeed();
  s.send({ type: 'MIC', ok: false });
  assert.equal(s.lastSaid(), 'micBlocked');
  assert.equal(s.state.tapEnabled, true);
});
