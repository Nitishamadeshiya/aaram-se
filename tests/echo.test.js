// Tests for the echo guard: the app must never answer its own voice.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isEcho, afterEcho, lastSentence, tokensOf } from '../public/js/echo.js';
import { classify } from '../public/js/intent.js';
import { STEPS, LINES, line } from '../public/js/script.js';

const SAMPLE = {
  n: 200, ml: 1000, k: 1,
  feedHi: 'शाम पाँच', turnHi: 'शाम चार',
  feedRoman: 'shaam paanch', turnRoman: 'shaam chaar',
  feedEn: '5:00 pm', turnEn: '4:00 pm',
};

/** Everything the app can say, as spoken (Devanagari, placeholders filled in). */
const SPOKEN = [...STEPS, ...Object.values(LINES)].map((entry) => line(entry, SAMPLE).hi);

/** Every run of neighbouring words in a sentence: what a recogniser might catch of it. */
function pieces(sentence) {
  const tokens = tokensOf(sentence);
  const out = [];
  for (let start = 0; start < tokens.length; start += 1) {
    for (let end = start + 1; end <= tokens.length; end += 1) out.push(tokens.slice(start, end).join(' '));
  }
  return out;
}

const EXPECTATIONS = ['home', 'record', 'stop', 'paused', 'done', 'confirm', 'yesno', 'amount', 'confirmAmount', 'final'];

test('any piece of any sentence the app speaks is recognised as its own voice', () => {
  let checked = 0;
  for (const sentence of SPOKEN) {
    for (const piece of pieces(sentence)) {
      assert.equal(isEcho(piece, sentence), true, `"${piece}" from "${sentence}"`);
      checked += 1;
    }
  }
  assert.ok(checked > 500);
});

test('the end of any sentence, heard alone, leaves nothing over', () => {
  for (const sentence of SPOKEN) {
    const tokens = tokensOf(sentence);
    for (let k = 2; k <= tokens.length; k += 1) {
      assert.equal(afterEcho(tokens.slice(tokens.length - k).join(' '), sentence), '', sentence);
    }
  }
});

test('danger words and "ruko" get past the guard, so no sentence of the app may contain them', () => {
  for (const sentence of SPOKEN) {
    for (const piece of pieces(sentence)) {
      for (const expect of EXPECTATIONS) {
        const label = classify(piece, { expect }).name;
        assert.notEqual(label, 'STOP', `"${piece}" would make the app stop itself`);
        assert.notEqual(label, 'PAUSE', `"${piece}" would make the app pause itself`);
      }
    }
  }
});

test('these are the echoes that would have done harm without the guard', () => {
  // The app's own question, heard back, reads as the answer "yes".
  assert.equal(classify('निशान अपनी जगह पर है', { expect: 'yesno' }).name, 'YES');
  assert.equal(isEcho('निशान अपनी जगह पर है', line(STEPS[2]).hi), true);

  // Its own prompt contains the words it is waiting for.
  assert.equal(classify('हो गया बोलिए', { expect: 'done' }).name, 'DONE');
  assert.equal(isEcho('हो गया बोलिए', LINES.listening.hi), true);

  // Its own "shall I note 200 ml?" reads as the caregiver repeating the amount.
  const confirm = line(LINES.amountConfirm, { n: 200 }).hi;
  assert.deepEqual(classify(confirm, { expect: 'confirmAmount' }), { name: 'AMOUNT', value: 200 });
  for (const heard of ['200 एम एल लिख लूं', '200 ml लिख लूँ', '200 एमएल लिख लूं', 'दो सौ एमएल लिख लूं']) {
    assert.equal(afterEcho(heard, confirm), '', heard);
  }

  // Its own "'haan' ya 'nahi' boliye" must not read as "no", which would stop the feed.
  assert.equal(isEcho('नहीं बोलिए', LINES.yesNo.hi), true);
});

test('a reply spoken straight after the app is separated from the app\'s words', () => {
  const mark = `ठीक है। ${line(STEPS[2]).hi}`;
  assert.equal(afterEcho('निशान अपनी जगह पर है हाँ', mark), 'हां');
  assert.equal(afterEcho('जगह पर है नहीं', mark), 'नहीं');
  assert.equal(afterEcho('नाक के पास ट्यूब का निशान देखिए निशान अपनी जगह पर है हाँ जी', mark), 'हां जी');
  assert.equal(classify(afterEcho('निशान अपनी जगह पर है हाँ', mark), { expect: 'yesno' }).name, 'YES');

  const confirm = line(LINES.amountConfirm, { n: 150 }).hi;
  assert.equal(afterEcho('150 ml लिख लूं हां', confirm), 'हां');
  assert.equal(afterEcho('लिख लूं नहीं 200', confirm), 'नहीं 200');

  // The caregiver repeating the app's last words is still her speaking.
  assert.equal(afterEcho('हो गया बोलिए हो गया', LINES.listening.hi), 'हो गया');
});

test('one matching word is never taken as the end of the app\'s sentence', () => {
  const mark = line(STEPS[2]).hi; // ends in "... पर है"
  assert.equal(afterEcho('है हाँ', mark), null);
  assert.equal(afterEcho('हाँ', mark), null);
  assert.equal(afterEcho('', mark), null);
  assert.equal(afterEcho('हो गया', ''), null);
});

test('what the caregiver says is not mistaken for the app', () => {
  const wash = `ठीक है। ${line(STEPS[0]).hi}`;
  for (const said of ['हो गया', 'धो लिए', 'ho gaya', 'दोबारा', 'रुको', 'खाँसी आ रही है', 'haan', 'नहीं', '200 ml']) {
    assert.equal(isEcho(said, wash), false, said);
  }
  assert.equal(isEcho('', wash), false);
  assert.equal(isEcho('हो गया', ''), false);
});

test('a slightly misheard copy of a long sentence is still the app', () => {
  const flush = line(STEPS[3]).hi; // सिरिंज से थोड़ा साफ़ पानी धीरे से डालिए
  assert.equal(isEcho('सिरिंज से थोड़ा साफ पानी धीरे से डालिये', flush), true); // one word differs
  assert.equal(isEcho('सिरिंज से थोड़ा पानी डाल दिया', flush), false); // her own sentence
});

test('only the last sentence can arrive late, so only it is compared with a quick reply', () => {
  const intro = `${LINES.startFeed.hi} ${line(STEPS[0]).hi}`;
  assert.equal(lastSentence(intro), 'पहले साबुन से हाथ धो लीजिए');
  assert.equal(lastSentence(line(STEPS[2]).hi), 'निशान अपनी जगह पर है');
  assert.equal(lastSentence(''), '');
  assert.equal(lastSentence(undefined), '');

  // The intro contains "ho gaya", but a quick "ho gaya" after it is still hers.
  assert.equal(isEcho('हो गया', intro), true);
  assert.equal(isEcho('हो गया', lastSentence(intro)), false);
  // A quick "haan" after the tube-mark question is hers too.
  assert.equal(isEcho('हाँ', lastSentence(line(STEPS[2]).hi)), false);
  // But the question itself, arriving late, is the app.
  assert.equal(isEcho('जगह पर है', lastSentence(line(STEPS[2]).hi)), true);
});

test('known cost: right after a prompt, repeating only its words is treated as echo', () => {
  // Within a second of the app saying 'ho jaaye to "ho gaya" boliye', a bare
  // "ho gaya" cannot be told from the app's own voice by its words alone.
  // speech.js limits this to one second, after which she is heard normally.
  assert.equal(isEcho('हो गया', LINES.sayDone.hi), true);
});
