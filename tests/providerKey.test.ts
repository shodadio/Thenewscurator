import test from 'node:test';
import assert from 'node:assert/strict';

import { noProviderKeyMessage, providerKeySource, serverKeyUsable } from '../lib/providerKey.ts';

test('a caller key is the one a request spends, even when the server has one', () => {
  assert.equal(providerKeySource('my-own-key', 'operator-key', true), 'caller');
  assert.equal(providerKeySource('my-own-key', 'operator-key', false), 'caller');
});

test('the server key is only spendable when the deployment allows it', () => {
  assert.equal(providerKeySource('', 'operator-key', false), 'none');
  assert.equal(providerKeySource('', 'operator-key', true), 'server');
});

test('a blank key is not a key', () => {
  assert.equal(providerKeySource('   ', 'operator-key', false), 'none');
  assert.equal(providerKeySource('   ', 'operator-key', true), 'server');
  assert.equal(providerKeySource('', '', true), 'none');
});

test('the server builds no client on its own key without the flag', () => {
  assert.equal(serverKeyUsable(false, 'operator-key'), false);
  assert.equal(serverKeyUsable(true, 'operator-key'), true);
  assert.equal(serverKeyUsable(true, '  '), false);
});

test('the refusal says whose key is missing', () => {
  const shared = noProviderKeyMessage(true);
  const none = noProviderKeyMessage(false);
  assert.match(shared, /keeps its own provider key/);
  assert.match(none, /has no provider key/);
});
