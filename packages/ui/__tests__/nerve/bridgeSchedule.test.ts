// The rule that decides which frame the bridge's selection runs on.
//
// The whole of the deferral is here: the component's frame reads its slot,
// asks this, and either runs the old body or does nothing. So this is where
// the four properties the deferral has to keep are pinned — that a selection
// never reads a fabric that is behind its own build, that an arm runs once,
// that a newer build supersedes a pending one, and that a fabric which has
// run PAST the pending version satisfies it rather than stranding it.
import { describe, expect, it } from 'vitest';

import {
  BRIDGE_PRE_BUILD_VERSION,
  BRIDGE_STEP_ESTIMATE_MS,
  bridgeAfterSync,
  bridgeRunDecision,
  bridgeInputVersionMatches,
  nextBridgeStep,
  type BridgeAfterSync,
  type BridgeBuildStep,
  type PendingBridgeBuild,
} from '../../src/nerve/bridgeSchedule';

/** What a React commit writes into the slot. */
function arm(version: number, serial: number): PendingBridgeBuild {
  return { version, arm: serial };
}

describe('the bridge run decision', () => {
  it('does not arm a rendered version against refs from a newer worker landing', () => {
    expect(bridgeInputVersionMatches(7, 7)).toBe(true);
    expect(bridgeInputVersionMatches(7, 8)).toBe(false);
  });
  it('does not run before the fabric of its own build has landed', () => {
    const pending = arm(7, 1);
    // The commit that published build 7 armed this; the owner is still
    // draining 7's grows across the next frames. Selecting now would pick
    // hosts by a fabric that is one to three frames behind the Cells.
    expect(bridgeRunDecision(pending, 5, 0)).toBe(false);
    expect(bridgeRunDecision(pending, 6, 0)).toBe(false);
    // The frame the drain finishes 7 is the bridge frame.
    expect(bridgeRunDecision(pending, 7, 0)).toBe(true);
  });

  it('runs an arm once, and the same slot read again is not a second build', () => {
    const pending = arm(7, 1);
    expect(bridgeRunDecision(pending, 7, 0)).toBe(true);
    // The owner consumes the arm as it fires. Whatever it does with the slot,
    // the arm itself cannot be spent twice.
    expect(bridgeRunDecision(pending, 7, 1)).toBe(false);
    expect(bridgeRunDecision(pending, 99, 1)).toBe(false);
  });

  it('lets a re-anchored build at the SAME version have its own run', () => {
    // The halo placement publishes once, part-way through boot, and the
    // anchor index it builds re-anchors the selection with no topology build
    // behind it. Keyed on the version that arm would look spent; keyed on the
    // arm it is what it is — a second thing to select for.
    expect(bridgeRunDecision(arm(7, 2), 7, 1)).toBe(true);
  });

  it('runs the newer of two arms and never the one it superseded', () => {
    // Build 8 landed while 7's fabric was still draining: the commit replaced
    // the slot, so 7 is not pending any more and cannot run at all.
    const superseded = arm(7, 1);
    const newest = arm(8, 2);
    expect(bridgeRunDecision(newest, 7, 0)).toBe(false);
    expect(bridgeRunDecision(newest, 8, 0)).toBe(true);
    // And once 8 has run, 7 is not reachable through the arm serial either.
    expect(bridgeRunDecision(superseded, 8, 2)).toBe(false);
  });

  it('takes a fabric that has run PAST the pending version, not only one that matches', () => {
    // ⭐ Why `>=` and not `===`. A build can be superseded between the arm and
    // the frame — the fabric queue drains 9 while the slot still names 8 (the
    // commit for 9 has not run yet). A fabric AHEAD of the pending build is
    // not the hazard the rule guards: the selection reads the registry and
    // the drawn fabric as they are NOW, and both are newer than the version
    // the arm carries. `===` would strand that arm until the next block.
    expect(bridgeRunDecision(arm(8, 1), 9, 0)).toBe(true);
    expect(bridgeRunDecision(arm(8, 1), 1_000, 0)).toBe(true);
  });

  it('has nothing to run when nothing is armed', () => {
    // The idle frame, which is every frame between two blocks.
    expect(bridgeRunDecision(null, 7, 0)).toBe(false);
    expect(bridgeRunDecision(null, -1, 0)).toBe(false);
  });

  it('does not hold the pre-build mount pass behind the owner sentinel', () => {
    // The owner publishes version 0 for an empty graph and `-1` for "no
    // fabric has landed" — the SAME state, two sentinels. The mount pass over
    // an empty host map has no fabric to wait for; held back, it would never
    // prime the anchor it compares against and the boot build would run one
    // selection fewer than master's.
    expect(BRIDGE_PRE_BUILD_VERSION).toBe(0);
    expect(bridgeRunDecision(arm(BRIDGE_PRE_BUILD_VERSION, 1), -1, 0)).toBe(true);
    // It is still only one run.
    expect(bridgeRunDecision(arm(BRIDGE_PRE_BUILD_VERSION, 1), -1, 1)).toBe(false);
    // And the first real build is gated again.
    expect(bridgeRunDecision(arm(1, 2), -1, 1)).toBe(false);
    expect(bridgeRunDecision(arm(1, 2), 1, 1)).toBe(true);
  });

  it('treats a scene with no fabric behind it as always caught up', () => {
    // The lab scenes mount the layer without the owner's ref; the component
    // reads `+Infinity` for them, so the first frame after a build runs it.
    expect(bridgeRunDecision(arm(42, 1), Number.POSITIVE_INFINITY, 0)).toBe(true);
  });
});

