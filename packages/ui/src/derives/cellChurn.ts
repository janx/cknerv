// Cell churn = how fast the live UTXO set is changing, derived from the
// backend's authoritative cumulative born/dead counters sampled across block
// arrivals. A rolling window smooths the per-block noise.
export const CHURN_WINDOW_BLOCKS = 8;

export interface ChurnSample { tip: number; born: number; dead: number; }
export interface ChurnRates { bornPerBlock: number; spentPerBlock: number; netPerBlock: number; }

/** Per-block rates across the window, or `null` while there is no rate to
 *  report.
 *
 *  ⚠️ NO MEASUREMENT IS NOT ZERO. A rate needs two samples a block apart, and
 *  a session has one until the tip first advances — ten to twenty seconds at
 *  mainnet's cadence. This used to answer that interval with zeros, and CELL·03
 *  printed a confident, breathing, green `+0.0` — net-zero metabolism, in the
 *  ink of health — on the number the panel exists to show, before it had
 *  measured anything (report A, 2). `null` is the honest reading, and every
 *  consumer has to say what it draws for it; the type will not let one read
 *  it as zero. */
export function cellChurnRates(samples: ChurnSample[]): ChurnRates | null {
  if (samples.length < 2) return null;
  const oldest = samples[0];
  const newest = samples[samples.length - 1];
  const span = newest.tip - oldest.tip;
  if (span <= 0) return null;
  const bornPerBlock = (newest.born - oldest.born) / span;
  const spentPerBlock = (newest.dead - oldest.dead) / span;
  return { bornPerBlock, spentPerBlock, netPerBlock: bornPerBlock - spentPerBlock };
}
