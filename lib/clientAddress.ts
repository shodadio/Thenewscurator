// Which address a rate-limit bucket belongs to, behind a proxy.
// Kept free of Express so the parsing can be unit-tested directly.
import net from 'net';

export interface AddressRequest {
  headers: Record<string, string | string[] | undefined>;
  socket: { remoteAddress?: string | null };
}

export interface ProxyTrust {
  trustProxy: boolean;
  // With both flags unset, a peer on a private network is still trusted as a proxy: the socket
  // address is not something a caller can choose, and a reverse proxy beside the app (same host,
  // same container network) is the ordinary self-hosted shape. A caller reaching the app from the
  // open internet keeps their own socket bucket, so a forged header cannot mint one.
  trustPrivatePeer?: boolean;
  // Number of reverse proxies in front of this server. Each one appends the address it
  // accepted the connection from to X-Forwarded-For, so the hop-th entry from the right
  // is the earliest address the chain can vouch for.
  trustedHops: number;
}

// Ranges a reverse proxy runs on: loopback, the private blocks, link-local and CGNAT.
// Anything outside them is a caller we cannot vouch for.
export function isPrivatePeer(address: string): boolean {
  const trimmed = address.trim();
  // Node reports an IPv4 socket address in its IPv6-mapped form behind a dual-stack listener.
  const plain = /^::ffff:/i.test(trimmed) && net.isIPv4(trimmed.slice(7)) ? trimmed.slice(7) : trimmed;

  if (net.isIPv6(plain)) {
    const lower = plain.toLowerCase();
    return lower === '::1'
      || /^f[cd][0-9a-f]{2}:/.test(lower)
      || /^fe[89ab][0-9a-f]:/.test(lower);
  }

  if (!net.isIPv4(plain)) return false;
  const [first, second] = plain.split('.').map(Number);
  return first === 10
    || first === 127
    || (first === 172 && second >= 16 && second <= 31)
    || (first === 192 && second === 168)
    || (first === 169 && second === 254)
    || (first === 100 && second >= 64 && second <= 127);
}

export const DEFAULT_TRUSTED_HOPS = 1;
export const MAX_TRUSTED_HOPS = 10;

export function parseTrustedHops(raw: string | undefined): number {
  const hops = Number(raw);
  if (!Number.isInteger(hops) || hops < 1 || hops > MAX_TRUSTED_HOPS) return DEFAULT_TRUSTED_HOPS;
  return hops;
}

// Proxies normally write bare addresses; tolerate a bracketed IPv6 literal or a port.
function normalizeAddress(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(trimmed);
  if (bracketed) return net.isIP(bracketed[1]) ? bracketed[1] : '';
  const ipv4WithPort = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(trimmed);
  if (ipv4WithPort) return ipv4WithPort[1];
  return net.isIP(trimmed) ? trimmed : '';
}

export function clientAddress(req: AddressRequest, trust: ProxyTrust): string {
  const socketAddress = req.socket.remoteAddress || 'unknown';
  // Without a trusted proxy the header is just something the caller made up. A peer on a private
  // network is trusted by default, because that address is the proxy's own and not the caller's.
  const trusted = trust.trustProxy || (trust.trustPrivatePeer === true && isPrivatePeer(socketAddress));
  if (!trusted) return socketAddress;

  const header = req.headers['x-forwarded-for'];
  const forwarded = (Array.isArray(header) ? header.join(',') : String(header || ''))
    .split(',')
    .map(part => part.trim())
    .filter(Boolean);

  // More configured proxies than the chain shows: the chain cannot be read reliably,
  // so share the socket bucket rather than trust the caller's prefix.
  if (forwarded.length < trust.trustedHops) return socketAddress;

  // Never read from the left. The caller controls everything before the first address
  // that a trusted proxy appended, so count hop by hop from the right instead.
  const address = normalizeAddress(forwarded[forwarded.length - trust.trustedHops]);
  // Junk must not mint fresh buckets; a shared bucket fails closed.
  return address || socketAddress;
}
