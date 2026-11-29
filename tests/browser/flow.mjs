// Browser check 1: the whole flow in real Chrome, with no microphone.
//
// It uses the "No microphone?" panel on the page, which sends typed words down
// the same path as speech. This is what someone testing the app on a machine
// without a working microphone would do.
//
//   node tests/browser/flow.mjs            (optionally: SHOTS=/some/folder to save screenshots)

import { startApp, launch, openPage, screenOf, textOf, stepOf, savedFeeds, reporter, sleep } from './common.mjs';

const { check, finish } = reporter();
const app = await startApp(3111);
const browser = await launch();
const SHOTS = process.env.SHOTS || '';

async function say(page, words) {
  await page.fill('#type-input', words);
  await page.press('#type-input', 'Enter');
  await sleep(120);
}
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : null);

// ------------------------------------------------------------------ laptop
{
  const { context, page, errors } = await openPage(browser, app.base);

  check('the main screen is the app, not a default server page', (await page.title()).includes('Aaram Se') && (await screenOf(page)) === 'start');
  check('the Start button is visible without scrolling', await page.locator('#start-button').isVisible() && (await page.locator('#start-button').boundingBox()).y < 700);
  check('the eight steps are listed', (await page.locator('#preview li').count()) === 8);
  check('the bundled Devanagari font is loaded', await page.evaluate(() => document.fonts.check('600 20px "Anek Devanagari"', 'आराम से')));
  check('the AI helper reports "key not set"', /key not set/i.test(await textOf(page, '#fact-helper')), await textOf(page, '#fact-helper'));
  check('the feed record stays in the browser', /only in this browser/i.test(await textOf(page, '#fact-data')));
  await shot(page, '01-start');

  await page.click('#start-button');
  await sleep(300);
  check('Start leads to the home screen', (await screenOf(page)) === 'home', await textOf(page, '#home-hi'));
  await shot(page, '02-home');

  await say(page, 'khana dena hai');
  check('"khana dena hai" starts a feed at step 1', (await screenOf(page)) === 'task' && (await stepOf(page)) === 1, await textOf(page, '#line-hi'));
  check('the screen shows what she can say', (await textOf(page, '#hints-words')).includes('हो गया') && (await textOf(page, '#danger-hi')).includes('खाँसी'));
  await shot(page, '03-step-1');

  await say(page, 'aaj mausam achha hai');
  check('small talk does not move the step', (await stepOf(page)) === 1, await textOf(page, '#heard-meaning'));
  await say(page, 'dobara');
  check('"dobara" repeats the step', (await textOf(page, '#said-hi')).includes('हाथ धो'));
  await say(page, 'ruko');
  check('"ruko" pauses', (await textOf(page, '#line-hi')).includes('रुकी') && (await textOf(page, '#hints-words')).includes('आगे चलो'));
  await shot(page, '04-paused');
  await say(page, 'aage chalo');
  check('"aage chalo" carries on', (await textOf(page, '#line-hi')).includes('हाथ धो'));

  await say(page, 'हो गया');
  check('"ho gaya" moves to step 2', (await stepOf(page)) === 2);
  await page.check('#unsure-toggle');
  await say(page, 'ho gaya');
  check('a low-confidence "ho gaya" is confirmed aloud, not accepted', (await stepOf(page)) === 2 && (await textOf(page, '#line-hi')).includes('हाँ'), await textOf(page, '#line-hi'));
  await shot(page, '05-confirm');
  await page.uncheck('#unsure-toggle');
  await say(page, 'haan');
  check('"haan" confirms and moves to step 3, the tube mark', (await stepOf(page)) === 3, await textOf(page, '#line-hi'));
  await shot(page, '06-step-3');
  await say(page, 'ho gaya');
  check('"ho gaya" is not accepted as an answer to a yes/no check', (await stepOf(page)) === 3, await textOf(page, '#said-hi'));
  await say(page, 'haan');
  check('"haan" moves to step 4', (await stepOf(page)) === 4);
  await say(page, 'paani daal diya');
  check('"paani daal diya" moves to step 5', (await stepOf(page)) === 5);
  await say(page, 'dawai bhi de doon?');
  check('a medical question is refused and the step stays', (await stepOf(page)) === 5 && (await textOf(page, '#said-hi')).includes('नर्स'), await textOf(page, '#said-en'));
  await say(page, 'feed done ho gaya');
  check('mixed "feed done ho gaya" moves to step 6', (await stepOf(page)) === 6);
  await say(page, 'ho gail');
  check('Bhojpuri "ho gail" moves to step 7, the amount', (await stepOf(page)) === 7, await textOf(page, '#line-hi'));
  await say(page, '900 ml');
  check('900 ml is refused', (await textOf(page, '#said-hi')).includes('फिर से'), await textOf(page, '#said-hi'));
  await say(page, 'do sau ml');
  check('"do sau ml" is read back before saving', (await textOf(page, '#line-hi')).includes('200') && (await savedFeeds(page)).length === 0, await textOf(page, '#line-hi'));
  await shot(page, '07-amount');
  await say(page, 'haan');
  check('"haan" saves the feed and gives the next times', (await stepOf(page)) === 8 && (await textOf(page, '#line-hi')).includes('करवट'), await textOf(page, '#line-hi'));
  await shot(page, '08-last-step');
  const saved = await savedFeeds(page);
  check('the feed is saved in the browser', saved.length === 1 && saved[0].ml === 200 && saved[0].status === 'completed', JSON.stringify(saved));

  await page.waitForFunction(() => document.body.dataset.screen === 'home', null, { timeout: 30000 }).catch(() => {});
  check('after the last line it returns home and shows the reminders', (await screenOf(page)) === 'home' && !(await page.locator('#next').isHidden()), await textOf(page, '#next'));
  await shot(page, '09-home-after');

  await say(page, 'is hafte ka haal batao');
  check('the weekly record is read out', (await screenOf(page)) === 'record' && (await textOf(page, '#record-hi')).includes('6 बार'), await textOf(page, '#record-hi'));
  check('the record lists 7 feeds', (await page.locator('#feeds li').count()) === 7);
  await shot(page, '10-record');
  await say(page, 'theek hai');
  check('"theek hai" goes back home', (await screenOf(page)) === 'home');

  // Danger words
  await say(page, 'khana dena hai');
  for (const words of ['ho gaya', 'ho gaya', 'haan', 'ho gaya']) await say(page, words);
  check('a second feed reaches step 5', (await stepOf(page)) === 5);
  await say(page, 'खाँसी आ रही है');
  check('"khaansi aa rahi hai" stops the feed at once', (await screenOf(page)) === 'stop' && (await textOf(page, '#stop-hi')).includes('रोक'), await textOf(page, '#stop-hi'));
  check('the call button dials the default number', (await page.getAttribute('#call-button', 'href')) === 'tel:108');
  await shot(page, '11-stop');
  const stopped = (await savedFeeds(page)).filter((entry) => entry.status === 'stopped');
  check('the stop is recorded with its step', stopped.length === 1 && stopped[0].step === 5, JSON.stringify(stopped));
  await page.click('#stop-back');
  check('back from the stop screen', (await screenOf(page)) === 'home');

  await say(page, 'khana dena hai');
  for (const words of ['ho gaya', 'ho gaya', 'nahi']) await say(page, words);
  check('"nahi" at the tube mark stops before any feed is given', (await screenOf(page)) === 'stop' && (await textOf(page, '#stop-hi')).includes('मत दीजिए'), await textOf(page, '#stop-hi'));
  await say(page, 'theek hai');

  await page.click('#due-turn');
  await sleep(200);
  check('the turn reminder is spoken when due', (await textOf(page, '#said-hi')).includes('करवट'), await textOf(page, '#said-hi'));

  await sleep(300);
  check('no console or network errors on a laptop', errors.length === 0, errors.join(' | '));
  await context.close();
}

// ------------------------------------------------------------------- phone
{
  const { context, page, errors } = await openPage(browser, app.base, { viewport: { width: 390, height: 844 } });
  check('phone: the Start button is on the first screen', (await page.locator('#start-button').boundingBox()).y < 700);
  await shot(page, '20-phone-start');
  await page.click('#start-button');
  await sleep(250);
  await shot(page, '21-phone-home');
  await page.click('button[data-say="खाना देना है"]');
  await sleep(250);
  check('phone: tapping the phrase starts a feed', (await screenOf(page)) === 'task');
  await shot(page, '22-phone-step-1');
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  check('phone: nothing scrolls sideways', !sideways);
  check('no console or network errors on a phone', errors.length === 0, errors.join(' | '));
  await context.close();
}

await browser.close();
app.stop();
process.exit(finish());
