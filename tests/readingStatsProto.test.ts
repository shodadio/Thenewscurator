import test from 'node:test';
import assert from 'node:assert/strict';

import { readReadingStats } from '../lib/requestBody.ts';

// The tally is keyed by story id, and the reader's browser decides those keys. A key that names
// an object internal must not reach the object that is handed to the ranking pass.

test('a crafted reading tally cannot reach the object prototype', () => {
  const stats = readReadingStats(JSON.parse('{"__proto__":{"finished":true},"real":{"finished":true}}'));

  assert.equal(({} as Record<string, unknown>).finished, undefined);
  assert.equal(Object.getPrototypeOf(stats), Object.prototype);
  assert.equal(Object.hasOwn(stats, '__proto__'), false);
  assert.deepEqual(stats.real, { finished: true });
});

test('other object internals are not story ids either', () => {
  const stats = readReadingStats({
    constructor: { finished: true },
    prototype: { finished: true },
    kept: { lastRead: 12 },
  });

  assert.deepEqual(Object.keys(stats), ['kept']);
  assert.deepEqual(stats.kept, { lastRead: 12 });
});
