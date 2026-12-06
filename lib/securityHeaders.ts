// The headers every reply carries, and the policy the built page can take.
//
// The app keeps a provider key in the browser's storage, so a reply the browser is free to
// reinterpret is the wrong default: a page saved under this origin, or a stray HTML answer read as
// a document, runs beside that key. The policy is written to leave the app's own loading alone —
// feed pictures and films come from anywhere, a frame is only a video player, and React writes
// style attributes — so it can ship without changing what the reader sees.

export interface SecurityHeaderOptions {
  // The built page loads one module and no inline script, so it can refuse inline script. The
  // development server injects its own inline preamble, so the policy for it leaves scripts alone
  // rather than breaking the page of whoever is editing the app.
  serveBuiltAssets: boolean;
}

// The players a feed's own markup is allowed to frame (lib/videoEmbed.ts keeps the same list).
const VIDEO_FRAME_HOSTS = [
  'https://www.youtube.com',
  'https://www.youtube-nocookie.com',
  'https://player.vimeo.com',
  'https://players.brightcove.net',
].join(' ');

export function securityHeaders({ serveBuiltAssets }: SecurityHeaderOptions): Record<string, string> {
  const policy = [
    "default-src 'self'",
    ...(serveBuiltAssets ? ["script-src 'self'"] : []),
    // React writes element styles inline; the sheet itself is served from here.
    "style-src 'self' 'unsafe-inline'",
    // A feed's picture or poster frame is wherever its publisher keeps it.
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https:",
    "font-src 'self'",
    'connect-src \'self\'',
    `frame-src ${VIDEO_FRAME_HOSTS}`,
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');

  return {
    'Content-Security-Policy': policy,
    // A reply is what its type says it is; an icon, a JSON answer or an HTML error page cannot be
    // read as the other.
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    // Nothing in the app asks for a camera, a microphone or a location.
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  };
}
