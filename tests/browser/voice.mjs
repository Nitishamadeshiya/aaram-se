// Browser check 2: the voice loop itself, in real Chrome.
//
// A real microphone cannot be automated, so fake-speech.js stands in for
// Chrome's recogniser and voice. The app's own code is untouched. The test
// plays the microphone: it "hears" the caregiver, and it also hears the app's
// own voice coming back as echo, at exact moments.
//
//   node tests/browser/voice.mjs

import { readFileSync } from 'node:fs';
import { startApp, launch, openPage, screenOf, textOf, stepOf, savedFeeds, reporter, sleep } from './common.mjs';

const fakeSpeech = readFileSync(new URL('./fake-speech.js', import.meta.url), 'utf8');
const { check, finish } = reporter();
const app = await startApp(3112);
const browser = await launch();

const hear = (page, texts, options = {}) => page.evaluate(([t, o]) => window.__fake.hear(t, o), [texts, options]);
const setTts = (page, ms) => page.evaluate((value) => { window.__fake.settings.ttsMs = value; }, ms);
const lastSaid = async (page) => (await page.evaluate(() => window.__fake.said())).at(-1) || '';
/** Why the app last chose not to act on something it heard: 'echo', 'spoke-over' or ''. */
const ignoredAs = (page) => page.evaluate(() => document.getElementById('heard-row').dataset.ignored || '');
const untilSilent = (page) => page.waitForFunction(() => !window.__fake.speaking(), null, { timeout: 15000 });
const untilSpeaking = (page) => page.waitForFunction(() => window.__fake.speaking(), null, { timeout: 5000 });
/** Wait until the app has finished talking and its echo window has passed. */
async function settle(page) {
  await sleep(40);
  await untilSilent(page);
  await sleep(1150);
}
/** The caregiver speaks, well after the app has finished. */
async function tell(page, texts, options) {
  await settle(page);
  await hear(page, texts, options);
  await sleep(60);
}
/** The recogniser picks up the app's own voice: it starts while the app talks and is finalised after. */
async function echo(page, first, whole, lateBy = 700) {
  await untilSpeaking(page);
  await hear(page, first, { final: false });
  await untilSilent(page);
  await sleep(lateBy);
  await hear(page, whole);
  await sleep(60);
}

