// The optional AI helper.
//
// Aaram Se understands speech with plain word lists and needs no key. This file
// adds one optional extra: when the word lists cannot place a phrase, a language
// model may be asked to label it. The model only ever returns a label from a
// fixed list. It never writes anything the app says.
//
// With no key set, the helper is simply off and the app reports "key not set".

export const HELPER_LABELS = [
  'START_FEED', 'DONE', 'YES', 'NO', 'REPEAT', 'PAUSE', 'RESUME', 'STOP',
  'AMOUNT', 'RECORD', 'QUESTION', 'NOT_YET', 'NOISE',
];

const SYSTEM_PROMPT = [
  'You label one phrase said by a family caregiver in India while she tube-feeds a bedridden patient at home.',
  'She speaks Hindi, Hinglish or English, often with a regional accent, and speech recognition may have misheard some words.',
  'Reply with exactly one label and nothing else:',
  'START_FEED (she wants to start a feed), DONE (she finished the step), YES, NO,',
  'REPEAT (say it again), PAUSE (wait), RESUME (go on), NOT_YET (still doing it),',
  'STOP (any sign of coughing, choking, vomiting, trouble breathing, or the tube moving or coming out),',
  'AMOUNT:<number of ml> (she says how much feed she gave), RECORD (she asks for the weekly record),',
  'QUESTION (she asks a care or medical question), NOISE (anything else).',
  'If the phrase is unrelated talk, a television, or you are not sure, reply NOISE.',
  'Never give advice, explanations or any other text.',
].join(' ');

function clean(value) {
  return String(value ?? '').trim();
}

function looksLikePlaceholder(value) {
  return /^(your[-_ ]|changeme|xxx+|placeholder|<)/i.test(value) || /example\.(com|org)/i.test(value);
}

/** Read the helper settings from the environment. Placeholder values count as "not set". */
export function helperConfig(env = process.env) {
  const key = clean(env.LLM_API_KEY);
  const baseUrl = clean(env.LLM_BASE_URL).replace(/\/+$/, '');
  const model = clean(env.LLM_MODEL);
  return {
    key: looksLikePlaceholder(key) ? '' : key,
    baseUrl: looksLikePlaceholder(baseUrl) ? '' : baseUrl,
    model: looksLikePlaceholder(model) ? '' : model,
  };
}

/** What the browser is told about the helper. Never includes the key. */
export function helperStatus(env = process.env) {
  const { key, baseUrl, model } = helperConfig(env);
  if (!key) return { enabled: false, reason: 'key not set' };
  if (!baseUrl || !model) return { enabled: false, reason: 'LLM_BASE_URL or LLM_MODEL not set' };
  return { enabled: true, model };
}

/** Turn the model's reply into a label we accept, or NOISE. */
export function parseLabel(reply) {
  const text = String(reply ?? '').toUpperCase();
  const amount = text.match(/\bAMOUNT\b\D{0,4}(\d{2,4})/);
  if (amount) return { label: 'AMOUNT', value: Number(amount[1]) };
  const found = HELPER_LABELS.filter((label) => label !== 'AMOUNT').find((label) =>
    new RegExp(`\\b${label}\\b`).test(text),
  );
  return { label: found || 'NOISE' };
}

/**
 * Ask an OpenAI-compatible chat endpoint for a label.
 * Throws when the helper is off or the service fails; the caller treats any
 * failure as "no opinion".
 */
export async function classifyWithModel(text, expect, options = {}) {
  const { env = process.env, fetchImpl = globalThis.fetch, timeoutMs = 4000 } = options;
  const { key, baseUrl, model } = helperConfig(env);
  if (!key || !baseUrl || !model) throw new Error('key not set');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${baseUrl}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 12,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: JSON.stringify({ heard: String(text).slice(0, 200), waiting_for: String(expect) }) },
        ],
      }),
    });
    if (!response.ok) throw new Error(`model service answered ${response.status}`);
    const data = await response.json();
    return parseLabel(data?.choices?.[0]?.message?.content);
  } finally {
    clearTimeout(timer);
  }
}
