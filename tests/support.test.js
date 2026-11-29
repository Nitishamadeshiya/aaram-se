// Tests for the smaller parts: spoken clock times, the script, and the feed record.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roundToHalfHour, spokenTime, partOfDay } from '../public/js/hindi-time.js';
import { STEPS, LINES, HINTS, DANGER_HINT, fill, line } from '../public/js/script.js';
import { classify } from '../public/js/intent.js';
import { createStore, sampleEntries, weekSummary } from '../public/js/store.js';

const at = (hours, minutes) => new Date(2026, 10, 29, hours, minutes);

test('times are rounded to the nearest half hour', () => {
  assert.equal(roundToHalfHour(at(16, 44)).getMinutes(), 30);
  assert.equal(roundToHalfHour(at(16, 46)).getHours(), 17);
  assert.equal(roundToHalfHour(at(16, 46)).getMinutes(), 0);
  assert.equal(roundToHalfHour(at(23, 50)).getHours(), 0);
});

test('times are spoken the way they are said in Hindi', () => {
  assert.equal(spokenTime(at(17, 0)).hi, 'शाम पाँच');
  assert.equal(spokenTime(at(17, 0)).roman, 'shaam paanch');
  assert.equal(spokenTime(at(17, 0)).en, '5:00 pm');
  assert.equal(spokenTime(at(17, 30)).hi, 'शाम साढ़े पाँच');
  assert.equal(spokenTime(at(13, 30)).hi, 'दोपहर डेढ़');
  assert.equal(spokenTime(at(14, 30)).hi, 'दोपहर ढाई');
  assert.equal(spokenTime(at(0, 10)).hi, 'रात बारह');
  assert.equal(spokenTime(at(0, 10)).en, '12:00 am');
  assert.equal(spokenTime(at(12, 20)).en, '12:30 pm');
  assert.equal(spokenTime(at(8, 0)).roman, 'subah aath');
});

test('parts of the day', () => {
  assert.equal(partOfDay(5).roman, 'subah');
  assert.equal(partOfDay(13).roman, 'dopahar');
  assert.equal(partOfDay(18).roman, 'shaam');
  assert.equal(partOfDay(22).roman, 'raat');
  assert.equal(partOfDay(2).roman, 'raat');
});

test('the script has eight steps and every line has all three forms', () => {
  assert.equal(STEPS.length, 8);
  assert.deepEqual(
    STEPS.map((step) => step.kind),
    ['done', 'done', 'yesno', 'done', 'done', 'done', 'amount', 'final'],
  );
  for (const entry of [...STEPS, ...Object.values(LINES)]) {
    for (const form of ['hi', 'roman', 'en']) {
      assert.equal(typeof entry[form], 'string');
      assert.ok(entry[form].length > 0);
    }
    assert.match(entry.hi, /[ऀ-ॿ]/, 'the spoken form is in Devanagari');
  }
  for (const step of STEPS) assert.ok(step.short.hi && step.short.en);
});

test('placeholders are filled in', () => {
  assert.equal(fill('{n} ml', { n: 200 }), '200 ml');
  assert.equal(fill('{missing} stays', {}), '{missing} stays');
  assert.equal(line(LINES.amountConfirm, { n: 150 }).roman, '150 ml likh loon?');
  assert.equal(line(LINES.record, { n: 5, ml: 1000, k: 1 }).en, 'This week: feeds given 5, 1000 ml in total. Feeds stopped early: 1.');
});

test('every on-screen hint is a phrase the app really understands at that moment', () => {
  const meaning = {
    done: ['DONE', 'REPEAT', 'PAUSE'],
    confirm: ['YES', 'NO'],
    yesno: ['YES', 'NO'],
    confirmAmount: ['YES', 'NO'],
    amount: ['AMOUNT'],
    paused: ['RESUME'],
  };
  assert.deepEqual(Object.keys(HINTS).sort(), Object.keys(meaning).sort());
  for (const [expect, hint] of Object.entries(HINTS)) {
    assert.deepEqual(hint.say.map((words) => classify(words, { expect }).name), meaning[expect], expect);
    assert.ok(hint.en.length > 0);
  }
  assert.equal(classify(HINTS.amount.say[0], { expect: 'amount' }).value, 200);
  // The two words shown as "say this if anything looks wrong" must stop the feed.
  for (const word of DANGER_HINT.say) {
    assert.ok(DANGER_HINT.hi.includes(word));
    assert.equal(classify(word, { expect: 'done' }).name, 'STOP', word);
  }
});

function fakeStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

test('the record starts with six sample feeds from the last two days', () => {
  const now = Date.now();
  const samples = sampleEntries(now);
  assert.equal(samples.length, 6);
  assert.ok(samples.every((entry) => entry.sample && now - entry.at < 48 * 60 * 60 * 1000));
  assert.deepEqual(weekSummary(samples, now), { n: 5, ml: 1000, k: 1 });
});

test('the weekly summary ignores anything older than seven days', () => {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const entries = [
    { at: now - 1 * day, status: 'completed', ml: 200 },
    { at: now - 6 * day, status: 'completed', ml: 150 },
    { at: now - 8 * day, status: 'completed', ml: 300 },
    { at: now - 2 * day, status: 'stopped', ml: null },
  ];
  assert.deepEqual(weekSummary(entries, now), { n: 2, ml: 350, k: 1 });
});

test('feeds are saved, read back newest first, and survive a reload', () => {
  const storage = fakeStorage();
  const first = createStore(storage);
  assert.equal(first.seedOnce(), true);
  assert.equal(first.seedOnce(), false, 'samples are only added once');
  first.add({ at: Date.now(), status: 'completed', ml: 200 });

  const reloaded = createStore(storage);
  const entries = reloaded.entries();
  assert.equal(entries.length, 7);
  assert.equal(entries[0].ml, 200);
  assert.ok(entries[0].at >= entries[1].at);
  assert.equal(reloaded.summary().n, 6);
});

test('the store works when browser storage is blocked', () => {
  const blocked = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
    removeItem() {
      throw new Error('blocked');
    },
  };
  const store = createStore(blocked);
  store.add({ at: Date.now(), status: 'completed', ml: 100 });
  assert.equal(store.entries().length, 1);

  const none = createStore(null);
  assert.equal(none.persistent, false);
  none.seedOnce();
  assert.equal(none.entries().length, 6);
});

test('reminder times are kept and cleared', () => {
  const store = createStore(fakeStorage());
  assert.equal(store.schedule(), null);
  store.setSchedule({ feedAt: 5, turnAt: 4 });
  assert.deepEqual(store.schedule(), { feedAt: 5, turnAt: 4 });
  store.reset();
  assert.equal(store.schedule(), null);
  assert.equal(store.entries().length, 6);
});
