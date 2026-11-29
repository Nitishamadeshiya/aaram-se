// Telling the app's own voice apart from the caregiver's.
//
// The phone's speaker and microphone are a few centimetres apart, so the
// recogniser hears every sentence the app speaks. Some of those sentences
// contain the very words the app is waiting for ('"ho gaya" boliye'). If the
// app trusted them it would answer its own questions.
//
// speech.js knows WHEN something was heard (while the app was talking, or just
// after). This file looks at WHAT was heard and compares it with what the app
// has just said. Both functions are pure, so they are easy to test.

import { norm } from './intent.js';

/** How long after the app stops talking a late copy of its own words can still arrive. */
export const ECHO_WINDOW_MS = 1000;

/** Words of a phrase in plain form, with the spellings of "ml" brought together. */
export function tokensOf(text) {
  return norm(text)
    .replace(/एम एल|एमएल|em el|m l/g, 'ml')
    .split(' ')
    .filter(Boolean);
}

/** The last sentence of what the app said: the only part that can still arrive late. */
export function lastSentence(spoken) {
  const sentences = String(spoken ?? '')
    .split(/[।?!.]+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  return sentences.length > 0 ? sentences[sentences.length - 1] : '';
}

/**
 * True when what was heard is made of the app's own words.
 * Short phrases must match completely. Longer ones may differ in a word or two,
 * because the recogniser does not always hear the app's voice perfectly.
 */
export function isEcho(heard, spoken) {
  const tokens = tokensOf(heard);
  if (tokens.length === 0) return false;
  const said = new Set(tokensOf(spoken));
  if (said.size === 0) return false;
  const own = tokens.filter((token) => said.has(token)).length;
  if (own === tokens.length) return true;
  return tokens.length >= 4 && own / tokens.length >= 0.75;
}

/**
 * When a reply follows straight on from the app's sentence, the recogniser
 * joins the two: "…nishaan apni jagah par hai" + "haan". This finds where the
 * app's sentence ends inside the heard text and returns only what came after.
 *
 *   ''      the heard text stops where the app's sentence stops: pure echo
 *   'haan'  the words spoken after the app finished
 *   null    the end of the app's sentence is not in the heard text
 *
 * At least two words must match, so a single common word such as "hai" is
 * never taken as the end of the app's sentence.
 */
export function afterEcho(heard, spoken) {
  const h = tokensOf(heard);
  const s = tokensOf(spoken);
  for (let k = Math.min(h.length, s.length); k >= 2; k -= 1) {
    const tail = s.slice(s.length - k);
    for (let start = h.length - k; start >= 0; start -= 1) {
      let same = true;
      for (let i = 0; i < k; i += 1) {
        if (h[start + i] !== tail[i]) {
          same = false;
          break;
        }
      }
      if (same) return h.slice(start + k).join(' ');
    }
  }
  return null;
}
