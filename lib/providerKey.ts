// The operator's provider key is the one credential in this app that spends money for other
// people. It is only ever used when the deployment says so, and every route that can reach a
// provider asks this module instead of reading the environment for itself.

export type ProviderKeySource = 'caller' | 'server' | 'none';

/**
 * Whose key a request may spend. The caller's own key always wins; the server's is opt-in and
 * never stands in for a key the caller did not bring.
 */
export function providerKeySource(
  callerKey: string,
  serverKey: string,
  allowServerKey: boolean,
): ProviderKeySource {
  if (callerKey.trim()) return 'caller';
  if (allowServerKey && serverKey.trim()) return 'server';
  return 'none';
}

/** Whether the server may build a client on its own key at all. */
export function serverKeyUsable(allowServerKey: boolean, serverKey: string): boolean {
  return allowServerKey && Boolean(serverKey.trim());
}

/** What the app says when a request has no key it is allowed to spend. */
export function noProviderKeyMessage(serverHasKey: boolean): string {
  return serverHasKey
    ? 'This server keeps its own provider key to itself. Add your own key in Settings to use a model.'
    : 'This server has no provider key. Add your own key in Settings to use a model.';
}
