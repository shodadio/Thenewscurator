// Which AI provider the app starts on. A reader's own choice always wins. A fresh device starts
// on the built-in engine only because nothing was chosen yet, not because the reader picked it, so
// when the deployment offers its own provider the app starts on it: the deployment's key is spent
// with nothing picked, and the reader can still choose the built-in engine in Settings.

// The writing service the reader picks is stored under its own key. The older key stays read
// only for a profile from before the choice was stored, where a Gemini value meant the built-in
// engine.
export const WRITING_SERVICE_KEY = 'curator_writing_service';

// DeepSeek is a preset button and its own choice in the settings service list.
export const DEEPSEEK_PRESET = {
  name: 'DeepSeek',
  url: 'https://api.deepseek.com',
  model: 'deepseek-flash',
};

// The service list shows DeepSeek when the OpenAI-compatible service points at DeepSeek's address,
// so the choice stands after a reload too.
export function writingChoice(provider: string, baseUrl: string): string {
  const url = baseUrl.trim().replace(/\/+$/, '').toLowerCase();
  return provider === 'openai-compatible' && url === DEEPSEEK_PRESET.url ? 'deepseek' : provider;
}

/** The service the reader chose, read back as the select's value, or null when none was stored. */
export function savedWritingProvider(saved: string | null): string | null {
  const chosen = (saved || '').trim();
  if (!chosen) return null;
  return chosen === 'openai' ? 'openai-compatible' : chosen;
}

/** The provider the app uses at start: the reader's saved choice, else the deployment's. */
export function startingAiProvider(saved: string | null, deploymentProvider: string): string {
  const chosen = (saved || '').trim();
  if (chosen === 'openai') return 'openai-compatible';
  if (chosen === 'gemini') return 'deterministic';
  if (chosen) return chosen;
  if (deploymentProvider === 'openai') return 'openai-compatible';
  if (deploymentProvider === 'anthropic') return 'anthropic';
  if (deploymentProvider === 'gemini') return 'gemini';
  return 'deterministic';
}

/** The service's name, as the settings screen prints it. */
export function serviceNameForProvider(provider: string): string {
  if (provider === 'gemini') return 'Google Gemini';
  if (provider === 'anthropic') return 'Anthropic';
  return 'OpenAI-compatible service';
}
