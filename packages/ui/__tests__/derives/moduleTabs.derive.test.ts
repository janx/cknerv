import { describe, expect, it } from 'vitest';
import {
  abbreviateCount,
  deriveModuleTabs,
  MODULE_TAB_IDS,
  pulseTabValue,
  pulseTone,
} from '../../src/derives/moduleTabs.derive';

const READINGS = {
  tip: 21_026_045,
  peerCount: 12,
  cellsLive: 50_153,
  pulseCondition: 'FINE' as const,
  // 8,377,037,380.02… CKB
  daoDepositedShannons: '837703738002110308',
};

describe('the module tabs', () => {
  it.each([
    [0, '0'],
    [12, '12'],
    [999, '999'],
    [1_000, '1.0K'],
    [50_153, '50.1K'],
    [50_199, '50.1K'],
    [999_999, '999.9K'],
    [1_000_000, '1.00M'],
    [21_026_045, '21.02M'],
    [999_999_999, '999.99M'],
    [8_377_037_380, '8.37G'],
  ])('abbreviates %i as %s, and never rounds up', (value, text) => {
    expect(abbreviateCount(value)).toBe(text);
  });

  it('says nothing it cannot read', () => {
    expect(abbreviateCount(Number.NaN)).toBe('—');
    expect(abbreviateCount(-4)).toBe('0');
  });

  it('prints one value under each of the five codes, in module order', () => {
    expect(deriveModuleTabs(READINGS)).toEqual([
      { id: 'chain', code: 'CKB·01', label: 'COMMON KNOWLEDGE BASE', value: '21.02M', tone: 'plain' },
      { id: 'peers', code: 'PEER·02', label: 'PEER MESH', value: '12', tone: 'plain' },
      { id: 'cells', code: 'CELL·03', label: 'CELL MESH', value: '50.1K', tone: 'plain' },
      { id: 'pulse', code: 'ECG·04', label: 'PULSE', value: null, tone: 'nominal' },
      { id: 'dao', code: 'DAO·05', label: 'NERVOS DAO', value: '8.37G', tone: 'gold' },
    ]);
    expect(deriveModuleTabs(READINGS).map((tab) => tab.id)).toEqual([...MODULE_TAB_IDS]);
  });

  it('stands four tabs where DAO·05 would not stand at all', () => {
    const tabs = deriveModuleTabs({ ...READINGS, daoDepositedShannons: null });
    expect(tabs.map((tab) => tab.code)).toEqual(['CKB·01', 'PEER·02', 'CELL·03', 'ECG·04']);
  });

  it('leaves a deposit it cannot read as a dash, not a number', () => {
    const dao = deriveModuleTabs({ ...READINGS, daoDepositedShannons: 'not-a-number' })[4];
    expect(dao.value).toBe('—');
  });

  it('inks ECG·04 in the panel\'s own condition', () => {
    expect(pulseTone('FINE')).toBe('nominal');
    expect(pulseTone('CAUTION')).toBe('caution');
    expect(pulseTone('DANGER')).toBe('danger');
    expect(pulseTone('FLATLINE')).toBe('danger');
    expect(pulseTone('SYNCING')).toBe('syncing');
  });

  it('reads ECG·04 as the seconds since the last block, in the panel\'s voice', () => {
    expect(pulseTabValue(10_700, 3_000)).toBe('7.7S');
    expect(pulseTabValue(3_000, 3_500)).toBe('0.0S');
    expect(pulseTabValue(10_000, null)).toBe('—');
  });
});
