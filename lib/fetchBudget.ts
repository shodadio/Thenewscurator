// A ceiling on how much of the network the whole process uses at once, and a way for a build that
// has already been answered to stop starting new reads.
//
// Each route bounded its own work, but nothing bounded the process: ten builds arriving together
// could each start their own share, and a route that had already sent its 503 kept fetching feeds
// whose answer had nowhere to go. Reads queue here instead, and a read queued for a request whose
// deadline has passed is never started.

import { AsyncLocalStorage } from 'node:async_hooks';

const deadline = new AsyncLocalStorage<AbortSignal>();

// The deadline of the request the current work belongs to. AsyncLocalStorage carries it through
// the awaits, so no call site has to thread a signal down to the thing that reads the network.
const currentDeadline = (): AbortSignal | undefined => deadline.getStore();

// Runs the rest of a request inside its own deadline.
export function withDeadline<T>(signal: AbortSignal, run: () => T): T {
  return deadline.run(signal, run);
}

export interface FetchBudget {
  // Runs one read once a slot is free. A read queued behind the ceiling throws instead of
  // starting when its request has given up.
  read<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T>;
  inFlight(): number;
  waiting(): number;
}

export const ABANDONED_MESSAGE = 'The read was abandoned before it started.';

export function createFetchBudget(limit: number): FetchBudget {
  const cap = Math.max(1, Math.trunc(limit));
  let inFlight = 0;
  const waiting: Array<() => void> = [];

  const acquire = (signal: AbortSignal | undefined): Promise<void> => new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error(ABANDONED_MESSAGE));
      return;
    }
    if (inFlight < cap) {
      inFlight += 1;
      resolve();
      return;
    }

    const grant = () => {
      cleanup();
      inFlight += 1;
      resolve();
    };
    const abandon = () => {
      cleanup();
      const index = waiting.indexOf(grant);
      if (index >= 0) waiting.splice(index, 1);
      reject(new Error(ABANDONED_MESSAGE));
    };
    const cleanup = () => signal?.removeEventListener('abort', abandon);
    waiting.push(grant);
    signal?.addEventListener('abort', abandon, { once: true });
  });

  return {
    async read<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
      await acquire(signal ?? currentDeadline());
      try {
        return await work();
      } finally {
        inFlight -= 1;
        const next = waiting.shift();
        if (next) next();
      }
    },
    inFlight: () => inFlight,
    waiting: () => waiting.length,
  };
}
