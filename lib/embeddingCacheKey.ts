import { createHash } from 'node:crypto';

// The server keeps one embedding cache for every caller. A vector is an answer a particular key
// paid for, so the key has to be part of the cache key: without it, a second reader's request is
// answered from the first reader's entry and its own provider is never called. The key is hashed
// rather than embedded, so a cache key never carries a secret and two caches cannot be compared
// for one.
export interface EmbeddingCacheKeyInput {
  provider: string;
  baseUrl: string;
  model: string;
  apiKey: string;
  text: string;
}

export function embeddingCacheKey(input: EmbeddingCacheKeyInput): string {
  // Only the key and its provider decide whose answer this is; the endpoint, the model and the
  // text are the same request and stay readable in the key for diagnosis.
  const keyTag = createHash('sha256')
    .update(`${input.provider}\u0000${input.apiKey}`)
    .digest('hex')
    .slice(0, 16);
  return `${input.provider}|${input.baseUrl}|${input.model}|${keyTag}|${input.text}`;
}
