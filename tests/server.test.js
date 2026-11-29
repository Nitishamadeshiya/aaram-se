// Tests for the server: it must start and show the app with no keys and no .env,
// and the optional AI helper must fail safe.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createServer, cleanPhone, resolvePublicPath } from '../server/server.js';
import { helperStatus, helperConfig, parseLabel } from '../server/helper.js';

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`));
  });
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

test('with no environment at all, the main screen is served', async () => {
  const server = createServer({ env: {} });
  const base = await listen(server);
  try {
    const response = await fetch(`${base}/`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/html/);
    const html = await response.text();
    assert.match(html, /Aaram Se/);
    assert.match(html, /id="start-button"/);
    assert.doesNotMatch(html, /Welcome to nginx|It works!/);
  } finally {
    await close(server);
  }
});

test('every file the page asks for is served with the right type', async () => {
  const server = createServer({ env: {} });
  const base = await listen(server);
  try {
    const files = {
      '/styles.css': /text\/css/,
      '/js/app.js': /text\/javascript/,
      '/js/flow.js': /text\/javascript/,
      '/js/echo.js': /text\/javascript/,
      '/js/intent.js': /text\/javascript/,
      '/js/speech.js': /text\/javascript/,
      '/js/script.js': /text\/javascript/,
      '/js/store.js': /text\/javascript/,
      '/js/hindi-time.js': /text\/javascript/,
      '/icon.svg': /image\/svg\+xml/,
      '/fonts/anek-devanagari-devanagari-wght-normal.woff2': /font\/woff2/,
      '/fonts/anek-devanagari-latin-wght-normal.woff2': /font\/woff2/,
    };
    for (const [file, type] of Object.entries(files)) {
      const response = await fetch(base + file);
      assert.equal(response.status, 200, file);
      assert.match(response.headers.get('content-type'), type, file);
      await response.arrayBuffer();
    }
  } finally {
    await close(server);
  }
});

test('health and config answer without keys, and report "key not set"', async () => {
  const server = createServer({ env: {} });
  const base = await listen(server);
  try {
    assert.deepEqual(await (await fetch(`${base}/api/health`)).json(), { ok: true, app: 'aaram-se' });
    assert.deepEqual(await (await fetch(`${base}/api/config`)).json(), {
      hospitalPhone: '108',
      llm: { enabled: false, reason: 'key not set' },
    });
    const classify = await fetch(`${base}/api/classify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'ho gaya' }),
    });
    assert.equal(classify.status, 503);
    assert.deepEqual(await classify.json(), { error: 'key not set' });
  } finally {
    await close(server);
  }
});

test('the placeholder values from .env.example count as "not set"', () => {
  const example = {
    LLM_API_KEY: 'your-api-key-here',
    LLM_BASE_URL: 'https://api.example.com/v1',
    LLM_MODEL: 'your-model-name',
  };
  assert.deepEqual(helperConfig(example), { key: '', baseUrl: '', model: '' });
  assert.deepEqual(helperStatus(example), { enabled: false, reason: 'key not set' });
  assert.deepEqual(helperStatus({ LLM_API_KEY: 'a-key-with-no-address' }), {
    enabled: false,
    reason: 'LLM_BASE_URL or LLM_MODEL not set',
  });
});

test('files outside public/ cannot be read', async () => {
  assert.equal(resolvePublicPath('/../package.json'), null);
  assert.equal(resolvePublicPath('/%2e%2e/%2e%2e/etc/passwd'), null);
  assert.equal(resolvePublicPath('/js/%00'), null);
  assert.equal(resolvePublicPath('/%E0%A4%A'), null);
  assert.ok(resolvePublicPath('/js/app.js').endsWith('app.js'));

  const server = createServer({ env: {} });
  const base = await listen(server);
  try {
    for (const path of ['/package.json', '/server/server.js', '/.env', '/docker-compose.yml', '/nope.html']) {
      assert.equal((await fetch(base + path)).status, 404, path);
    }
    assert.equal((await fetch(`${base}/api/nothing`)).status, 404);
    assert.equal((await fetch(`${base}/`, { method: 'POST' })).status, 405);
    assert.equal((await fetch(`${base}/api/classify`)).status, 405);
  } finally {
    await close(server);
  }
});

test('the hospital number is cleaned before it reaches the page', async () => {
  assert.equal(cleanPhone('+91 40 1234 5678'), '+914012345678');
  assert.equal(cleanPhone('108'), '108');
  assert.equal(cleanPhone('javascript:alert(1)'), '');
  assert.equal(cleanPhone(''), '');

  const server = createServer({ env: { HOSPITAL_PHONE: '+91 40-1234-5678' } });
  const base = await listen(server);
  try {
    assert.equal((await (await fetch(`${base}/api/config`)).json()).hospitalPhone, '+914012345678');
  } finally {
    await close(server);
  }
});

test('the helper only ever returns a label from the fixed list', () => {
  assert.deepEqual(parseLabel('DONE'), { label: 'DONE' });
  assert.deepEqual(parseLabel('  stop.'), { label: 'STOP' });
  assert.deepEqual(parseLabel('AMOUNT:200'), { label: 'AMOUNT', value: 200 });
  assert.deepEqual(parseLabel('AMOUNT: 150 ml'), { label: 'AMOUNT', value: 150 });
  assert.deepEqual(parseLabel('AMOUNT'), { label: 'NOISE' });
  assert.deepEqual(parseLabel('You should give 200 ml of water and call a doctor.'), { label: 'NOISE' });
  assert.deepEqual(parseLabel(''), { label: 'NOISE' });
  assert.deepEqual(parseLabel(undefined), { label: 'NOISE' });
});

test('with a key set, the helper asks the model and passes on only the label', async () => {
  let received = null;
  const model = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      received = { url: req.url, auth: req.headers.authorization, body: JSON.parse(body) };
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: 'STOP' } }] }));
    });
  });
  const modelUrl = await listen(model);

  const env = { LLM_API_KEY: 'test-key', LLM_BASE_URL: `${modelUrl}/v1/`, LLM_MODEL: 'test-model' };
  const server = createServer({ env });
  const base = await listen(server);
  try {
    assert.deepEqual((await (await fetch(`${base}/api/config`)).json()).llm, { enabled: true, model: 'test-model' });

    const response = await fetch(`${base}/api/classify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'unko khaasi si ho rahi hai', expect: 'done' }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { label: 'STOP' });
    assert.equal(received.url, '/v1/chat/completions');
    assert.equal(received.auth, 'Bearer test-key');
    assert.equal(received.body.model, 'test-model');
    assert.equal(received.body.temperature, 0);

    const empty = await fetch(`${base}/api/classify`, { method: 'POST', body: '{"text":"  "}' });
    assert.equal(empty.status, 400);
    const broken = await fetch(`${base}/api/classify`, { method: 'POST', body: 'not json' });
    assert.equal(broken.status, 400);
  } finally {
    await close(server);
    await close(model);
  }
});

test('if the model service fails, the helper says so instead of guessing', async () => {
  const model = http.createServer((req, res) => {
    res.writeHead(500);
    res.end('down');
  });
  const modelUrl = await listen(model);
  const server = createServer({
    env: { LLM_API_KEY: 'test-key', LLM_BASE_URL: modelUrl, LLM_MODEL: 'test-model' },
  });
  const base = await listen(server);
  try {
    const response = await fetch(`${base}/api/classify`, { method: 'POST', body: '{"text":"ho gaya"}' });
    assert.equal(response.status, 502);
  } finally {
    await close(server);
    await close(model);
  }
});
