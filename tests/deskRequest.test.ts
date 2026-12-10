import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildDeskRequest,
  deskOutcome,
  postDeskBuild,
} from '../lib/deskRequest.ts';

test('the desk request sends the source list, the fresh flag and the digest provider settings', () => {
  const sources = [{ id: 'one', title: 'Guardian', feedUrl: 'https://example.com/feed', folder: 'World' }];
  assert.deepEqual(buildDeskRequest({ sources, fresh: true }), {
    sources,
    fresh: true,
  });
  assert.equal(buildDeskRequest({ sources, fresh: false }).fresh, false);

  assert.deepEqual(
    buildDeskRequest({
      sources,
      fresh: true,
      provider: 'openai-compatible',
      apiKey: 'test-key',
      baseUrl: 'https://example.com/v1',
      model: 'test-model',
    }),
    {
      sources,
      fresh: true,
      provider: 'openai-compatible',
      apiKey: 'test-key',
      baseUrl: 'https://example.com/v1',
      model: 'test-model',
    },
  );
});

test('deskOutcome accepts a usable edition and an empty one', () => {
  const edition = { stories: [{}], papers: [{}], warnings: [] };
  assert.equal(deskOutcome(200, { success: true, edition }, false).kind, 'edition');
  assert.equal(
    deskOutcome(200, { success: true, edition: { stories: [], papers: [] } }, false).kind,
    'empty',
  );
});

test('deskOutcome reports failures and incomplete bodies without guessing', () => {
  assert.equal(deskOutcome(500, { error: 'feed exploded' }, false).kind, 'error');
  assert.equal(deskOutcome(200, { success: false, error: 'nope' }, false).kind, 'error');
  assert.equal(deskOutcome(200, { other: true }, false).kind, 'error');
  const failure = deskOutcome(500, { error: 'feed exploded' }, false);
  assert.equal(failure.kind, 'error');
  if (failure.kind === 'error') assert.match(failure.message, /feed exploded/);
});

test('postDeskBuild posts to the desk route and returns the payload', async () => {
  const calls: Array<{ url: string; body: string }> = [];
  const fetchImpl = (async (input: any, init: any) => {
    calls.push({ url: String(input), body: String(init.body) });
    return new Response(JSON.stringify({ success: true, edition: { stories: [], papers: [] } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as unknown as typeof fetch;

  const response = await postDeskBuild(
    { sources: [{ title: 'Guardian', feedUrl: 'https://example.com/feed' }], fresh: true },
    { fetchImpl },
  );

  assert.equal(response.status, 200);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/api\/desk\/build$/);
  assert.deepEqual(JSON.parse(calls[0].body), {
    sources: [{ title: 'Guardian', feedUrl: 'https://example.com/feed' }],
    fresh: true,
  });
});