// ---------------------------------------------------------- one whole feed
{
  const { context, page, errors } = await openPage(browser, app.base, { init: fakeSpeech });
  await setTts(page, 1300);

  await page.click('#start-button');
  await sleep(100);
  const options = await page.evaluate(() => window.__fake.options());
  check('Start turns the recogniser on: Hindi, continuous, interim results, 3 alternatives',
    options && options.lang === 'hi-IN' && options.continuous === true && options.interim === true && options.alternatives === 3, JSON.stringify(options));
  check('the app greets her aloud', (await lastSaid(page)).includes('नमस्ते'), await lastSaid(page));
  check('status shows the app is speaking', (await textOf(page, '#status-text')) === 'बोल रही हूँ');
  await settle(page);
  check('then status shows it is listening', (await textOf(page, '#status-text')) === 'सुन रही हूँ');

  await hear(page, 'खाना देना', { final: false });
  await hear(page, 'खाना देना है');
  await sleep(60);
  check('spoken "khana dena hai" starts the feed', (await screenOf(page)) === 'task' && (await stepOf(page)) === 1);

  // The recogniser hears the app's own introduction, which contains "ho gaya".
  await untilSpeaking(page);
  await hear(page, 'ठीक है आठ स्टेप', { final: false });
  await hear(page, 'ठीक है आठ स्टेप हैं');
  await hear(page, 'हर स्टेप के बाद हो गया', { final: false });
  await hear(page, 'हर स्टेप के बाद हो गया बोलिए');
  await sleep(60);
  check('its own "ho gaya boliye", heard while it is talking, is ignored', (await stepOf(page)) === 1 && (await ignoredAs(page)) === 'echo', await ignoredAs(page));
  check('and the "heard" line still shows what she last said, not the app\'s own words', (await textOf(page, '#heard-text')).includes('खाना देना है'), await textOf(page, '#heard-text'));
  await hear(page, 'पहले साबुन', { final: false });
  await untilSilent(page);
  await sleep(700);
  await hear(page, 'पहले साबुन से हाथ धो लीजिए');
  await sleep(60);
  check('the end of its own sentence, arriving late, is ignored', (await stepOf(page)) === 1 && (await ignoredAs(page)) === 'echo', await ignoredAs(page));

  await tell(page, 'दोबारा');
  await untilSpeaking(page);
  await hear(page, 'हो गया');
  await sleep(80);
  check('her own "ho gaya", said over the app, is not acted on, and she is told why',
    (await stepOf(page)) === 1 && (await ignoredAs(page)) === 'spoke-over' && (await textOf(page, '#heard-meaning')).includes('say it again'), await textOf(page, '#heard-meaning'));

  await tell(page, 'हो गया');
  check('her "ho gaya" moves to step 2', (await stepOf(page)) === 2);

  // A quick reply with no echo (headphones): it begins 200 ms after the app stops.
  await untilSpeaking(page);
  await untilSilent(page);
  await sleep(200);
  await hear(page, 'हो', { final: false });
  await sleep(600);
  await hear(page, 'हो गया');
  await sleep(60);
  check('a quick, clean "ho gaya" right after the app stops is accepted', (await stepOf(page)) === 3);

  // Step 3 asks "is the mark in its place?". Heard back, those words read as "yes".
  await echo(page, 'नाक के पास', 'नाक के पास ट्यूब का निशान देखिए निशान अपनी जगह पर है');
  check('its own question is never taken as the answer "yes"', (await stepOf(page)) === 3 && (await ignoredAs(page)) === 'echo', await ignoredAs(page));

  // Only the tail is caught, by a recogniser that restarted late.
  await tell(page, 'दोबारा');
  await untilSpeaking(page);
  await untilSilent(page);
  await sleep(560); // after the half-second guard, inside the one-second echo window
  await hear(page, 'जगह पर है');
  await sleep(60);
  check('the tail of its question, caught alone, is not an answer either', (await stepOf(page)) === 3 && (await ignoredAs(page)) === 'echo', await ignoredAs(page));

  // She answers at once, so the recogniser joins her "haan" to the app's question.
  await tell(page, 'दोबारा');
  await echo(page, 'नाक के पास', 'नाक के पास ट्यूब का निशान देखिए निशान अपनी जगह पर है हाँ', 560);
  check('her "haan", joined to the app\'s question, is separated and accepted', (await stepOf(page)) === 4, await textOf(page, '#heard-text'));

  // "ruko" while the app is talking.
  await untilSpeaking(page);
  await hear(page, 'रुको');
  await sleep(150);
  check('"ruko" gets through while the app is talking', (await textOf(page, '#line-hi')).includes('रुकी'), await textOf(page, '#line-hi'));
  await echo(page, 'ठीक है मैं', 'तैयार हों तो आगे चलो बोलिए');
  check('its own "aage chalo boliye" does not un-pause it', (await textOf(page, '#line-hi')).includes('रुकी') && (await ignoredAs(page)) === 'echo', await ignoredAs(page));
  await tell(page, 'आगे चलो');
  check('her "aage chalo" carries on at step 4', (await stepOf(page)) === 4 && (await textOf(page, '#line-hi')).includes('सिरिंज'));

  // Low confidence, and the echo of the confirmation question.
  await tell(page, 'हो गया', { confidence: 0.4 });
  check('a low-confidence "ho gaya" is confirmed aloud', (await stepOf(page)) === 4 && (await lastSaid(page)).includes('हाँ'), await lastSaid(page));
  await echo(page, 'आपने हो गया', 'आपने हो गया बोला हां बोलिए');
  check('its own "haan boliye" does not confirm for her', (await stepOf(page)) === 4 && (await ignoredAs(page)) === 'echo', await ignoredAs(page));
  await tell(page, 'हाँ');
  check('her "haan" confirms: step 5', (await stepOf(page)) === 5);

  // The right words arrive as the recogniser's second guess.
  await tell(page, ['ओ गया', 'हो गया']);
  check('a second-guess "ho gaya" is confirmed aloud, not trusted', (await stepOf(page)) === 5 && (await lastSaid(page)).includes('हाँ'));
  await tell(page, 'हाँ');
  check('confirmed: step 6', (await stepOf(page)) === 6);

  // Chrome ends recognition after a silence. The app must start it again.
  await settle(page);
  const before = await page.evaluate(() => window.__fake.recognisers());
  await page.evaluate(() => window.__fake.fail('no-speech'));
  await sleep(500);
  check('when Chrome stops listening after a silence, the app starts it again',
    (await page.evaluate(() => window.__fake.recognisers())) === before + 1 && (await page.evaluate(() => window.__fake.listening())));
  await hear(page, 'हो गया');
  await sleep(60);
  check('and she is still heard: step 7', (await stepOf(page)) === 7);

  // The amount. Heard back, "200 ml likh loon?" reads as her repeating the amount.
  await tell(page, '200ml');
  check('"200 ml" is read back', (await lastSaid(page)).includes('200') && (await textOf(page, '#line-hi')).includes('200'));
  await echo(page, '200 एमएल', '200 ml लिख लूं');
  check('its own "200 ml likh loon?" does not save the feed', (await savedFeeds(page)).length === 0 && (await stepOf(page)) === 7 && (await ignoredAs(page)) === 'echo', await ignoredAs(page));
  await tell(page, 'हाँ');
  const saved = await savedFeeds(page);
  check('her "haan" saves 200 ml', saved.length === 1 && saved[0].ml === 200, JSON.stringify(saved));
  check('the last step speaks the two clock times', (await lastSaid(page)).includes('अगला खाना') && (await lastSaid(page)).includes('करवट'), await lastSaid(page));
  await page.waitForFunction(() => document.body.dataset.screen === 'home', null, { timeout: 20000 }).catch(() => {});
  check('when the last line has been spoken it returns home', (await screenOf(page)) === 'home');

  // A danger word, half-heard, while the app is talking.
  await tell(page, 'खाना देना है');
  for (const words of ['हो गया', 'हो गया', 'हाँ', 'हो गया']) await tell(page, words);
  check('a second feed reaches step 5', (await stepOf(page)) === 5);
  await tell(page, 'दोबारा');
  await untilSpeaking(page);
  await hear(page, 'अब खाना धीरे खांसी', { final: false });
  await sleep(100);
  check('"khaansi", half-heard while the app is talking, stops the feed at once', (await screenOf(page)) === 'stop' && (await lastSaid(page)).includes('रोक'), await lastSaid(page));
  check('the stop is recorded', (await savedFeeds(page)).filter((entry) => entry.status === 'stopped').length === 1);
  await echo(page, 'अभी खाना', 'हॉस्पिटल को फोन कीजिए');
  await tell(page, 'ठीक है');
  check('"theek hai" leaves the stop screen', (await screenOf(page)) === 'home');

  // The speech service drops out, then comes back.
  await settle(page);
  for (let i = 0; i < 3; i += 1) {
    await page.waitForFunction(() => window.__fake.listening(), null, { timeout: 8000 });
    await page.evaluate(() => window.__fake.fail('network'));
    await sleep(120);
  }
  check('three network failures: the app says so aloud and on screen', (await lastSaid(page)).includes('माइक बंद') && (await textOf(page, '#notice')).includes('speech service'), await textOf(page, '#notice'));
  await untilSilent(page);
  check('and the status shows the microphone is off', (await textOf(page, '#status-text')) === 'माइक बंद', await textOf(page, '#status-text'));
  await page.waitForFunction(() => window.__fake.listening(), null, { timeout: 9000 });
  await settle(page);
  await hear(page, 'इस हफ्ते का हाल बताओ');
  await sleep(80);
  check('when the service comes back the notice clears and she is heard', (await page.locator('#notice').isHidden()) && (await screenOf(page)) === 'record', await textOf(page, '#record-hi'));

  check('no console or network errors', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ----------------------------------------------- microphone permission denied
{
  const { context, page, errors } = await openPage(browser, app.base, { init: fakeSpeech });
  await page.evaluate(() => { window.__fake.settings.deny = 'not-allowed'; });
  await page.click('#start-button');
  await sleep(200);
  check('microphone refused: the app says so, on screen and aloud',
    (await textOf(page, '#notice')).includes('blocked') && (await page.evaluate(() => window.__fake.said())).some((text) => text.includes('माइक बंद')), await textOf(page, '#notice'));
  await page.click('button[data-say="खाना देना है"]');
  await sleep(200);
  check('microphone refused: on-screen answers appear from the first step', await page.locator('#answers button').first().isVisible());
  await page.locator('#answers button').first().click();
  await sleep(150);
  check('microphone refused: the on-screen "ho gaya" moves to step 2', (await stepOf(page)) === 2);
  check('no errors with the microphone refused', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ------------------------------------------------------------ English mode
{
  const { context, page } = await openPage(browser, app.base, { init: fakeSpeech });
  await page.click('#start-button');
  await sleep(100);
  await page.selectOption('#language', 'en-IN');
  await sleep(500);
  const options = await page.evaluate(() => window.__fake.options());
  check('choosing English restarts the recogniser in en-IN', options && options.lang === 'en-IN', JSON.stringify(options));
  await tell(page, 'start the feed');
  await tell(page, 'done');
  check('English commands work: "start the feed", "done"', (await stepOf(page)) === 2);
  await tell(page, 'she is coughing');
  check('English danger word: "she is coughing"', (await screenOf(page)) === 'stop');
  await tell(page, 'theek hai');
  await tell(page, 'khana dena hai');
  await settle(page);
  await page.evaluate(() => window.__fake.hearInPieces('सांस', 'नहीं आ रही'));
  await sleep(80);
  check('a two-word danger phrase is caught mid-sentence, even when Chrome reports it in two pieces', (await screenOf(page)) === 'stop', await textOf(page, '#heard-text'));
  await context.close();
}

// ------------------------------------------------- a device with no Hindi voice
{
  const { context, page } = await openPage(browser, app.base, { init: fakeSpeech });
  await page.evaluate(() => { window.__fake.settings.noVoice = true; });
  await page.reload({ waitUntil: 'networkidle' });
  await page.evaluate(() => { window.__fake.settings.noVoice = true; });
  await page.click('#start-button');
  await sleep(300);
  for (const words of ['खाना देना है', 'हो गया', 'हो गया', 'हाँ', 'हो गया', 'हो गया', 'हो गया', '150 ml', 'हाँ']) {
    await sleep(700);
    await hear(page, words);
  }
  await sleep(1200);
  check('with no voice, the last step stays on screen long enough to read', (await screenOf(page)) === 'task' && (await stepOf(page)) === 8, await screenOf(page));
  await page.waitForFunction(() => document.body.dataset.screen === 'home', null, { timeout: 20000 }).catch(() => {});
  check('and then it returns home', (await screenOf(page)) === 'home');
  await context.close();
}

await browser.close();
app.stop();
process.exit(finish());
