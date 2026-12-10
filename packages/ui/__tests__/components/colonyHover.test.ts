// H-4: every mark in the colony a pointer can land on answers it, from ONE
// hover pair, on ONE clock. The measured peers stepped in a frame; the sighted
// beads and the cohorts answered with the cursor alone. R3F cannot run in
// jsdom, so the rule lands as the pure lookup the writer calls, the material
// programs that read the pair, and source pins that the layers are wired to
// one pair — the same pair object, end to end.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { colonyHoverPosition, stagedPickTargets } from '../../src/components/ColonyNodes';
import {
  COHORT_HOVER_EXTENT,
  COHORT_HOVER_FOCUS,
  lensFarNucleus,
  makeCohortLensMaterial,
} from '../../src/materials/colonyLens';
import {
  makeColonyHoverUniforms,
  MEASURED_HOVER_EXTENT,
  MEASURED_HOVER_FOCUS,
  PEER_CLOUD_HOVER_EXTENT,
} from '../../src/materials/peerNodeMaterial';
import type { NetworkNode } from '../../src/types';

const node = (id: string, over: Partial<NetworkNode> = {}): NetworkNode => ({
  id,
  kind: 'sighted',
  pos: [0, 20, 0],
  ...over,
} as NetworkNode);

/** Source with its comments removed: this repository quotes its own rules in
 *  prose, so a source pin must not be satisfied by a sentence. */
