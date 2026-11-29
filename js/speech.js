// Listening and speaking, using what the browser already has.
//
//   Listening: the Web Speech API recogniser (Chrome), set to hi-IN.
//   Speaking:  the browser's speech synthesis with a hi-IN voice.
//
// Neither needs a key. This file hides their rough edges:
//   - the recogniser stops by itself every few seconds, so it is restarted
//   - the app would otherwise hear its own voice, so there is a guard window
//   - some browsers never report that speaking has finished, so there is a timer
//   - where there is no microphone or no recogniser, the app says so and the
//     screen takes over

import { ECHO_WINDOW_MS } from './echo.js';

const GUARD_AFTER_SPEAKING_MS = 500;
const NETWORK_ERRORS_BEFORE_GIVING_UP = 3;
const RESTART_DELAY_MS = 120;

// Android Chrome repeats itself in "continuous" mode, so there the recogniser
// takes one phrase at a time and is started again after each one.
const ONE_PHRASE_AT_A_TIME = /Android/i.test(globalThis.navigator?.userAgent || '');

/** Roughly how long a line takes to say, used when the browser gives no "finished" signal. */
export function estimateSpeakingMs(text) {
  return Math.max(1200, Math.min(10000, 700 + String(text).length * 80));
}

/**
 * Each heard phrase carries three facts about its timing, used to keep the
 * app from answering its own voice:
 *   guarded     it arrived while the app was speaking, or within half a second after
 *   began       'speaking' if it began while the app was speaking,
 *               'tail' if it began in the half second after, otherwise ''
 *   justSpoke   it arrived within a second of the app finishing a sentence
 *
 * @param {object} handlers
 * @param {(heard: {final: boolean, alternatives: {text: string, confidence: number}[], guarded: boolean, began: string, justSpoke: boolean}) => void} handlers.onHeard
 * @param {(listening: boolean) => void} [handlers.onListening]
 * @param {(speaking: boolean) => void} [handlers.onSpeaking]
 * @param {(mic: {ok: boolean, reason?: string}) => void} [handlers.onMic]
 * @param {(voices: {hasHindi: boolean, count: number}) => void} [handlers.onVoices]
 */
