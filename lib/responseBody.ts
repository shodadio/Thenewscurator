import { brotliDecompressSync, gunzipSync, inflateRawSync, inflateSync } from 'node:zlib';

// Some origins compress a response even when the request asks for identity. Read as text, those
// bytes are noise, so the body is decoded by its declared encoding first. The decoded size is
// capped at the same limit as the raw body, so a small compressed page cannot expand past it.
export const decodeResponseBody = (body: Buffer, encoding: string, maxBytes: number): Buffer => {
  const options = { maxOutputLength: maxBytes };
  switch (encoding) {
    case 'gzip':
    case 'x-gzip':
      return gunzipSync(body, options);
    case 'deflate':
      try {
        return inflateSync(body, options);
      } catch {
        return inflateRawSync(body, options);
      }
    case 'br':
      return brotliDecompressSync(body, options);
    default:
      return body;
  }
};
