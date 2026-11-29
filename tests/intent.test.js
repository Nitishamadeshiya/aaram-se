// Tests for understanding speech: accents, mixed languages, amounts and noise.
// Run with: npm test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, isStop, norm, parseAmount } from '../public/js/intent.js';

const label = (text, expect = 'done') => classify(text, { expect }).name;

test('norm: digits, nukta, nasal marks and punctuation are evened out', () => {
  assert.equal(norm('२०० एमएल'), '200 एमएल');
  assert.equal(norm('हाँ'), norm('हां'));
  assert.equal(norm('खाँसी'), norm('खांसी'));
  assert.equal(norm('ज़रा रुकिए।'), 'जरा रुकिए');
  assert.equal(norm('200ml'), '200 ml');
  assert.equal(norm('  Ho   Gaya!! '), 'ho gaya');
  assert.equal(norm('टयूब'), 'ट्यूब');
});

test('"done" is understood in Hindi, Roman Hindi, Bhojpuri and English', () => {
  for (const phrase of [
    'ho gaya', 'हो गया', 'हो गई', 'ho gayi', 'hogya', 'ho gail', 'हो गइल', 'kar diya', 'कर दिया',
    'haath dho liye', 'हाथ धो लिए', 'do takiye laga diye', 'paani daal diya', 'done', 'डन', 'haan ho gaya',
  ]) {
    assert.equal(label(phrase), 'DONE', phrase);
  }
});

test('mixed-language sentences work', () => {
  assert.equal(label('feed done ho gaya'), 'DONE');
  assert.equal(label('ek minute wait'), 'PAUSE');
  assert.equal(label('cough aa raha hai'), 'STOP');
  assert.equal(label('repeat karo'), 'REPEAT');
  assert.equal(label('feeding done'), 'DONE');
});

test('danger words are caught in every script', () => {
  for (const phrase of [
    'khaansi aa rahi hai', 'खाँसी आ रही है', 'खांसी', 'khansi ho rahi hai', 'cough', 'coughing a lot',
    'ulti kar di', 'उल्टी हो गई', 'vomiting', 'saans nahi aa rahi', 'साँस नहीं आ रही', 'saans phool rahi hai',
    "he can't breathe", 'choking', 'tube nikal gayi', 'ट्यूब निकल गई', 'tube bahar aa gayi', 'nishaan hil gaya',
    'khana bahar aa raha hai', 'behosh ho gaye', 'khoon aa raha hai',
  ]) {
    assert.equal(label(phrase), 'STOP', phrase);
    assert.equal(isStop(phrase), true, phrase);
  }
});

test('a danger word wins over everything else in the sentence', () => {
  assert.equal(label('haan ho gaya lekin khaansi aa rahi hai'), 'STOP');
  assert.equal(label('do sau ml de diya phir ulti ho gayi', 'amount'), 'STOP');
});

test('repeat, pause, resume and not-yet', () => {
  assert.equal(label('dobara'), 'REPEAT');
  assert.equal(label('दोबारा बोलिए'), 'REPEAT');
  assert.equal(label('फिर से'), 'REPEAT');
  assert.equal(label('kya bola'), 'REPEAT');
  assert.equal(label('ruko'), 'PAUSE');
  assert.equal(label('रुको'), 'PAUSE');
  assert.equal(label('एक मिनट'), 'PAUSE');
  assert.equal(label('aage chalo', 'paused'), 'RESUME');
  assert.equal(label('आगे चलो', 'paused'), 'RESUME');
  assert.equal(label('abhi nahi hua'), 'NOT_YET');
  assert.equal(label('अभी नहीं'), 'NOT_YET');
});

test('"phir se" inside a done sentence is done, not repeat', () => {
  assert.equal(label('phir se paani daal diya'), 'DONE');
});

test('starting a feed and asking for the record', () => {
  assert.equal(label('khana dena hai', 'home'), 'START_FEED');
  assert.equal(label('खाना देना है', 'home'), 'START_FEED');
  assert.equal(label('tube se khana dena hai', 'home'), 'START_FEED');
  assert.equal(label('is hafte ka haal batao', 'home'), 'RECORD');
  assert.equal(label('इस हफ़्ते का हाल बताओ', 'home'), 'RECORD');
});

test('amounts in Hindi words, digits and English', () => {
  const amount = (text) => classify(text, { expect: 'amount' });
  assert.deepEqual(amount('do sau ml'), { name: 'AMOUNT', value: 200 });
  assert.deepEqual(amount('दो सौ एम एल'), { name: 'AMOUNT', value: 200 });
  assert.deepEqual(amount('200'), { name: 'AMOUNT', value: 200 });
  assert.deepEqual(amount('२५० एमएल'), { name: 'AMOUNT', value: 250 });
  assert.deepEqual(amount('200ml'), { name: 'AMOUNT', value: 200 });
  assert.deepEqual(amount('dedh sau'), { name: 'AMOUNT', value: 150 });
  assert.deepEqual(amount('डेढ़ सौ'), { name: 'AMOUNT', value: 150 });
  assert.deepEqual(amount('dhai sau'), { name: 'AMOUNT', value: 250 });
  assert.deepEqual(amount('ढाई सौ'), { name: 'AMOUNT', value: 250 });
  assert.deepEqual(amount('sawa sau'), { name: 'AMOUNT', value: 125 });
  assert.deepEqual(amount('paune do sau'), { name: 'AMOUNT', value: 175 });
  assert.deepEqual(amount('saadhe teen sau'), { name: 'AMOUNT', value: 350 });
  assert.deepEqual(amount('do sau pachas'), { name: 'AMOUNT', value: 250 });
  assert.deepEqual(amount('two hundred'), { name: 'AMOUNT', value: 200 });
  assert.deepEqual(amount('one fifty'), { name: 'AMOUNT', value: 150 });
  assert.deepEqual(amount('pachas'), { name: 'AMOUNT', value: 50 });
  assert.deepEqual(amount('900 ml'), { name: 'AMOUNT', value: 900 });
});