export function createSpeech(handlers) {
  const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition || null;
  const synth = globalThis.speechSynthesis || null;
  const canSpeak = Boolean(synth) && typeof globalThis.SpeechSynthesisUtterance === 'function';

  let lang = 'hi-IN';
  let voice = null;

  // --- speaking -----------------------------------------------------------

  let speaking = false;
  let lastSpokeEnd = 0;
  let speakToken = 0;
  let currentUtterance = null; // kept so the browser does not discard it mid-sentence
  let speakTimer = null;
  let watchdog = null;

  function pickVoice(event) {
    if (!canSpeak) return;
    const voices = synth.getVoices() || [];
    const hindi = voices.filter((v) => /^hi([-_]|$)/i.test(v.lang));
    // The app speaks as a woman ("main sun rahi hoon"), so prefer a woman's voice.
    voice =
      hindi.find((v) => /lekha|kalpana|swara|neerja|female/i.test(v.name)) ||
      hindi.find((v) => /google/i.test(v.name)) ||
      hindi[0] ||
      null;
    // Only report voices that arrive later. The first look happens while this
    // object is still being built, before the page is ready to be told anything.
    if (event) handlers.onVoices?.({ hasHindi: Boolean(voice), count: voices.length });
  }

  if (canSpeak) {
    pickVoice(null);
    if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', pickVoice);
    else synth.onvoiceschanged = pickVoice;
  }

  function setSpeaking(value) {
    if (speaking === value) return;
    speaking = value;
    if (!value) lastSpokeEnd = Date.now();
    handlers.onSpeaking?.(value);
  }

  /**
   * Say one piece of text. A new call always replaces whatever was being said.
   * onEnd(true) is called when it finishes, and is NOT called if it was replaced.
   */
  function say(text, { onEnd } = {}) {
    speakToken += 1;
    const token = speakToken;
    clearTimeout(speakTimer);
    clearTimeout(watchdog);

    const finish = (completed) => {
      if (token !== speakToken) return; // replaced by a newer line
      clearTimeout(watchdog);
      currentUtterance = null;
      setSpeaking(false);
      onEnd?.(completed);
    };

    if (!canSpeak) {
      // No voice here: leave the words on screen for as long as they would take to say.
      setSpeaking(true);
      watchdog = setTimeout(() => finish(true), estimateSpeakingMs(text));
      return;
    }

    const utterance = new globalThis.SpeechSynthesisUtterance(text);
    utterance.lang = 'hi-IN';
    if (voice) utterance.voice = voice;
    utterance.rate = 0.9;
    utterance.pitch = 1;
    utterance.onend = () => finish(true);
    utterance.onerror = () => finish(false);
    currentUtterance = utterance;
    setSpeaking(true);

    const start = () => {
      if (token !== speakToken) return;
      try {
        synth.speak(utterance);
      } catch {
        finish(false);
        return;
      }
      watchdog = setTimeout(() => finish(true), estimateSpeakingMs(text) + 4000);
    };

    if (synth.speaking || synth.pending) {
      synth.cancel();
      speakTimer = setTimeout(start, 90); // Chrome drops a speak() that follows cancel() too closely
    } else {
      start();
    }
  }

  function cancelSpeaking() {
    speakToken += 1;
    clearTimeout(speakTimer);
    clearTimeout(watchdog);
    currentUtterance = null;
    if (canSpeak) {
      try {
        synth.cancel();
      } catch {
        // nothing to do
      }
    }
    setSpeaking(false);
  }

  /** True while the app is talking and for a moment after: its own voice must not count as input. */
  function isGuarded() {
    return speaking || Date.now() - lastSpokeEnd < GUARD_AFTER_SPEAKING_MS;
  }

  /** True for a second after the app stops talking, when a late copy of its words can still arrive. */
  function hasJustSpoken() {
    return !speaking && Date.now() - lastSpokeEnd < ECHO_WINDOW_MS;
  }

  // --- listening ----------------------------------------------------------

  let recogniser = null;
  let wantListening = false;
  let restartTimer = null;
  let networkErrors = 0;
  let micBlocked = false;
  let serviceDown = false;

  function reportMic(ok, reason) {
    handlers.onMic?.({ ok, reason });
  }

  function scheduleRestart() {
    clearTimeout(restartTimer);
    if (!wantListening || micBlocked) return;
    const delay = serviceDown ? 5000 : Math.min(RESTART_DELAY_MS * 2 ** networkErrors, 4000);
    restartTimer = setTimeout(spawn, delay);
  }

  function spawn() {
    if (recogniser || !Recognition || !wantListening || micBlocked) return;
    let instance;
    try {
      instance = new Recognition();
    } catch {
      micBlocked = true;
      reportMic(false, 'unsupported');
      return;
    }
    instance.lang = lang;
    instance.continuous = !ONE_PHRASE_AT_A_TIME;
    instance.interimResults = true;
    instance.maxAlternatives = 3;

    // For each phrase in this session: was the app talking when it began?
    const beginnings = new Map();

    instance.onstart = () => handlers.onListening?.(true);

    instance.onresult = (event) => {
      networkErrors = 0;
      if (serviceDown) {
        serviceDown = false;
        reportMic(true);
      }
      const guarded = isGuarded();
      const justSpoke = hasJustSpoken();
      const results = event.results;

      const alternativesOf = (result) => {
        const list = [];
        for (let j = 0; j < result.length; j += 1) {
          const text = String(result[j].transcript || '').trim();
          if (text) list.push({ text, confidence: Number(result[j].confidence) || 0 });
        }
        return list;
      };

      for (let i = event.resultIndex; i < results.length; i += 1) {
        if (!beginnings.has(i)) beginnings.set(i, speaking ? 'speaking' : guarded ? 'tail' : '');
        if (!results[i].isFinal) continue;
        const alternatives = alternativesOf(results[i]);
        if (alternatives.length > 0) {
          handlers.onHeard({ final: true, alternatives, guarded, began: beginnings.get(i), justSpoke });
        }
      }

      // Chrome splits a phrase that is still being spoken into several pieces.
      // Join them, so a two-word danger phrase is seen before the sentence ends.
      let first = results.length;
      while (first > 0 && !results[first - 1].isFinal) first -= 1;
      if (first < results.length) {
        const pieces = [];
        for (let i = first; i < results.length; i += 1) {
          const best = alternativesOf(results[i])[0];
          if (best) pieces.push(best.text);
        }
        if (pieces.length > 0) {
          handlers.onHeard({
            final: false,
            alternatives: [{ text: pieces.join(' '), confidence: 0 }],
            guarded,
            began: beginnings.get(first) || '',
            justSpoke,
          });
        }
      }
    };

    instance.onerror = (event) => {
      const error = event.error;
      if (error === 'not-allowed' || error === 'service-not-allowed' || error === 'audio-capture') {
        micBlocked = true;
        wantListening = false;
        reportMic(false, error);
      } else if (error === 'network') {
        networkErrors += 1;
        if (networkErrors >= NETWORK_ERRORS_BEFORE_GIVING_UP && !serviceDown) {
          serviceDown = true;
          reportMic(false, 'network');
        }
      }
      // 'no-speech' and 'aborted' are normal: the recogniser simply ends and is restarted.
    };

    instance.onend = () => {
      if (recogniser === instance) recogniser = null;
      handlers.onListening?.(false);
      scheduleRestart();
    };

    try {
      instance.start();
      recogniser = instance;
    } catch {
      recogniser = null;
      scheduleRestart();
    }
  }

  function listen() {
    wantListening = true;
    if (!Recognition) {
      reportMic(false, 'unsupported');
      return;
    }
    if (micBlocked) {
      reportMic(false, 'not-allowed');
      return;
    }
    spawn();
  }

  function stopListening() {
    wantListening = false;
    clearTimeout(restartTimer);
    if (recogniser) {
      try {
        recogniser.abort();
      } catch {
        // nothing to do
      }
    }
  }

  /** Change the language the recogniser listens for (hi-IN or en-IN). */
  function setLanguage(next) {
    if (next === lang) return;
    lang = next;
    if (recogniser) {
      try {
        recogniser.abort(); // onend restarts it with the new language
      } catch {
        // nothing to do
      }
    }
  }

  // The recogniser dies when the page goes to the background; bring it back on return.
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && wantListening && !recogniser) scheduleRestart();
    });
  }

  return {
    canListen: Boolean(Recognition),
    canSpeak,
    say,
    cancelSpeaking,
    listen,
    stopListening,
    setLanguage,
    isGuarded,
    isSpeaking: () => speaking,
    hasHindiVoice: () => Boolean(voice),
    language: () => lang,
  };
}
