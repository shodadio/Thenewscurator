// Talking to an AI provider: where its endpoint may point, how its reply is read, and when a
// reply is abandoned. These lived in the server's start function, so nothing could test that a
// stalled provider eventually gives up instead of holding the socket.

import https from 'https';
import net from 'net';
import { assertPublicHttpUrl, guardedLookup } from './ssrf';

export interface ProviderRequestConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export function providerEndpoint(baseUrl: string, route: string): string {
  const url = new URL(baseUrl.trim());
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('Provider base URL must be an HTTPS URL without credentials, query parameters, or a fragment.');
  }
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/${route}`;
  return url.toString();
}

export async function requestProviderJson(
  method: 'GET' | 'POST',
  targetUrl: string,
  headers: Record<string, string>,
  body?: unknown,
  timeoutMs = 30000,
  signal?: AbortSignal,
): Promise<any> {
  const url = await assertPublicHttpUrl(targetUrl);
  if (url.protocol !== 'https:') throw new Error('AI provider endpoints must use HTTPS.');

  return new Promise((resolve, reject) => {
    const req = https.request({
      protocol: url.protocol,
      hostname: url.hostname.replace(/^\[|\]$/g, ''),
      port: url.port || 443,
      path: `${url.pathname}${url.search}`,
      method,
      lookup: guardedLookup as unknown as net.LookupFunction,
      headers: method === 'POST' ? { 'Content-Type': 'application/json', ...headers } : headers,
    }, (res) => {
      const status = res.statusCode || 0;
      let text = '';
      let size = 0;
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        size += Buffer.byteLength(chunk);
        if (size > 2 * 1024 * 1024) {
          res.destroy(new Error('AI provider response exceeded the 2 MB limit.'));
          return;
        }
        text += chunk;
      });
      res.on('end', () => {
        if (status < 200 || status >= 300) {
          reject(new Error(`AI provider error: ${status} ${text.slice(0, 1000)}`));
          return;
        }
        try {
          resolve(JSON.parse(text));
        } catch {
          reject(new Error('AI provider returned invalid JSON.'));
        }
      });
      res.on('error', reject);
    });

    req.setTimeout(timeoutMs, () => req.destroy(new Error('AI provider request timed out.')));
    req.on('error', reject);
    const abortRequest = () => req.destroy(new Error('AI provider request aborted.'));
    const removeAbortListener = () => signal?.removeEventListener('abort', abortRequest);
    req.once('close', removeAbortListener);
    if (signal?.aborted) {
      abortRequest();
      return;
    }
    signal?.addEventListener('abort', abortRequest, { once: true });
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

export const postProviderJson = (
  targetUrl: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs?: number,
  signal?: AbortSignal,
) => requestProviderJson('POST', targetUrl, headers, body, timeoutMs, signal);

export const getProviderJson = (targetUrl: string, headers: Record<string, string>) =>
  requestProviderJson('GET', targetUrl, headers);

export function parseModelJson(text: string): any {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : text).trim();
  try {
    return JSON.parse(candidate);
  } catch {
    const array = candidate.match(/\[[\s\S]*\]/);
    const object = candidate.match(/\{[\s\S]*\}/);
    const recovered = array?.[0] || object?.[0];
    if (recovered) return JSON.parse(recovered);
    throw new Error('AI provider did not return valid JSON.');
  }
}

// The reply text of an OpenAI-style chat completion, whether the provider returns a
// plain string or an array of content parts.
export const readOpenAIChatText = (data: any): string => {
  const content = data?.choices?.[0]?.message?.content;
  return typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content.map((part: any) => typeof part?.text === 'string' ? part.text : '').join('')
      : '';
};

// A provider that answers 200 with no text is not a network failure, and the reply's own fields
// are the only thing that says what to change. These turn that reply into the reason, so the
// app's note reads "the output limit was reached" instead of "no message content".

export function emptyGeminiReason(response: any): string {
  const block = response?.promptFeedback?.blockReason;
  if (typeof block === 'string' && block) return `AI provider blocked the prompt (${block}).`;

  const finish = response?.candidates?.[0]?.finishReason;
  const thinking = response?.usageMetadata?.thoughtsTokenCount;
  const answered = response?.usageMetadata?.candidatesTokenCount;
  // Thinking is drawn from the same allowance as the answer, so both numbers are the evidence.
  const spent = typeof thinking === 'number' && thinking > 0 ? ` — ${thinking} tokens went to thinking` : '';

  if (finish === 'MAX_TOKENS' || answered === 0) {
    return `AI provider returned no message content: the output limit was reached before any text${spent}.`;
  }
  if (typeof finish === 'string' && finish) {
    return `AI provider returned no message content (finish reason ${finish})${spent}.`;
  }
  return 'AI provider returned no message content.';
}

export function emptyChatReason(data: any): string {
  const choice = data?.choices?.[0];
  const finish = choice?.finish_reason;
  const reasoning = choice?.message?.reasoning_content;
  // The finish reason is read before the reasoning: a model that hits the output limit leaves no
  // answer too, and the limit is the cause, not the model.
  if (finish === 'length') {
    return 'AI provider returned no message content: the output limit was reached before any text.';
  }
  if (typeof reasoning === 'string' && reasoning.trim()) {
    return 'AI provider returned no message content: the model wrote its reasoning but no answer. Choose a model that answers directly.';
  }
  if (finish) {
    return `AI provider returned no message content (finish reason ${finish}).`;
  }
  return 'AI provider returned no message content.';
}

// The desk and the digest both ask for JSON, and the answer shares its allowance with the
// model's thinking: a model that thinks can spend the whole allowance before the first
// character of JSON, which arrives as a 200 with no text. The allowance is stated, and a 2.5
// model that can think is held to a known amount of thinking so the answer always has room.
export function geminiJsonConfig(model: string): Record<string, unknown> {
  const config: Record<string, unknown> = { responseMimeType: 'application/json' };
  // A 2.5 model draws its thinking from the output allowance, whose default is 8,192 tokens, so
  // the allowance is stated and every 2.5 model that can think is held to a known amount of it. A
  // Pro model left to think freely spent the allowance before its answer and answered with
  // nothing, which the desk reported as no message content. Lite cannot think, and a 3-series
  // model can answer well beyond this allowance.
  if (model.includes('2.5')) {
    config.maxOutputTokens = 8192;
    if (!model.includes('lite')) config.thinkingConfig = { thinkingBudget: 1024 };
  }
  return config;
}

// An OpenAI-style provider states the answer's allowance the same way, and a model that reasons
// draws on it too: 4,096 tokens left a model that thinks nothing to write its answer with, and
// the desk reported "the output limit was reached before any text". The allowance is doubled, so
// the few thousand tokens of JSON the desk and the digest ask for have room after the thinking.
export const OPENAI_JSON_TOKENS = 8192;

export function openAiJsonBody(model: string, prompt: string): Record<string, unknown> {
  return {
    model,
    messages: [{ role: 'user', content: prompt }],
    max_tokens: OPENAI_JSON_TOKENS,
  };
}

// Anthropic has no server-side timeout of its own here, and the request itself is a raw fetch:
// without a timer a stalled connection is held until the client gives up, on a route that has
// no budget of its own. Every other provider path already bounds its call this way.
const ANTHROPIC_REQUEST_TIMEOUT_MS = 60_000;

export interface AnthropicMessage {
  text: string;
  usage: { input?: number; cachedInput?: number; output?: number };
}

export async function postAnthropicMessage(
  apiKey: string,
  prompt: string,
  model: string,
  maxTokens: number,
  options: { fetchImpl?: typeof fetch } = {},
): Promise<AnthropicMessage> {
  const doFetch = options.fetchImpl || fetch;
  const signal = AbortSignal.timeout(ANTHROPIC_REQUEST_TIMEOUT_MS);
  const resp = await doFetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      messages: [{ role: 'user', content: prompt }]
    }),
    signal,
  });
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Anthropic API error: ${resp.status} ${errText}`);
  }
  const data = await resp.json();
  const text = data.content?.[0]?.text;
  if (typeof text !== 'string') throw new Error('Anthropic returned no message content.');
  return {
    text,
    usage: {
      input: data?.usage?.input_tokens,
      cachedInput: data?.usage?.cache_read_input_tokens,
      output: data?.usage?.output_tokens,
    },
  };
}