test('a number only counts as an amount when one was asked for, or ml is said', () => {
  assert.equal(label('do takiye laga diye'), 'DONE');
  assert.equal(label('pachas'), 'NOISE');
  assert.deepEqual(classify('do sau ml', { expect: 'done' }), { name: 'AMOUNT', value: 200 });
});

test('"done" said together with an amount keeps the amount as a hint', () => {
  assert.deepEqual(classify('do sau ml de diya', { expect: 'done' }), { name: 'DONE', amountHint: 200 });
});

test('parseAmount returns null when there is no number', () => {
  assert.equal(parseAmount(['ho', 'gaya']), null);
  assert.equal(parseAmount(['de', 'do']), null);
});

test('yes and no, and the unclear middle', () => {
  assert.equal(label('haan', 'yesno'), 'YES');
  assert.equal(label('हाँ', 'yesno'), 'YES');
  assert.equal(label('ji haan', 'yesno'), 'YES');
  assert.equal(label('haan jagah par hai', 'yesno'), 'YES');
  assert.equal(label('theek hai', 'confirm'), 'YES');
  assert.equal(label('nahi', 'yesno'), 'NO');
  assert.equal(label('नहीं', 'yesno'), 'NO');
  assert.equal(label('nahi hai', 'yesno'), 'NO');
  assert.equal(label('haan nahi', 'yesno'), 'UNCLEAR');
  assert.equal(label('ho gaya nahi'), 'UNCLEAR');
});

test('medical questions are recognised as questions, never answered', () => {
  assert.equal(label('dawai bhi de doon?'), 'QUESTION');
  assert.equal(label('दवाई भी दे दूँ'), 'QUESTION');
  assert.equal(label('kitna paani dena chahiye'), 'QUESTION');
  assert.equal(label('can I give the medicine now'), 'QUESTION');
});

test('background talk is noise', () => {
  for (const phrase of [
    'aaj ka mausam bahut achha hai aur kal baarish hogi',
    'आज मौसम बहुत अच्छा है और कल बारिश होगी',
    'sharma ji aa gaye hain ghar par',
    'beta zara darwaza khol do koi aaya hai shayad',
    'breaking news the minister said today that prices will fall',
    '',
    '   ',
  ]) {
    assert.equal(label(phrase), 'NOISE', phrase);
  }
});

test('a long sentence that happens to contain "ho gaya" is marked doubtful', () => {
  const result = classify('arre suno woh kaam jo kal kaha tha na woh ho gaya kya', { expect: 'done' });
  assert.equal(result.name, 'DONE');
  assert.equal(result.weak, true);
  assert.equal(classify('kya ho gaya', { expect: 'done' }).weak, true);
  assert.equal(classify('ho gaya', { expect: 'done' }).weak, undefined);
});

test('a long sentence that happens to contain "haan" or "nahi" is not an answer', () => {
  assert.equal(label('main ne kaha tha na ki woh nahi aayega aaj', 'yesno'), 'NOISE');
  assert.equal(label('haan toh phir hum kal bazaar chalenge theek', 'yesno'), 'NOISE');
});

test('spelling variants a recogniser may return are treated as the same words', () => {
  assert.equal(norm('लगा दिये'), norm('लगा दिए'));
  assert.equal(norm('हो गये'), norm('हो गए'));
  assert.equal(norm('हो गयी'), norm('हो गई'));
  assert.equal(norm('रुकिये'), norm('रुकिए'));
  assert.equal(norm('बताइये'), norm('बताइए'));
  assert.equal(norm('दिये हैं'), 'दिए हैं');
  assert.equal(norm('गयेगा'), 'गयेगा', 'only word endings are changed');
  for (const said of ['लगा दिये', 'कर दिये', 'धो लिये', 'हो गयी']) {
    assert.equal(classify(said, { expect: 'done' }).name, 'DONE', said);
  }
  assert.equal(classify('रुकिये', { expect: 'done' }).name, 'PAUSE');
  assert.equal(classify('रोको', { expect: 'done' }).name, 'PAUSE');
});

test('"2 सौ" and similar mixed number forms are read as amounts', () => {
  assert.deepEqual(classify('2 सौ एमएल', { expect: 'amount' }), { name: 'AMOUNT', value: 200 });
  assert.deepEqual(classify('1 सौ पचास', { expect: 'amount' }), { name: 'AMOUNT', value: 150 });
  assert.deepEqual(classify('3 sau', { expect: 'amount' }), { name: 'AMOUNT', value: 300 });
  assert.deepEqual(classify('२०० मिली', { expect: 'amount' }), { name: 'AMOUNT', value: 200 });
});
