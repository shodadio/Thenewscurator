// The provider-spend warning. The server keeps a daily tally; this module turns the 30-day total
// and an operator's limit into one plain sentence. It is pure so the crossing rule can be tested
// without a provider, a clock or a request.
//
// Four decimal places, the same as the Settings tally, so a limit of a few cents still reads
// honestly rather than rounding to zero.

export interface SpendAlertInput {
  monthUsd?: number;
  limitUsd?: number;
}

export interface SpendAlert {
  over: boolean;
  limitUsd: number;
  spentUsd: number;
  period: 'month';
  message: string;
}

const finite = (value: unknown): number => (Number.isFinite(Number(value)) ? Number(value) : 0);

export function spendAlert({ monthUsd, limitUsd }: SpendAlertInput = {}): SpendAlert | null {
  const limit = finite(limitUsd);
  if (!(limit > 0)) return null;

  const spent = Math.max(0, finite(monthUsd));
  // Spending exactly at the limit is not over it: the warning starts when the tally passes it.
  const over = spent > limit;
  const message = over
    ? `Provider spend passed the limit: $${spent.toFixed(4)} of $${limit.toFixed(4)} in the last 30 days.`
    : `Provider spend is $${spent.toFixed(4)} of the $${limit.toFixed(4)} limit in the last 30 days.`;

  return { over, limitUsd: limit, spentUsd: spent, period: 'month', message };
}
