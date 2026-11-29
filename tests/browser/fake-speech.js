// A stand-in for Chrome's speech recognition and speech synthesis.
//
// It is injected into the page before the app loads, so a test can play the
// part of the microphone: "the recogniser now hears these words", at an exact
// moment, including the app's own voice coming back as echo. It follows the
// same event order as Chrome (onstart, onresult with interim and final results,
// onerror then onend) so speech.js runs exactly as it does for real.

(() => {
  const settings = { deny: '', ttsMs: null, noVoice: false };
  const recognisers = [];

  class FakeRecognition {
    constructor() {
      this.lang = '';
      this.continuous = false;
      this.interimResults = false;
      this.maxAlternatives = 1;
      this.active = false;
      this.results = [];
      this.open = false; // the last result is still interim
      recognisers.push(this);
    }

    start() {
      if (this.active) throw new DOMException('recognition has already started', 'InvalidStateError');
      if (settings.deny) {
        setTimeout(() => {
          this.onerror?.({ error: settings.deny });
          this.onend?.();
        }, 5);
        return;
      }
      this.active = true;
      setTimeout(() => this.onstart?.(), 5);
    }

    abort() {
      if (!this.active) return;
      this.active = false;
      setTimeout(() => this.onend?.(), 5);
    }

    stop() {
      this.abort();
    }
  }

  const live = () => [...recognisers].reverse().find((recogniser) => recogniser.active) || null;

  const synth = {
    speaking: false,
    pending: false,
    said: [],
    current: null,
    timer: null,
    getVoices() {
      if (settings.noVoice) return [];
      return [{ name: 'Google हिन्दी', lang: 'hi-IN', localService: false, default: false, voiceURI: 'Google हिन्दी' }];
    },
    speak(utterance) {
      this.said.push(utterance.text);
      if (settings.noVoice) {
        // A device with no Hindi voice: the browser "finishes" at once without a sound.
        setTimeout(() => utterance.onend?.({}), 0);
        return;
      }
      this.current = utterance;
      this.speaking = true;
      const duration = settings.ttsMs ?? Math.min(900, 250 + utterance.text.length * 8);
      this.timer = setTimeout(() => {
        this.speaking = false;
        this.current = null;
        utterance.onend?.({});
      }, duration);
    },
    cancel() {
      clearTimeout(this.timer);
      const utterance = this.current;
      this.current = null;
      this.speaking = false;
      if (utterance) setTimeout(() => utterance.onerror?.({ error: 'interrupted' }), 0);
    },
    addEventListener() {},
    removeEventListener() {},
  };

  class FakeUtterance {
    constructor(text) {
      this.text = text;
      this.lang = '';
      this.rate = 1;
      this.pitch = 1;
      this.voice = null;
    }
  }

  window.SpeechRecognition = FakeRecognition;
  window.webkitSpeechRecognition = FakeRecognition;
  window.SpeechSynthesisUtterance = FakeUtterance;
  Object.defineProperty(window, 'speechSynthesis', { get: () => synth, configurable: true });

  window.__fake = {
    settings,
    /** The recogniser hears these words. Several texts are alternatives, best first. */
    hear(texts, { final = true, confidence = 0.9 } = {}) {
      const recogniser = live();
      if (!recogniser) return false;
      const list = Array.isArray(texts) ? texts : [texts];
      const result = list.map((transcript, i) => ({ transcript, confidence: i === 0 ? confidence : 0 }));
      result.isFinal = final;
      let index;
      if (recogniser.open) {
        while (recogniser.results.length > 1 && !recogniser.results[recogniser.results.length - 2].isFinal) {
          recogniser.results.pop(); // pieces of the same phrase collapse into one result
        }
        index = recogniser.results.length - 1;
        recogniser.results[index] = result;
      } else {
        recogniser.results.push(result);
        index = recogniser.results.length - 1;
      }
      recogniser.open = !final;
      recogniser.onresult?.({ resultIndex: index, results: recogniser.results });
      return true;
    },
    /** A phrase still being spoken, split into two pieces the way Chrome reports it. */
    hearInPieces(firstPart, secondPart) {
      const recogniser = live();
      if (!recogniser) return false;
      const piece = (transcript) => {
        const result = [{ transcript, confidence: 0 }];
        result.isFinal = false;
        return result;
      };
      const start = recogniser.open ? recogniser.results.length - 1 : recogniser.results.length;
      recogniser.results.length = start;
      recogniser.results.push(piece(firstPart), piece(secondPart));
      recogniser.open = true;
      recogniser.onresult?.({ resultIndex: start + 1, results: recogniser.results });
      return true;
    },
    /** The recogniser stops with an error, as Chrome does for silence or a lost connection. */
    fail(error) {
      const recogniser = live();
      if (!recogniser) return false;
      recogniser.active = false;
      recogniser.onerror?.({ error });
      setTimeout(() => recogniser.onend?.(), 5);
      return true;
    },
    recognisers: () => recognisers.length,
    listening: () => Boolean(live()),
    options: () => {
      const recogniser = live();
      return recogniser
        ? { lang: recogniser.lang, continuous: recogniser.continuous, interim: recogniser.interimResults, alternatives: recogniser.maxAlternatives }
        : null;
    },
    speaking: () => synth.speaking,
    said: () => synth.said.slice(),
  };
})();
