import test from 'node:test';
import assert from 'node:assert/strict';
import { createFetchBudget, withDeadline } from '../lib/fetchBudget.ts';

// Every request fetched on its own schedule, so the process could be reading more of the network
// than it had any way to see, and a build that had already been answered kept starting new reads.

const settle = () => new Promise(resolve => setTimeout(resolve, 5));

test('the process never runs more reads at once than its ceiling', async () => {
  const budget = createFetchBudget(2);
  const highWater = { value: 0 };
  const read = async () => {
    highWater.value = Math.max(highWater.value, budget.inFlight());
    await settle();
    highWater.value = Math.max(highWater.value, budget.inFlight());
  };
  await Promise.all(Array.from({ length: 6 }, () => budget.read(read)));
  assert.equal(highWater.value, 2);
  assert.equal(budget.inFlight(), 0);
  assert.equal(budget.waiting(), 0);
});

test('a read that gives up waiting never starts', async () => {
  const budget = createFetchBudget(1);
  const controller = new AbortController();
  let ran = false;
  const first = budget.read(async () => {
    await settle();
    await settle();
  });
  const abandoned = budget.read(async () => { ran = true; }, controller.signal);
  controller.abort();
  await assert.rejects(abandoned, /abandoned/);
  await first;
  assert.equal(ran, false);
  assert.equal(budget.inFlight(), 0);
});

test('a read that fails frees its slot for the next one', async () => {
  const budget = createFetchBudget(1);
  await assert.rejects(budget.read(async () => { throw new Error('feed said no'); }), /feed said no/);
  assert.equal(budget.inFlight(), 0);
  assert.equal(await budget.read(async () => 'read'), 'read');
});

test('a read queued for a request that has given up never starts', async () => {
  const budget = createFetchBudget(1);
  const controller = new AbortController();
  let queuedRan = false;
  const first = budget.read(async () => {
    await settle();
    await settle();
  });
  const queued = withDeadline(controller.signal, () => budget.read(async () => { queuedRan = true; }));
  const abandoned = assert.rejects(queued, /abandoned/);
  controller.abort();
  await first;
  await abandoned;
  assert.equal(queuedRan, false);
  assert.equal(budget.inFlight(), 0);
});

test('a signal already aborted leaves the work untouched', async () => {
  const budget = createFetchBudget(1);
  const controller = new AbortController();
  controller.abort();
  let ran = false;
  await assert.rejects(budget.read(async () => { ran = true; }, controller.signal), /abandoned/);
  assert.equal(ran, false);
  assert.equal(budget.inFlight(), 0);
});
