import test from 'node:test';
import assert from 'node:assert/strict';

import {
  savedWritingProvider,
  serviceNameForProvider,
  startingAiProvider,
  writingChoice,
} from '../src/aiProvider.ts';

// A fresh device starts on the built-in engine only because nothing was chosen, so an edition
// would keep its key on the deployment and never spend it until a provider was picked.
test('a fresh device starts on the deployment’s provider when it offers one', () => {
  assert.equal(startingAiProvider(null, 'openai'), 'openai-compatible');
  assert.equal(startingAiProvider('', 'anthropic'), 'anthropic');
  assert.equal(startingAiProvider('  ', 'gemini'), 'gemini');
  // A deployment with no provider of its own leaves the built-in engine.
  assert.equal(startingAiProvider(null, ''), 'deterministic');
});

test('a provider the reader chose always wins over the deployment’s', () => {
  assert.equal(startingAiProvider('deterministic', 'openai'), 'deterministic');
  assert.equal(startingAiProvider('anthropic', 'openai'), 'anthropic');
  assert.equal(startingAiProvider('openai', 'gemini'), 'openai-compatible');
  // The old Gemini value is still read as the built-in engine, as it always was.
  assert.equal(startingAiProvider('gemini', 'openai'), 'deterministic');
});

test('the writing service the reader chose reads back as chosen, Gemini included', () => {
  assert.equal(savedWritingProvider('gemini'), 'gemini');
  assert.equal(savedWritingProvider('openai'), 'openai-compatible');
  assert.equal(savedWritingProvider('openai-compatible'), 'openai-compatible');
  assert.equal(savedWritingProvider('anthropic'), 'anthropic');
  assert.equal(savedWritingProvider('deterministic'), 'deterministic');
  assert.equal(savedWritingProvider(''), null);
  assert.equal(savedWritingProvider(null), null);
});

test('the service is named as the settings screen prints it', () => {
  assert.equal(serviceNameForProvider('gemini'), 'Google Gemini');
  assert.equal(serviceNameForProvider('anthropic'), 'Anthropic');
  assert.equal(serviceNameForProvider('openai'), 'OpenAI-compatible service');
});

test('the service list shows DeepSeek when the compatible service uses DeepSeek', () => {
  assert.equal(writingChoice('openai-compatible', 'https://api.deepseek.com'), 'deepseek');
  assert.equal(writingChoice('openai-compatible', 'https://api.deepseek.com/'), 'deepseek');
  assert.equal(writingChoice('openai-compatible', 'https://api.openai.com/v1'), 'openai-compatible');
  // A DeepSeek address left in the URL box must not show through another service.
  assert.equal(writingChoice('anthropic', 'https://api.deepseek.com'), 'anthropic');
  assert.equal(writingChoice('deterministic', ''), 'deterministic');
});
