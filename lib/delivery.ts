export type StateFees = Record<string, number>;

/** A fee set for the state wins; otherwise the items' own delivery fee applies. */
export const deliveryFeeFor = (itemFee: number, fees: StateFees, state: string) => fees[state] ?? itemFee;

export const toStateFees = (rows: { state: string; fee: number }[] | null): StateFees =>
  Object.fromEntries((rows ?? []).map((r) => [r.state, r.fee]));
