// The deployment's own provider keys, for a reader who brings none. They are read once from the
// environment and handed to the routes, so no route reads the environment for itself and no key is
// ever answered back to the browser. A reader's own key always wins: these are a fallback, never a
// stand-in, and nothing is offered at all until the deployment says its keys may be spent.

export interface ServerProviderConfig {
  provider: string;
  apiKey: string;
  baseUrl: string;
  model: string;
}

export interface ServerKeys {
  edition: ServerProviderConfig | null;
  matching: ServerProviderConfig | null;
}

export interface ProviderSelection {
  provider: string;
  apiKey: string;
  baseUrl: string;
  model: string;
}

// The providers the app can spend a key on. A key filed under any other name is not one this app
// knows how to call, so it is dropped rather than carried to a route that would only fail with it.
const PROVIDERS = new Set(['gemini', 'openai', 'anthropic']);

// The names a request uses when it asks for no provider at all: the built-in engine and no
// matching. Both are choices, and the deployment's key is never spent in place of one.
const NO_PROVIDER = new Set(['', 'none', 'deterministic']);

function readServerProvider(
  env: Record<string, string | undefined>,
  prefix: string,
): ServerProviderConfig | null {
  const apiKey = (env[`${prefix}_API_KEY`] || '').trim();
  if (!apiKey) return null;

  const provider = (env[`${prefix}_PROVIDER`] || '').trim() || 'gemini';
  if (!PROVIDERS.has(provider)) return null;

  const baseUrl = (env[`${prefix}_BASE_URL`] || '').trim();
  const model = (env[`${prefix}_MODEL`] || '').trim();
  // An OpenAI-compatible key is only spent at the address and on the model the deployment names:
  // one with neither would be sent nowhere. Gemini and Anthropic have their own fixed addresses.
  if (provider === 'openai' && (!baseUrl || !model)) return null;

  return { provider, apiKey, baseUrl, model };
}

/** The keys this deployment offers, named once for the edition and once for the matching. */
export function serverKeysFrom(
  env: Record<string, string | undefined>,
  allowServerKey: boolean,
): ServerKeys {
  // The switch decides whether either key may be spent at all. Off, the app behaves as it did
  // before the keys existed on the deployment, which is what keeps a public deployment safe.
  if (!allowServerKey) return { edition: null, matching: null };
  return {
    edition: readServerProvider(env, 'EDITION'),
    matching: readServerProvider(env, 'MATCHING'),
  };
}

/**
 * The provider a request uses: the reader's own settings when they bring a key, else the
 * deployment's. A reader who asked for no provider keeps the built-in engine, since the
 * deployment's key is a fallback for a provider they asked for and left unkeyed.
 */
export function providerSelection(
  caller: ProviderSelection,
  server: ServerProviderConfig | null,
): ProviderSelection {
  if (caller.apiKey.trim()) return caller;
  if (!server || NO_PROVIDER.has(caller.provider.trim())) return caller;
  return server;
}
