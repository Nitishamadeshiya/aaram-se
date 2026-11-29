// Aaram Se server.
//
// A small web server with no dependencies beyond Node itself. It:
//   - serves the app from ../public
//   - answers /api/health and /api/config
//   - offers /api/classify, the optional AI helper (off unless a key is set)
//
// It starts and shows the main screen with no .env file and no keys.

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyWithModel, helperStatus } from './helper.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(HERE, '..', 'public');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const MAX_BODY_BYTES = 4 * 1024;
const HELPER_CALLS_PER_MINUTE = 30;

/** Only digits and a leading + are allowed in the phone number shown on the stop screen. */
export function cleanPhone(value) {
  const digits = String(value ?? '').replace(/[^\d+]/g, '');
  return /^\+?\d{3,15}$/.test(digits) ? digits : '';
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(payload);
}

function sendText(res, status, text) {
  res.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'content-length': Buffer.byteLength(text),
    'x-content-type-options': 'nosniff',
  });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** Map a URL path to a file inside public/. Returns null for anything that tries to leave it. */
export function resolvePublicPath(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const relative = decoded.replace(/^\/+/, '');
  const target = path.resolve(PUBLIC_DIR, relative);
  if (target !== PUBLIC_DIR && !target.startsWith(PUBLIC_DIR + path.sep)) return null;
  return target;
}

async function serveStatic(req, res, urlPath) {
  let filePath = resolvePublicPath(urlPath);
  if (!filePath) return sendText(res, 400, 'Bad request');

  try {
    let info = await stat(filePath);
    if (info.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      info = await stat(filePath);
    }
    const type = TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    const body = await readFile(filePath);
    res.writeHead(200, {
      'content-type': type,
      'content-length': body.length,
      // Fonts never change; everything else is small and should always be fresh.
      'cache-control': type === 'font/woff2' ? 'public, max-age=604800' : 'no-cache',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'permissions-policy': 'microphone=(self)',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    sendText(res, 404, 'Not found');
  }
  return undefined;
}

/**
 * Build the server. `env` is passed in so tests can run it with and without keys.
 * @param {{env?: NodeJS.ProcessEnv, fetchImpl?: typeof fetch}} [options]
 */
export function createServer(options = {}) {
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const hospitalPhone = cleanPhone(env.HOSPITAL_PHONE) || '108';
  const helperCalls = new Map(); // address -> { count, windowStart }

  function helperAllowed(address) {
    const now = Date.now();
    const entry = helperCalls.get(address);
    if (!entry || now - entry.windowStart > 60 * 1000) {
      helperCalls.set(address, { count: 1, windowStart: now });
      return true;
    }
    entry.count += 1;
    return entry.count <= HELPER_CALLS_PER_MINUTE;
  }

  async function handleClassify(req, res) {
    const status = helperStatus(env);
    if (!status.enabled) return sendJson(res, 503, { error: status.reason });
    if (!helperAllowed(req.socket.remoteAddress || 'unknown')) return sendJson(res, 429, { error: 'too many requests' });

    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch {
      return sendJson(res, 400, { error: 'send JSON: { "text": "...", "expect": "..." }' });
    }
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text) return sendJson(res, 400, { error: 'text is required' });

    try {
      const result = await classifyWithModel(text, body.expect || 'done', { env, fetchImpl });
      return sendJson(res, 200, result);
    } catch {
      return sendJson(res, 502, { error: 'the AI helper did not answer' });
    }
  }

  return http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');

    if (url.pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, app: 'aaram-se' });
    }
    if (url.pathname === '/api/config') {
      return sendJson(res, 200, { hospitalPhone, llm: helperStatus(env) });
    }
    if (url.pathname === '/api/classify') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'use POST' });
      return handleClassify(req, res);
    }
    if (url.pathname.startsWith('/api/')) {
      return sendJson(res, 404, { error: 'not found' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendText(res, 405, 'Method not allowed');
    }
    return serveStatic(req, res, url.pathname);
  });
}

// Start listening only when this file is run directly (not when a test imports it).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  const server = createServer();

  // 0.0.0.0 so the port published by Docker reaches the app.
  server.listen(port, '0.0.0.0', () => {
    const helper = helperStatus();
    console.log(`Aaram Se is running at http://localhost:${port}`);
    console.log(helper.enabled ? `AI helper: on (${helper.model})` : `AI helper: ${helper.reason} (optional, the app works without it)`);
  });

  const stop = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
