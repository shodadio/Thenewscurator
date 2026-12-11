import test from 'node:test';
import assert from 'node:assert/strict';
import { brotliCompressSync, deflateRawSync, deflateSync, gzipSync } from 'node:zlib';

import { decodeResponseBody } from '../lib/responseBody.ts';

const TEXT = '<rss><channel><title>Feed</title></channel></rss>';

test('decodes gzip, deflate and brotli bodies', () => {
  assert.equal(decodeResponseBody(gzipSync(TEXT), 'gzip', 4096).toString('utf8'), TEXT);
  assert.equal(decodeResponseBody(gzipSync(TEXT), 'x-gzip', 4096).toString('utf8'), TEXT);
  assert.equal(decodeResponseBody(deflateSync(TEXT), 'deflate', 4096).toString('utf8'), TEXT);
  assert.equal(decodeResponseBody(deflateRawSync(TEXT), 'deflate', 4096).toString('utf8'), TEXT);
  assert.equal(decodeResponseBody(brotliCompressSync(TEXT), 'br', 4096).toString('utf8'), TEXT);
});

test('leaves an identity body alone', () => {
  assert.equal(decodeResponseBody(Buffer.from(TEXT), '', 4096).toString('utf8'), TEXT);
  assert.equal(decodeResponseBody(Buffer.from(TEXT), 'identity', 4096).toString('utf8'), TEXT);
});

test('refuses a body that expands past the limit', () => {
  const big = 'x'.repeat(8192);
  assert.throws(() => decodeResponseBody(gzipSync(big), 'gzip', 1024));
  assert.throws(() => decodeResponseBody(brotliCompressSync(big), 'br', 1024));
});
