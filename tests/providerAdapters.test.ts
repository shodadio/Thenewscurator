import test from 'node:test';
import assert from 'node:assert/strict';

import {
  emptyChatReason,
  emptyGeminiReason,
  geminiJsonConfig,
  openAiJsonBody,
  parseModelJson,
  postAnthropicMessage,
  providerEndpoint,
  readOpenAIChatText,
} from '../lib/providerAdapters.ts';

test('a provider route is added to a clean HTTPS base URL', () => {
  assert.equal(providerEndpoint('https://api.example.com/v1', 'chat/completions'), 'https://api.example.com/v1/chat/completions');
  assert.equal(providerEndpoint('https://api.example.com/v1/', 'models'), 'https://api.example.com/v1/models');
});

test('a base URL with credentials, a query or a fragment is refused', () => {
  assert.throws(() => providerEndpoint('http://api.example.com', 'chat/completions'), /HTTPS/);
  assert.throws(() => providerEndpoint('https://user:pass@api.example.com', 'chat/completions'), /credentials/);
  assert.throws(() => providerEndpoint('https://api.example.com?key=1', 'chat/completions'), /query/);
  assert.throws(() => providerEndpoint('https://api.example.com#x', 'chat/completions'), /fragment/);
});

test('a model reply is read from plain JSON, a fenced block, or an embedded value', () => {
  assert.deepEqual(parseModelJson('{"a":1}'), { a: 1 });
  assert.deepEqual(parseModelJson('```json\n[{"a":1}]\n```'), [{ a: 1 }]);
  // A reply wrapped in prose is recovered, and an array is preferred to an object inside it.
  assert.deepEqual(parseModelJson('Sure — here it is: {"picked":["x"]} hope that helps'), ['x']);
  assert.deepEqual(parseModelJson('Sure — here it is: {"picked":"x"} hope that helps'), { picked: 'x' });
  assert.throws(() => parseModelJson('not json at all'), /valid JSON/);
});

// The reason is what a reader needs: a blank reply is the symptom, and the limit or the block
// behind it is what says whether to raise a budget or change the request.
test('a Gemini reply with no text names the reason it gave', () => {
  assert.match(
    emptyGeminiReason({
      candidates: [{ finishReason: 'MAX_TOKENS' }],
      usageMetadata: { thoughtsTokenCount: 8192, candidatesTokenCount: 0 },
    }),
    /output limit was reached before any text — 8192 tokens went to thinking/,
  );
  assert.equal(emptyGeminiReason({ promptFeedback: { blockReason: 'SAFETY' } }), 'AI provider blocked the prompt (SAFETY).');
  assert.match(emptyGeminiReason({ candidates: [{ finishReason: 'RECITATION' }] }), /finish reason RECITATION/);
  assert.equal(emptyGeminiReason({}), 'AI provider returned no message content.');
});

test('an OpenAI-style reply with no text names the reason it gave', () => {
  assert.match(
    emptyChatReason({ choices: [{ finish_reason: 'length', message: { content: '' } }] }),
    /output limit was reached/,
  );
  assert.match(
    emptyChatReason({ choices: [{ finish_reason: 'stop', message: { content: '', reasoning_content: 'thinking…' } }] }),
    /wrote its reasoning but no answer/,
  );
  // A model that runs out of allowance leaves reasoning behind too: the limit is the reason, and
  // naming the model would send the reader looking for the wrong fix.
  assert.equal(
    emptyChatReason({ choices: [{ finish_reason: 'length', message: { content: '', reasoning_content: 'thinking…' } }] }),
    'AI provider returned no message content: the output limit was reached before any text.',
  );
  assert.equal(
    emptyChatReason({ choices: [{ finish_reason: 'content_filter' }] }),
    'AI provider returned no message content (finish reason content_filter).',
  );
  assert.equal(emptyChatReason({}), 'AI provider returned no message content.');
});

