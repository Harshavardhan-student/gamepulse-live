import { env } from '../config/env.js';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const PAUSE_AFTER_FAILURE_MS = 30_000;

// Which models each feature uses, in order. Each has its own free daily limit,
// so a busy chat cannot use up the requests kept for "Ask the match".
export const AI_MODELS = {
  chat: ['openai/gpt-oss-20b', 'openai/gpt-oss-safeguard-20b'],
  commentary: ['openai/gpt-oss-120b'],
  ask: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'],
};

// Strict mode guarantees the answer fits the schema. Not every model has it.
const STRICT_MODELS = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'];

export class AiUnavailableError extends Error {}

// model -> the time when we may use it again
const pausedUntil = new Map();

export function resetAiPauses() {
  pausedUntil.clear();
}

// Asks the AI for an answer in the shape of `schema`. Each Groq model has its
// own free limit, so if the first model is used up we try the next one.
export async function askAi({ models, system, input, schema, maxTokens = 500, timeoutMs = 2500, effort = 'low' }) {
  if (!env.groqApiKey) throw new AiUnavailableError('GROQ_API_KEY is not set');

  for (const model of models) {
    if (Date.now() < (pausedUntil.get(model) ?? 0)) continue;
    try {
      return await callGroq({ model, system, input, schema, maxTokens, timeoutMs, effort });
    } catch (err) {
      const pauseMs = err.pauseMs ?? PAUSE_AFTER_FAILURE_MS;
      pausedUntil.set(model, Date.now() + pauseMs);
      console.warn(`AI model ${model} paused for ${Math.ceil(pauseMs / 1000)}s: ${err.message}`);
    }
  }
  throw new AiUnavailableError('No AI model is available right now');
}

async function callGroq({ model, system, input, schema, maxTokens, timeoutMs, effort }) {
  const res = await fetch(GROQ_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.groqApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: JSON.stringify(input) },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'answer', strict: STRICT_MODELS.includes(model), schema },
      },
      reasoning_effort: effort,
      max_completion_tokens: maxTokens,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    const error = new Error(`Groq replied with ${res.status}`);
    const retryAfter = Number(res.headers.get('retry-after'));
    if (retryAfter > 0) error.pauseMs = retryAfter * 1000;
    throw error;
  }

  const body = await res.json();
  return JSON.parse(body.choices[0].message.content);
}
