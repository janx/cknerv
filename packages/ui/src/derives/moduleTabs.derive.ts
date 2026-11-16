import type { EcgCondition } from './ecgCondition';

/**
 * THE PHONE'S MODULE TABS: five codes, one value under each (the user's R3,
 * option 3C). A phone stands no panel at rest — the galaxy comes first — so the
 * row under the stage is how a reader sees the five modules are alive, and how
 * a finger reaches each of them.
 *
 * Each tab prints the ONE number its panel opens with, abbreviated to fit a
 * fifth of a phone: CKB·01 the tip, PEER·02 the peers, CELL·03 the Cells
 * observed live, ECG·04 the seconds since the last block, DAO·05 the CKB
 * deposited — and DAO·05 only where its panel would stand at all.
 *
 * Pure: chain readings in, rows out. ECG·04's value moves every second and so
 * is not in here — it is a clock leaf (`pulseTabValue`) the tab renders itself,
 * which is what keeps the ribbon from re-rendering once a second.
 */

export type ModuleTabId = 'chain' | 'peers' | 'cells' | 'pulse' | 'dao';

/** Every tab, in module order. DAO·05 is the one that can be absent. */
export const MODULE_TAB_IDS: readonly ModuleTabId[] = ['chain', 'peers', 'cells', 'pulse', 'dao'];

/** How a value is inked, as a word for what the reading is saying. The palette
 *  is the component's; a derive names the state, never the colour. */
export type ModuleTabTone = 'plain' | 'gold' | 'nominal' | 'caution' | 'danger' | 'syncing';

export interface ModuleTab {
  id: ModuleTabId;
  /** The module's identity: `CKB·01` … `DAO·05`. */
  code: string;
  /** The module's name, as the PANELS menu prints it — the tab's accessible
   *  name is built from it. */
  label: string;
  /** The value, abbreviated. `null` for ECG·04, whose value is a clock leaf. */
  value: string | null;
  tone: ModuleTabTone;
}

export interface ModuleTabsInput {
  tip: number;
  peerCount: number;
  /** Cells observed live (`CellsStats.live`), what CELL·03 opens with. */
  cellsLive: number;
  pulseCondition: EcgCondition;
  /** DAO·05's deposit, in shannons as the record carries it — or `null` when
   *  DAO·05 is not available (`canRenderDaoStateReadout`), and then there is
   *  no DAO·05 tab. */
  daoDepositedShannons: string | null;
}

/**
 * A count, in at most a handful of characters, never overstated.
 *
 * Under a thousand it is the number. Above, K with one decimal, M and G with
 * two — `50.1K`, `21.02M`, `8.37G` — and every one TRUNCATED, not rounded: a
 * tip of 21,026,045 has not reached 21.03 million, and a tab that said so would
 * be ahead of the chain it reads.
 */
export function abbreviateCount(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const n = Math.max(0, Math.floor(value));
  if (n < 1_000) return String(n);
  if (n < 1_000_000) return `${(Math.floor(n / 100) / 10).toFixed(1)}K`;
  if (n < 1_000_000_000) return `${(Math.floor(n / 10_000) / 100).toFixed(2)}M`;
  return `${(Math.floor(n / 10_000_000) / 100).toFixed(2)}G`;
}

const SHANNONS_PER_CKB = 100_000_000n;

/** Shannons, as the record carries them, to whole CKB — or `null` for a value
 *  that is not an integer. */
function wholeCkb(shannons: string): number | null {
  try {
    return Number(BigInt(shannons) / SHANNONS_PER_CKB);
  } catch {
    return null;
  }
}

/** ECG·04's tone: the panel's own condition, in its own words. */
export function pulseTone(condition: EcgCondition): ModuleTabTone {
  switch (condition) {
    case 'FINE': return 'nominal';
    case 'CAUTION': return 'caution';
    case 'SYNCING': return 'syncing';
    default: return 'danger';
  }
}

/** ECG·04's value at a moment: the seconds since the last block, in the PULSE
 *  panel's own voice (`7.7S`) — or a dash before the first block. */
export function pulseTabValue(nowMs: number, lastBlockTsMs: number | null | undefined): string {
  if (lastBlockTsMs == null || !Number.isFinite(lastBlockTsMs)) return '—';
  return `${(Math.max(0, nowMs - lastBlockTsMs) / 1000).toFixed(1)}S`;
}

export function deriveModuleTabs(input: ModuleTabsInput): ModuleTab[] {
  const tabs: ModuleTab[] = [
    { id: 'chain', code: 'CKB·01', label: 'COMMON KNOWLEDGE BASE', value: abbreviateCount(input.tip), tone: 'plain' },
    { id: 'peers', code: 'PEER·02', label: 'PEER MESH', value: abbreviateCount(input.peerCount), tone: 'plain' },
    { id: 'cells', code: 'CELL·03', label: 'CELL MESH', value: abbreviateCount(input.cellsLive), tone: 'plain' },
    { id: 'pulse', code: 'ECG·04', label: 'PULSE', value: null, tone: pulseTone(input.pulseCondition) },
  ];
  if (input.daoDepositedShannons !== null) {
    const ckb = wholeCkb(input.daoDepositedShannons);
    tabs.push({
      id: 'dao',
      code: 'DAO·05',
      label: 'NERVOS DAO',
      value: ckb === null ? '—' : abbreviateCount(ckb),
      tone: 'gold',
    });
  }
  return tabs;
}
