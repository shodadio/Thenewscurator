// Runs `work` over every item with at most `limit` in flight, and answers in input order.
// Reading a subscription file means one network exchange per feed, so the ceiling matters: a
// serial loop would take minutes on a large export, and an unbounded Promise.all would open
// thousands of sockets at once.

export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  const workers = Math.max(1, Math.min(limit, items.length));
  let next = 0;

  await Promise.all(Array.from({ length: workers }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]);
    }
  }));

  return results;
}