// A thinking model spends the same allowance as its answer, so the allowance is stated and every
// 2.5 model that can think is held to a known amount of thinking.
test('a JSON request states its output allowance, and caps the thinking of every 2.5 model that can', () => {
  assert.deepEqual(geminiJsonConfig('gemini-2.5-flash'), {
    responseMimeType: 'application/json',
    maxOutputTokens: 8192,
    thinkingConfig: { thinkingBudget: 1024 },
  });
  // A Pro model thinks by default and was left to spend the whole allowance before its answer.
  assert.deepEqual(geminiJsonConfig('gemini-2.5-pro'), {
    responseMimeType: 'application/json',
    maxOutputTokens: 8192,
    thinkingConfig: { thinkingBudget: 1024 },
  });
  // Lite cannot think, and a 3-series model is left to its own default.
  assert.deepEqual(geminiJsonConfig('gemini-2.5-flash-lite'), {
    responseMimeType: 'application/json',
    maxOutputTokens: 8192,
  });
  // A 3-series model keeps its own, larger allowance.
  assert.deepEqual(geminiJsonConfig('gemini-3-flash'), { responseMimeType: 'application/json' });
});

// The same allowance, for a provider that states it in the request body: 4,096 tokens went to a
// model's reasoning, and the desk was told the output limit was reached before any text.
test('an OpenAI-style JSON request states an allowance its thinking can share', () => {
  assert.deepEqual(openAiJsonBody('gpt-5', 'prompt'), {
    model: 'gpt-5',
    messages: [{ role: 'user', content: 'prompt' }],
    max_tokens: 8192,
  });
});

test('an OpenAI-style reply is read whether its content is text or parts', () => {
  assert.equal(readOpenAIChatText({ choices: [{ message: { content: 'pong' } }] }), 'pong');
  assert.equal(readOpenAIChatText({
    choices: [{ message: { content: [{ text: 'po' }, { text: 'ng' }] } }],
  }), 'pong');
  assert.equal(readOpenAIChatText({}), '');
});

const fakeFetch = (capture: { init?: RequestInit; url?: string }, response: {
  ok?: boolean;
  status?: number;
  body?: unknown;
  text?: string;
} = {}) => (async (url: string, init: RequestInit) => {
  capture.url = url;
  capture.init = init;
  return {
    ok: response.ok ?? true,
    status: response.status ?? 200,
    text: async () => response.text ?? '',
    json: async () => response.body ?? {},
  };
}) as unknown as typeof fetch;

test('the Anthropic call always carries a timer, so a stalled reply cannot hold the socket', async () => {
  const capture: { init?: RequestInit; url?: string } = {};
  await postAnthropicMessage('sk-test', 'hi', 'claude-test', 16, {
    fetchImpl: fakeFetch(capture, { body: { content: [{ text: 'pong' }], usage: {} } }),
  });

  assert.ok(capture.init?.signal instanceof AbortSignal);
  assert.equal(capture.init?.signal?.aborted, false);
});

test('the Anthropic reply brings its text and the tokens it reported', async () => {
  const capture: { init?: RequestInit; url?: string } = {};
  const message = await postAnthropicMessage('sk-test', 'hi', 'claude-test', 64, {
    fetchImpl: fakeFetch(capture, {
      body: {
        content: [{ text: 'pong' }],
        usage: { input_tokens: 12, cache_read_input_tokens: 3, output_tokens: 7 },
      },
    }),
  });

  assert.equal(message.text, 'pong');
  assert.deepEqual(message.usage, { input: 12, cachedInput: 3, output: 7 });
  const body = JSON.parse(String(capture.init?.body));
  assert.equal(body.model, 'claude-test');
  assert.equal(body.max_tokens, 64);
  assert.equal(body.messages[0].content, 'hi');
});

test('a rejected Anthropic call reports the status instead of returning nothing', async () => {
  const capture: { init?: RequestInit; url?: string } = {};
  await assert.rejects(
    postAnthropicMessage('sk-test', 'hi', 'claude-test', 16, {
      fetchImpl: fakeFetch(capture, { ok: false, status: 401, text: 'invalid key' }),
    }),
    /401 invalid key/,
  );
});

test('an Anthropic reply with no text is an error, not an empty story', async () => {
  const capture: { init?: RequestInit; url?: string } = {};
  await assert.rejects(
    postAnthropicMessage('sk-test', 'hi', 'claude-test', 16, {
      fetchImpl: fakeFetch(capture, { body: { content: [] } }),
    }),
    /no message content/,
  );
});
