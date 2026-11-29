// Shared helpers for the browser checks.
//
// These run the real page in real Chrome. They are kept apart from the unit
// tests because they need two things the app itself does not:
//   npm install --no-save playwright-core     (drives the browser)
//   Google Chrome                              (set CHROME_PATH if it is not found)
//
// By default they start the app themselves (node server/server.js, no keys, no
// .env). Set BASE_URL to point them at a running copy instead, for example the
// Docker container:  BASE_URL=http://localhost:3000/ node tests/browser/flow.mjs

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';

export { sleep };

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

export async function startApp(port) {
  if (process.env.BASE_URL) return { base: process.env.BASE_URL, stop: () => {} };
  const child = spawn(process.execPath, ['server/server.js'], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, PORT: String(port) }, // deliberately nothing else: no keys, no .env
    stdio: 'ignore',
  });
  const base = `http://localhost:${port}/`;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const response = await fetch(`${base}api/health`);
      if (response.ok) break;
    } catch {
      // not up yet
    }
    await sleep(100);
  }
  return { base, stop: () => child.kill() };
}

export async function launch() {
  const executablePath = process.env.CHROME_PATH || undefined;
  return chromium.launch({
    executablePath,
    channel: executablePath ? undefined : 'chrome',
    headless: true,
    args: ['--no-sandbox', '--no-proxy-server'],
  });
}

/** Open the app in a fresh browser profile and collect anything that goes wrong. */
export async function openPage(browser, base, { viewport = { width: 1280, height: 860 }, init } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('requestfailed', (request) => errors.push(`requestfailed: ${request.url()}`));
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`http ${response.status()}: ${response.url()}`);
  });
  if (init) await page.addInitScript(init);
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  return { context, page, errors };
}

export const screenOf = (page) => page.evaluate(() => document.body.dataset.screen);
export const textOf = (page, selector) =>
  page.evaluate((s) => document.querySelector(s)?.textContent?.trim() ?? '', selector);
export const stepOf = async (page) => Number.parseInt((await textOf(page, '#count')).split('/')[0], 10) || 0;
export const savedFeeds = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('aaramse.log.v1') || '[]').filter((entry) => !entry.sample));

export function reporter() {
  const results = [];
  return {
    check(name, ok, detail = '') {
      results.push({ name, ok });
      console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  -> ${detail}` : ''}`);
    },
    finish() {
      const failed = results.filter((result) => !result.ok);
      console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
      return failed.length === 0 ? 0 : 1;
    },
  };
}