function code(file: string): string {
  return readFileSync(resolve(process.cwd(), 'src', file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

describe('the colony finds the hovered mark by id and tier', () => {
  const measured = [
    node('peer-graph-id', { kind: 'measured', pos: [1, 2, 3], peer: { node_id: 'QmPeer' } as NetworkNode['peer'] }),
  ];
  const staged = stagedPickTargets(
    [node('QmSighted', { pos: [4, 5, 6] })],
    [node('attested:0xabc', { kind: 'attested', pos: [7, 8, 9] })],
  );

  it('answers every tier the colony draws', () => {
    // A measured peer's word is its peer id, not its graph id.
    expect(colonyHoverPosition('measured', 'QmPeer', measured, staged)).toEqual([1, 2, 3]);
    expect(colonyHoverPosition('sighted', 'QmSighted', measured, staged)).toEqual([4, 5, 6]);
    expect(colonyHoverPosition('cohort', 'attested:0xabc', measured, staged)).toEqual([7, 8, 9]);
  });

  it('answers nothing for LOCAL, for no word, and for a node no longer staged', () => {
    // LOCAL's mark is the galaxy's; it answers its own hover there.
    expect(colonyHoverPosition('local', 'ckb:local', measured, staged)).toBeUndefined();
    expect(colonyHoverPosition(undefined, undefined, measured, staged)).toBeUndefined();
    expect(colonyHoverPosition('sighted', 'QmRetired', measured, staged)).toBeUndefined();
  });

  it('never lends one tier\'s mark to another tier\'s word', () => {
    // A measured peer's id and a sighted node's are both `Qm…`.
    expect(colonyHoverPosition('sighted', 'QmPeer', measured, staged)).toBeUndefined();
    expect(colonyHoverPosition('measured', 'QmSighted', measured, staged)).toBeUndefined();
    expect(colonyHoverPosition('cohort', 'QmSighted', measured, staged)).toBeUndefined();
  });
});

describe('a cohort answers from the same pair', () => {
  it('reads the colony\'s pair, at its own seat, on the term that is the object', () => {
    const hover = makeColonyHoverUniforms();
    const lens = makeCohortLensMaterial(hover);
    expect(lens.uniforms.uHover).toBe(hover.uHover);
    expect(lens.uniforms.uHoverFade).toBe(hover.uHoverFade);
    // The instance's seat in the colony frame, before the colony turns it.
    expect(lens.vertexShader).toContain('vec4 hoverSeat = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);');
    expect(lens.vertexShader).toContain('distance(hoverSeat.xyz, uHover.xyz)');
    expect(lens.vertexShader).toContain('distance(hoverSeat.xyz, uHoverFade.xyz)');
    expect(lens.fragmentShader).toContain('varying float vHover;');
    // The nucleus — the thing a viewer sees — wider and brighter.
    expect(lens.fragmentShader).toContain(
      `uFarGlowR * vMass * (1.0 + ${COHORT_HOVER_EXTENT.toFixed(2)} * vHover)`,
    );
    expect(lens.fragmentShader).toContain(
      `* (1.0 + ${COHORT_HOVER_FOCUS.toFixed(2)} * vHover)`,
    );
    // The same growth as a hovered peer in WORLD terms: the measured halo's
    // +18 % of 8.4 wu, against +60 % of a cohort's ~2-wu heart.
    expect(PEER_CLOUD_HOVER_EXTENT * 2).toBeCloseTo(MEASURED_HOVER_EXTENT * 8.4, 0);
    // A lens built alone stands unhovered on a pair nothing writes.
    expect(makeCohortLensMaterial().uniforms.uHover.value.w).toBe(0);
  });

  it('is the staged tiers\' size and the measured peer\'s light, in the mirror the tests read', () => {
    expect(COHORT_HOVER_EXTENT).toBe(PEER_CLOUD_HOVER_EXTENT);
    expect(COHORT_HOVER_FOCUS).toBe(MEASURED_HOVER_FOCUS);
    // At the centre the nucleus is FOCUS brighter…
    expect(lensFarNucleus(0, 1, 0, 1) / lensFarNucleus(0)).toBeCloseTo(1 + COHORT_HOVER_FOCUS, 12);
    // …and the whole profile stands EXTENT wider: at (1 + EXTENT)·r it is the
    // resting profile at r, times the light.
    for (const r of [0.2, 0.5, 1, 1.5]) {
      expect(lensFarNucleus(r * (1 + COHORT_HOVER_EXTENT), 1, 0, 1) / (1 + COHORT_HOVER_FOCUS))
        .toBeCloseTo(lensFarNucleus(r), 12);
    }
    // At rest the mirror is the reading it always was.
    expect(lensFarNucleus(0.4, 1, 0, 0)).toBe(lensFarNucleus(0.4));
  });
});

describe('one pair, wired end to end', () => {
  it('is owned above both colony layers and handed to each', () => {
    const colony = code('components/NetworkColony.tsx');
    expect(colony).toContain('const colonyHover = useMemo(() => makeColonyHoverUniforms(), []);');
    // Both siblings take the SAME object.
    expect(colony.match(/hoverUniforms=\{colonyHover\}/g)).toHaveLength(2);
    const nodes = colony.slice(colony.indexOf('<ColonyNodes'), colony.indexOf('/>', colony.indexOf('<ColonyNodes')));
    const cohorts = colony.slice(colony.indexOf('<ColonyCohorts'), colony.indexOf('/>', colony.indexOf('<ColonyCohorts')));
    expect(nodes).toContain('hoverUniforms={colonyHover}');
    expect(cohorts).toContain('hoverUniforms={colonyHover}');
  });

  it('is written once and read by all three tiers', () => {
    const nodes = code('components/ColonyNodes.tsx');
    // One writer: the colony's own frame loop.
    expect(nodes.match(/writeColonyHoverUniforms\(/g)).toHaveLength(1);
    expect(nodes.match(/stepStageHover\(/g)).toHaveLength(1);
    // Measured halos and the staged clouds are built on it…
    expect(nodes).toContain('makeMeasuredPeerHalosMaterial(shockwaveUniforms, hoverUniforms)');
    expect(nodes).toContain('makePeerCloudMaterial(shockwaveUniforms, tone, hoverUniforms)');
    expect(nodes.match(/hoverUniforms=\{hover\}/g)).toHaveLength(2);
    // …and the cohorts' lens beside them.
    const cohorts = code('components/ColonyCohorts.tsx');
    expect(cohorts).toContain('makeCohortLensMaterial(hoverUniforms)');
  });
});
