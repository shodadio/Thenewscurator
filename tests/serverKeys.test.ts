import test from 'node:test';
import assert from 'node:assert/strict';

import { providerSelection, serverKeysFrom } from '../lib/serverKeys.ts';

// The switch is the owner's only lever on a public deployment: with it off, no request spends the
// keys filed in the environment, whichever provider a reader asked for.
test('a deployment offers no key at all with the switch off', () => {
  const env = {
    EDITION_PROVIDER: 'openai',
    EDITION_API_KEY: 'operator-key',
    EDITION_BASE_URL: 'https://api.example.com/v1',
    EDITION_MODEL: 'gpt-4o-mini',
    MATCHING_PROVIDER: 'gemini',
    MATCHING_API_KEY: 'operator-embedding-key',
  };
  assert.deepEqual(serverKeysFrom(env, false), { edition: null, matching: null });
});

test('a key needs a provider this app knows, and an OpenAI-style one its address and model', () => {
  // A key under a provider the app cannot call, and an OpenAI-compatible key with nowhere to go,
  // are not keys this deployment can spend.
  assert.deepEqual(
    serverKeysFrom({
      EDITION_PROVIDER: 'someone-else',
      EDITION_API_KEY: 'operator-key',
    }, true),
    { edition: null, matching: null },
  );
  assert.deepEqual(
    serverKeysFrom({
      EDITION_PROVIDER: 'openai',
      EDITION_API_KEY: 'operator-key',
      EDITION_BASE_URL: 'https://api.example.com/v1',
    }, true),
    { edition: null, matching: null },
  );
});

test('the edition and the matching provider each carry their own provider with the key', () => {
  assert.deepEqual(
    serverKeysFrom({
      EDITION_PROVIDER: 'openai',
      EDITION_API_KEY: 'operator-key',
      EDITION_BASE_URL: 'https://api.example.com/v1',
      EDITION_MODEL: 'gpt-4o-mini',
      MATCHING_API_KEY: 'operator-embedding-key',
    }, true),
    {
      edition: {
        provider: 'openai',
        apiKey: 'operator-key',
        baseUrl: 'https://api.example.com/v1',
        model: 'gpt-4o-mini',
      },
      // A Gemini key needs no address or model of its own: its route already names both.
      matching: {
        provider: 'gemini',
        apiKey: 'operator-embedding-key',
        baseUrl: '',
        model: '',
      },
    },
  );
});

// A key on a device is the one a request spends, even when the deployment has one: a shared key
// never changes what a reader who brought their own is doing.
test('a reader key wins over the deployment key', () => {
  const server = {
    provider: 'openai',
    apiKey: 'operator-key',
    baseUrl: 'https://api.example.com/v1',
    model: 'gpt-4o-mini',
  };
  assert.deepEqual(
    providerSelection({
      provider: 'gemini',
      apiKey: 'my-own-key',
      baseUrl: '',
      model: '',
    }, server),
    { provider: 'gemini', apiKey: 'my-own-key', baseUrl: '', model: '' },
  );
});

test('a reader who asked for a provider and brought no key gets the deployment settings', () => {
  const server = {
    provider: 'openai',
    apiKey: 'operator-key',
    baseUrl: 'https://api.example.com/v1',
    model: 'gpt-4o-mini',
  };
  assert.deepEqual(
    providerSelection({ provider: 'openai', apiKey: '  ', baseUrl: '', model: '' }, server),
    server,
  );
});

// The built-in engine is a choice, not the absence of one: a deployment key spent there would
// replace what the reader picked, and an edition built without a provider costs nothing.
test('a reader who asked for no provider keeps it, whatever the deployment offers', () => {
  const server = {
    provider: 'openai',
    apiKey: 'operator-key',
    baseUrl: 'https://api.example.com/v1',
    model: 'gpt-4o-mini',
  };
  const deterministic = { provider: 'deterministic', apiKey: '', baseUrl: '', model: '' };
  assert.deepEqual(providerSelection(deterministic, server), deterministic);
  assert.deepEqual(providerSelection(deterministic, null), deterministic);
});
