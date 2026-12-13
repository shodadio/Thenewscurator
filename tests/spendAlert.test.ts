import test from 'node:test';
import assert from 'node:assert/strict';

import { spendAlert } from '../lib/spendAlert.ts';

test('a limit that is not a positive number turns the warning off', () => {
  assert.equal(spendAlert({ monthUsd: 12, limitUsd: 0 }), null);
  assert.equal(spendAlert({ monthUsd: 12, limitUsd: -5 }), null);
  assert.equal(spendAlert({ monthUsd: 12, limitUsd: Number.NaN }), null);
  assert.equal(spendAlert({ monthUsd: 12, limitUsd: Number.POSITIVE_INFINITY }), null);
  assert.equal(spendAlert({ monthUsd: 12 }), null);
  assert.equal(spendAlert(), null);
});

test('spending under the limit is not over', () => {
  const alert = spendAlert({ monthUsd: 0.42, limitUsd: 5 });
  assert.ok(alert);
  assert.equal(alert.over, false);
  assert.equal(alert.spentUsd, 0.42);
  assert.equal(alert.limitUsd, 5);
  assert.equal(alert.period, 'month');
  assert.match(alert.message, /of the \$5\.0000 limit/);
});

test('spending exactly at the limit is not over', () => {
  const alert = spendAlert({ monthUsd: 5, limitUsd: 5 });
  assert.ok(alert);
  assert.equal(alert.over, false);
  assert.match(alert.message, /\$5\.0000 of the \$5\.0000 limit/);
});

test('spending past the limit is over and says so', () => {
  const alert = spendAlert({ monthUsd: 1.2345, limitUsd: 1 });
  assert.ok(alert);
  assert.equal(alert.over, true);
  assert.equal(alert.message, 'Provider spend passed the limit: $1.2345 of $1.0000 in the last 30 days.');
});

test('a missing tally reads as nothing spent', () => {
  const alert = spendAlert({ limitUsd: 2 });
  assert.ok(alert);
  assert.equal(alert.over, false);
  assert.equal(alert.spentUsd, 0);
  assert.match(alert.message, /\$0\.0000/);
});