describe('the bridge build as three steps', () => {
  it('runs sync, then select, then reconcile, and then it is over', () => {
    // ⚠️ The order is the contract: the registry must be current before the
    // selection reads it, and a selection must exist before it is reconciled
    // onto the strokes. Nothing here may be reordered or folded together —
    // that is what put 33 ms on one frame.
    const walked: BridgeBuildStep[] = [];
    let step: BridgeBuildStep | null = 'sync';
    while (step !== null) {
      walked.push(step);
      step = nextBridgeStep(step);
    }
    expect(walked).toEqual(['sync', 'select', 'reconcile']);
  });

  it('seeds every first ask with the resumable slice cost', () => {
    // Whole-step estimates would make the old 15 ms selector ineligible for
    // the 12 ms ledger and force its first slice through starvation. These are
    // the first ask only; the last measured slice becomes the next estimate.
    expect(BRIDGE_STEP_ESTIMATE_MS).toEqual({
      sync: 2,
      select: 2,
      reconcile: 2,
    });
  });
});

/** Two anchor indexes, as the layer holds them: compared by identity. */
const ANCHOR = { placement: 'current' };
const OLD_ANCHOR = { placement: 'before the re-anchor' };

/** What a sync's answer leaves for the next step, without the claim. */
const verdictOf = (after: BridgeAfterSync<unknown>) => ({
  verdict: after.verdict,
  step: after.step,
});

describe('what a newer arm inherits from the sequence it replaced', () => {
  // No claim in these: the layer holds nothing selected against this anchor
  // index, so the skip is not on the table and only the inheritance is.
  it('re-selects whenever the sync says a host moved', () => {
    // The one thing the arm has always guaranteed: a selection over one
    // build's hosts is never reconciled onto another build's strokes.
    for (const step of ['select', 'reconcile'] as const) {
      expect(verdictOf(bridgeAfterSync(null, ANCHOR, true, step, true)))
        .toEqual({ verdict: 'select', step: 'select' });
    }
  });

  it('takes the replaced sequence\'s place when its own sync moved nothing', () => {
    // At the step it was at — a part-run selector carries over just as a
    // part-landed reconcile does.
    expect(verdictOf(bridgeAfterSync(null, ANCHOR, false, 'select', true)))
      .toEqual({ verdict: 'resume', step: 'select' });
    expect(verdictOf(bridgeAfterSync(null, ANCHOR, false, 'reconcile', true)))
      .toEqual({ verdict: 'resume', step: 'reconcile' });
  });

  it('re-selects for a sequence that was still in its own sync', () => {
    // Nothing was chosen yet, so there is nothing to inherit.
    expect(verdictOf(bridgeAfterSync(null, ANCHOR, false, 'sync', true)))
      .toEqual({ verdict: 'select', step: 'select' });
    expect(verdictOf(bridgeAfterSync(null, ANCHOR, false, null, true)))
      .toEqual({ verdict: 'select', step: 'select' });
  });

  it('re-selects when the anchor index the plans were built against is gone', () => {
    // A re-anchor arms a build of its own, and every plan is keyed on the
    // index it was planned in.
    expect(verdictOf(bridgeAfterSync(OLD_ANCHOR, ANCHOR, false, 'reconcile', false)))
      .toEqual({ verdict: 'select', step: 'select' });
  });
});

