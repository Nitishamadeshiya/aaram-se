# Aaram Se (आराम से)

[![CI](https://github.com/Nitishamadeshiya/aaram-se/actions/workflows/ci.yml/badge.svg)](https://github.com/Nitishamadeshiya/aaram-se/actions/workflows/ci.yml)

**A nurse's voice that talks a family caregiver through tube feeding at home, one step at a time, in Hindi, while her hands are busy.**

When a stroke or head-injury patient is sent home bedridden, someone in the family becomes the nurse. She has a syringe in one hand and the feeding tube in the other, so she cannot hold a leaflet or scrub through a video. Aaram Se ("take your time") speaks one instruction, waits until she says **"ho gaya"**, and only then gives the next one. If she says **"khaansi aa rahi hai"** (she is coughing), it stops the feed at once and tells her to call the hospital.

Built for **India Runs on Voice** (Scaler × Wispr Flow), Round 2. Theme: **Healthcare access**. It extends our Round 1 idea.

![Four screens of Aaram Se: the start screen, the tube-mark check at step 3 of 8, the amount being read back, and the red stop screen](docs/screens.png)

## Run it

```bash
git clone https://github.com/Nitishamadeshiya/aaram-se.git
cd aaram-se
docker compose up
```

Open **http://localhost:3000** in **Google Chrome**, press **शुरू करें (Start)** and allow the microphone.

- No `.env` file is needed and there are no keys to add. Listening and speaking use what Chrome already has.
- Live link, the same prototype served as plain files from this repository's `gh-pages` branch: **https://nitishamadeshiya.github.io/aaram-se/**
- Without Docker: `npm start` (Node 20 or newer, nothing to install).
- No microphone, or no Hindi? Use the panel **"No microphone? Type what you would say"** beside the app. Typed words and the phrase buttons go through exactly the same rules as speech. English commands such as "start the feed", "done" and "she is coughing" work too.

## Try the whole flow in two minutes

| Say | What happens |
| --- | --- |
| **"Khana dena hai"** | The feed starts. Step 1 of 8 is spoken and shown: wash your hands. |
| **"Ho gaya"** | Next step. Also understood: "ho gail" (Bhojpuri), "kar diya", "done", "feed done ho gaya". |
| **"Dobara"** | The step is said again. |
| **"Ruko"**, then **"Aage chalo"** | It waits, silently, until you are ready. |
| **"Haan"** or **"Nahi"** at step 3 | Step 3 asks if the mark on the tube is in its place. "Nahi" stops before any feed is given. |
| **"Do sau ml"** at step 7 | It reads the amount back ("200 ml likh loon?") and saves only after "haan". |
| **"Khaansi aa rahi hai"** at any moment | The red stop screen, at once: stop the feed, close the tube, keep the head raised, call the hospital. |
| **"Is hafte ka haal batao"** | This week's record is read out: feeds given, total ml, feeds stopped. |

After the last step it tells her when the next feed is due and when to turn the patient, as clock times in Hindi ("agla khana shaam paanch baje").

## When things go wrong

Voice in a real home is messy. This is where most of the work went.

| Situation | What the app does |
| --- | --- |
| It is not sure she said "ho gaya" (low confidence, a second-guess transcript, or a long sentence that merely contains the words) | It never moves on. It asks: "Aapne 'ho gaya' bola? 'Haan' boliye." |
| She says a danger word while the app is still talking, or the word is only half-heard | It stops immediately. Danger words are checked on every partial result and bypass every other rule. |
| The app hears its own voice through the microphone (its prompts contain "ho gaya", and its question "nishaan apni jagah par hai?" reads as the answer "yes") | Ignored, quietly. Anything that starts while it is speaking, or is a late copy of its last sentence, is treated as its own voice. A quick reply joined to the end of its sentence ("...par hai" + "haan") is separated and kept. See `public/js/echo.js`. |
| She says "ho gaya" while the app is still talking | Not acted on, and the "सुना" line tells her so: say it again. While it talks, only danger words and "ruko" get through. |
| Television or other people talking | Three stray phrases get one reminder. After a second failure it says once that it cannot hear clearly, puts answer buttons on screen, lets a touch anywhere count as "ho gaya", and stops repeating itself for the rest of that feed. |
| A minute of silence | One gentle reminder per step, then quiet. At the slow feeding step the reminder is "Aaram se dijiye, jaldi nahi hai." |
| A wrong or impossible amount ("900 ml") | Amounts outside 50 to 500 ml are asked again. "Nahi, dedh sau" while confirming replaces the number. |
| A medical question ("dawai bhi de doon?") | It refuses in a fixed sentence ("Iska jawab main nahi de sakti. Nurse se poochhiye.") and repeats the step. |
| Microphone refused, missing, or the page is not on https or localhost | It says so aloud and on screen, and the on-screen answers take over from the first step. |
| Chrome stops listening after a silence, or the speech service drops | Listening is restarted automatically. After three failed tries it says the microphone is not working, keeps trying every five seconds, and clears the notice as soon as it hears her again. |
| The device has no Hindi voice | Every line is still shown large in Hindi, in Roman letters and in English, for as long as it would take to say. |

Two rules sit above all of these and are written at the top of `public/js/flow.js`:

1. Never move to the next step on a guess.
2. A danger word stops the feed immediately, however unsure the recogniser is.

## How it is built

```
microphone -> speech.js -> echo.js -> intent.js -> flow.js -> effects -> speech.js -> speaker
              (hear)       (whose     (one label   (what              (say, save,
                            voice?)    from a       happens            show)
                                       fixed list)  next)
```

| File | Lines | What it does |
| --- | ---: | --- |
| `public/js/script.js` | 226 | **Every sentence the app can speak.** Nothing is generated at run time, so a nurse can read one file and approve or correct every word. |
| `public/js/intent.js` | 374 | Turns heard text into one of 14 labels using word lists for Devanagari, Roman Hindi, regional forms and English. Parses amounts such as "dedh sau", "ढाई सौ", "200ml", "two hundred". No AI model. |
| `public/js/flow.js` | 469 | The whole conversation as one pure function: `reduce(state, event) -> { state, effects }`. No microphone, screen or storage inside it, so tests walk a full feed without a browser. |
| `public/js/echo.js` | 78 | Tells the app's own voice from the caregiver's. |
| `public/js/speech.js` | 322 | Chrome's speech recognition (hi-IN) and speech synthesis, with restart, back-off, an echo guard and a watchdog for browsers that never report the end of a sentence. |
| `public/js/app.js` | 757 | Connects the pieces and draws the screen. |
| `public/js/store.js`, `hindi-time.js` | 191 | The feed record in the browser's own storage, and clock times spoken the way they are said ("saadhe paanch", "dhai"). |
| `server/server.js`, `helper.js` | 305 | A web server with no dependencies: static files, `/api/health`, `/api/config`, and the optional AI helper. |

About 3,800 lines of app code and 1,700 lines of tests, all written for this hackathon. There is no framework, no build step and no `npm install`. The only third-party file is the bundled font, Anek Devanagari (SIL Open Font License), included so Hindi renders on machines that have no Devanagari font.

### What it depends on

| Part | Uses | Key needed | If it stops working |
| --- | --- | --- | --- |
| Listening | The browser's speech recognition. In Chrome the sound is sent to Google to be turned into text. | No | The app says the microphone is not working and the on-screen answers take over. `speech.js` is the only file that would change to use another recogniser. |
| Speaking | The browser's Hindi voice | No | The words stay on screen. The script is 31 fixed sentences, so they can be recorded once by a real nurse. |
| Understanding | Word lists in `intent.js` | No | Nothing outside the app to fail. |
| AI helper (optional) | Any OpenAI-compatible chat endpoint | Only if you turn it on | The app shows "key not set" for this one feature and works fully without it. |

The optional helper only ever returns a label from the fixed list for a phrase the word lists did not recognise. A "done" or "yes" that comes from it is always confirmed aloud first, and it cannot write a sentence that the app will speak.

## Environment variables

None are required. `.env.example` lists every variable with a placeholder. The placeholder values themselves count as "not set", so copying the file unchanged is safe.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Port for `npm start`. Docker always serves on 3000. |
| `HOSPITAL_PHONE` | `108` | Number dialled by the red "call the hospital" button. |
| `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` | empty | Turn on the optional AI helper. All three are needed. |

## Tests

```bash
npm test                      # 76 unit tests, no browser, no packages
```

The unit tests cover the word lists, amounts, the flow (both rules, every branch above), the echo guard, spoken times, storage and the server. One of them takes every sentence the app can speak, cuts it into every possible run of words, and checks that none could stop or pause the app by itself.

Two browser checks run the real page in real Chrome:

```bash
npm install --no-save playwright-core
node tests/browser/flow.mjs   # 42 checks: the whole flow through the typed-input panel
node tests/browser/voice.mjs  # 47 checks: the voice loop, with a stand-in for Chrome's speech engine
```

`voice.mjs` plays the microphone. It feeds the app the caregiver's words and also the app's own voice coming back as echo, at exact moments, and checks that the app never answers itself, that "khaansi" cuts in while it is talking, and that listening restarts when Chrome drops it.

On every push, [GitHub Actions](.github/workflows/ci.yml) runs the unit tests, then starts the app with `docker compose up` with no `.env` file and runs both browser checks against the container.

## Safety, privacy and honest limits

- **This is a prototype, not a medical device, and it must not be used with a real patient yet.** The eight steps are demo content based on published home tube-feeding leaflets. They must be replaced by the checklist of the patient's own hospital. For example, step 3 here only looks at the mark on the tube; NHS leaflets in the UK also ask for a pH-paper test of stomach fluid before every feed. Which check to use is a clinical decision, which is why the script is one file.
- The app never writes medical advice of its own. It can only say the sentences in `script.js`.
- After a stop it does not resume the feed. It tells her to call the hospital and waits.
- The feed record stays in the browser. There are no accounts and no database.
- Chrome's speech recognition sends audio to Google. A real deployment needs consent wording for that, or a recogniser that runs elsewhere.
- Tested in desktop Chrome with a stand-in speech engine and by typed input. Android Chrome handles continuous listening differently; the code takes one phrase at a time there, but that path has not been tested on a phone.
- Hindi and English only in this build. The word lists already accept some Bhojpuri and mixed-language phrases.

## Sources

Home tube-feeding steps and warning signs:

- Frimley Health NHS Foundation Trust, "Your guide to NG tube feeding": https://www.fhft.nhs.uk/patients-and-visitors/patient-information-library/your-guide-ng-tube-feeding
- Kent Community Health NHS Foundation Trust, "Nasogastric feeding tube": https://www.kentcht.nhs.uk/leaflet/nasogastric-feeding-tube/
- UMass Memorial Health, "Discharge Instructions: Checking Placement of Nasogastric (NG) Feeding Tube": https://www.ummhealth.org/health-library/discharge-instructions-checking-placement-of-nasogastric-ng-feeding-tube

The problem, the people it is for and the launch plan are in the pitch deck: [`docs/Aaram-Se-pitch-deck.pdf`](docs/Aaram-Se-pitch-deck.pdf). The script for the three-minute demo video is in [`docs/demo-video-script.md`](docs/demo-video-script.md).

## Licence

MIT for the code (see `LICENSE`). The font in `public/fonts` is under the SIL Open Font License (see `public/fonts/OFL.txt`).
