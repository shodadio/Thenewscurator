import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  deleteAllSourcesConfirmation,
  factoryResetConfirmation,
  resetPreferencesConfirmation,
  restoreBackupConfirmation,
} from '../lib/confirmActions.ts';

// Four destructive actions used to leave the app for the browser's own confirm(): a wall of text
// in chrome that belongs to the browser, blocking the page until it was answered. The app now
// asks in its own sheet, in the same words its screens use. These tests hold the sheet's promise:
// a question, two choices named by their job, and a plain account of what is lost and what stays.

const confirmations = [
  { name: 'restoring a backup', ask: restoreBackupConfirmation('6 December 2026, 14:02') },
  { name: 'deleting every subscription', ask: deleteAllSourcesConfirmation(12) },
  { name: 'clearing the reading profile', ask: resetPreferencesConfirmation() },
  { name: 'a factory reset', ask: factoryResetConfirmation() },
];

test('every destructive question is asked as a question the app itself can show', () => {
  for (const { name, ask } of confirmations) {
    assert.match(ask.title, /\?$/, `${name}: the title should ask a question`);
  }
});

test('each choice is named by the job it does, never "OK" or "Cancel"', () => {
  const vague = /^(ok|okay|yes|no|cancel|confirm|continue)\.?$/i;
  for (const { name, ask } of confirmations) {
    assert.doesNotMatch(ask.confirmLabel, vague, `${name}: the destructive choice needs a name`);
    assert.doesNotMatch(ask.cancelLabel, vague, `${name}: the safe choice needs a name`);
    assert.notEqual(ask.confirmLabel, ask.cancelLabel, name);
  }
});

test('the safe choice says what it keeps, so nobody taps it to find out', () => {
  for (const { name, ask } of confirmations) {
    assert.match(ask.cancelLabel, /keep/i, `${name}: the safe choice should say what is kept`);
  }
  assert.match(deleteAllSourcesConfirmation(3).cancelLabel, /subscription/i);
  assert.match(factoryResetConfirmation().cancelLabel, /everything/i);
});

test('the count is in the button, and one is not many', () => {
  assert.equal(deleteAllSourcesConfirmation(1).confirmLabel, 'Delete 1 subscription');
  assert.equal(deleteAllSourcesConfirmation(12).confirmLabel, 'Delete 12 subscriptions');
});

test('deleting subscriptions promises the library and the preferences stay', () => {
  const ask = deleteAllSourcesConfirmation(4);
  assert.match(ask.body, /4 subscriptions/i);
  assert.match(ask.body, /saved/i);
  assert.match(ask.body, /preferences/i);
});

test('clearing the profile keeps the feeds, the library and the history', () => {
  const ask = resetPreferencesConfirmation();
  assert.match(ask.body, /vote/i);
  assert.match(ask.body, /interest/i);
  assert.match(ask.body, /feeds/i);
  assert.match(ask.body, /saved/i);
  assert.match(ask.body, /history/i);
  assert.match(ask.body, /cannot be undone/i);
});

test('a factory reset says what it erases, keys included, and that nothing comes back', () => {
  const ask = factoryResetConfirmation();
  assert.match(ask.body, /api key/i);
  assert.match(ask.body, /cannot be undone/i);
  assert.match(ask.body, /starter feeds/i);
  assert.match(ask.confirmLabel, /erase/i);
});

test('restoring names the backup it would replace this browser with', () => {
  const ask = restoreBackupConfirmation('6 December 2026, 14:02');
  assert.match(ask.body, /6 December 2026, 14:02/);
  assert.match(ask.body, /cannot be undone/i);
  assert.match(ask.confirmLabel, /replace/i);
});

// A restore writes the library and spares the key: the file never carries one, and the code
// leaves the key the reader typed exactly where it is. The question has to say so, or it talks
// a reader out of restoring for no reason.
test('restoring says the key typed in this browser is not part of it', () => {
  for (const ask of [restoreBackupConfirmation('6 December 2026, 14:02'), restoreBackupConfirmation(null)]) {
    assert.match(ask.body, /key.*(stay|stays|remains|kept)/i, ask.body);
    assert.doesNotMatch(ask.body, /keys?[^.]{0,20}(lost|erased|deleted)/i, ask.body);
  }
});

test('a backup the file does not date still has a sentence to show', () => {
  const ask = restoreBackupConfirmation(null);
  assert.doesNotMatch(ask.body, /null|undefined|NaN|Invalid Date/i);
  assert.match(ask.body, /backup/i);
  assert.match(ask.body, /cannot be undone/i);
});

test('every body is a sentence or two, with no line breaks for a sheet to break on', () => {
  for (const { name, ask } of confirmations) {
    assert.doesNotMatch(ask.body, /[\r\n]/, name);
    assert.match(ask.body, /\.$/, `${name}: the body should end in a full stop`);
  }
});

// The pop-up these four questions used to open is gone from the app for good. The sheet is the
// only way they are asked, so a later edit cannot quietly hand a reader back to the browser.
test('nothing in the app asks through the browser\u2019s own pop-up any more', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /window\.confirm\s*\(/);
});