describe('what the layer may claim it holds', () => {
  // ⭐ The claim is the anchor index the last LANDED reconcile selected
  // against; the layer writes it there and nowhere else. These walk the
  // claim through whole sequences the way the layer threads it: each sync's
  // answer hands back the claim the next one is asked with.
  it('skips a quiet build against the selection the layer holds', () => {
    // The steady state of a composed stage: X reconciled against this index,
    // and the next build's sync moved nothing.
    const after = bridgeAfterSync(ANCHOR, ANCHOR, false, null, false);
    expect(after).toEqual({ verdict: 'skip', step: null, claim: ANCHOR });
    // The skip still wins over an inheritance it would make pointless.
    expect(bridgeAfterSync(ANCHOR, ANCHOR, false, 'reconcile', true).verdict)
      .toBe('skip');
  });

  it('resumes, and does not skip, a quiet build whose predecessor moved hosts and never reconciled', () => {
    // X reconciled against ANCHOR. Build A's sync moved a host, and A goes on
    // to select.
    let claim: typeof ANCHOR | null = ANCHOR;
    const a = bridgeAfterSync(claim, ANCHOR, true, null, false);
    expect(a.verdict).toBe('select');
    claim = a.claim;

    // A newer arm B replaces A part-way through its selection. B's own sync
    // compares against the registry A committed and answers that nothing
    // moved — which, with X's claim still standing, was a skip onto X's
    // strokes. B takes A's place instead.
    const b = bridgeAfterSync(claim, ANCHOR, false, 'select', true);
    expect(b).toEqual({ verdict: 'resume', step: 'select', claim: null });
    // Because A's sync took the claim back the moment it answered: the
    // registry said something the layer did not hold.
    expect(a).toEqual({ verdict: 'select', step: 'select', claim: null });

    // And the same quiet answer while A was landing its reconcile goes on with
    // that reconcile, not with a skip over a half-landed layer.
    expect(bridgeAfterSync(claim, ANCHOR, false, 'reconcile', true))
      .toEqual({ verdict: 'resume', step: 'reconcile', claim: null });
  });

  it('re-selects for the next quiet build when the selection threw', () => {
    // X reconciled; A's sync moved a host, and A's selection threw. A step B
    // that threw leaves nothing to reconcile, so A closes without landing —
    // no reconcile, no claim.
    let claim: typeof ANCHOR | null = ANCHOR;
    claim = bridgeAfterSync(claim, ANCHOR, true, null, false).claim;

    // B arrives with nothing to inherit and a sync that moved nothing. The
    // layer still holds X's strokes, so B has to select.
    const b = bridgeAfterSync(claim, ANCHOR, false, null, false);
    expect(b).toEqual({ verdict: 'select', step: 'select', claim: null });
    expect(claim).toBeNull();

    // Once B's reconcile lands, the layer claims it, and quiet builds skip
    // again.
    claim = ANCHOR;
    expect(bridgeAfterSync(claim, ANCHOR, false, null, false).verdict).toBe('skip');
  });

  it('keeps the claim across a quiet sync, and keeps no claim to another anchor index', () => {
    // A quiet sync leaves whatever the layer held — including a claim to the
    // index before a re-anchor, which no build against the new one can skip on.
    expect(bridgeAfterSync(OLD_ANCHOR, ANCHOR, false, null, false))
      .toEqual({ verdict: 'select', step: 'select', claim: OLD_ANCHOR });
    expect(bridgeAfterSync(OLD_ANCHOR, ANCHOR, true, null, false).claim).toBeNull();
  });
});
