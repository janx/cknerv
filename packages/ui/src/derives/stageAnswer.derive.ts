// How a mark on the stage ANSWERS — a hover, a selection — over time.
//
// The colony's marks and the chain anchor are drawn by shaders and written
// from frame loops, so the HUD's motion ladder (`HUD_MOTION`, CSS transitions)
// cannot reach them; a uniform has no `transition`. What reaches them is this:
// one exponential approach at one rate, so every mark the pointer can land on
// arrives at its answer on the same clock — and a mark that changes in one
// frame reads as a glitch rather than as an answer.
//
// Pure and THREE-free: the frame loops call it, the tests ask it questions a
// renderer cannot.

/**
 * The rate, per second, at which a stage mark answers a hover or a selection.
 *
 * Twelve is the rate the chain anchor's halo already eased at, and it is the
 * stage's spelling of the ladder's `flip` (120 ms): an exponential at 12/s has
 * covered 76 % of the way by the end of a flip and 95 % by a quarter second,
 * which is where a CSS `flip` fade beside it on the same mark — the LOCAL word
 * — has finished. One rate for the halo, the wireframe, the reticle and every
 * colony tier, so one mark never arrives on three clocks.
 */
export const STAGE_ANSWER_RATE = 12;

/** The longest step one frame may take. A backgrounded tab hands its first
 *  frame back a delta of whole seconds; an answer is a few hundred ms, so a
 *  frame that long has nothing to show but the end, and the clamp keeps the
 *  arithmetic in a range where it means something. */
const STAGE_ANSWER_MAX_STEP_S = 0.1;

/** How close is "there". Under it the answer snaps to its target, so a
 *  converged mark stops being written at all. */
const STAGE_ANSWER_SNAP = 1e-3;

/**
 * One frame of a stage mark's answer: `current` moved toward `target` by an
 * exponential approach at `rate`.
 *
 * ⭐ FRAME-RATE INDEPENDENT BY CONSTRUCTION, which a `min(1, dt · rate)` lerp is
 * only approximately: `exp(−rate · dt)` composes, so two frames of `dt` land
 * exactly where one frame of `2 · dt` does, and a 120 Hz display answers on the
 * same clock as a 60 Hz one. It never overshoots (the factor is in (0, 1]), so
 * a rising answer never passes its target and a falling one never dips below.
 *
 * Under reduced motion it writes the target: a hover is a stage event, and
 * `MOTION_POLICY.stage.eventsAtEndState` says an event shows its end.
 *
 * A NaN or negative `dt` takes no step rather than poisoning the mark.
 */
export function stageAnswerEase(
  current: number,
  target: number,
  dt: number,
  reduced = false,
  rate = STAGE_ANSWER_RATE,
): number {
  if (reduced) return target;
  // Comparisons rather than `Math.min`, so a NaN takes no step.
  const step = dt > STAGE_ANSWER_MAX_STEP_S
    ? STAGE_ANSWER_MAX_STEP_S
    : dt > 0 ? dt : 0;
  if (step === 0) return current;
  const next = target + (current - target) * Math.exp(-rate * step);
  return Math.abs(next - target) < STAGE_ANSWER_SNAP ? target : next;
}

/** One hovered mark: which one (`key`, the hover word's id), where it stands
 *  (in the frame its draw compares against), and how far its answer has come
 *  (`w`, 0 at rest, 1 answered). */
export interface StageHoverSlot {
  key: string | null;
  x: number;
  y: number;
  z: number;
  w: number;
}

/**
 * The hover a whole tier answers with, as TWO slots.
 *
 * ⭐ TWO, BECAUSE THE MARK THE POINTER LEFT HAS TO FALL WHILE THE NEXT ONE
 * RISES. One slot can only do one of three wrong things on a direct hand-off
 * from mark A to mark B: jump its position to B at A's weight (B lights in one
 * frame — the step this module exists to remove), drop to zero first (A goes
 * out in one frame), or hold B back until A has faded (the answer arrives a
 * quarter second late). With two, `on` is the mark under the pointer and rises
 * from zero, `off` is the mark it left and falls from wherever it was, at its
 * own position, which it keeps for exactly that reason.
 */
export interface StageHoverSlots {
  on: StageHoverSlot;
  off: StageHoverSlot;
}

export function makeStageHoverSlots(): StageHoverSlots {
  return {
    on: { key: null, x: 0, y: 0, z: 0, w: 0 },
    off: { key: null, x: 0, y: 0, z: 0, w: 0 },
  };
}

/**
 * One frame of a tier's hover: `key` is the mark under the pointer now (null
 * for none) and `pos` where it stands. Mutates `slots` in place — it runs
 * every frame of the tab's life and allocates nothing — and returns whether
 * anything a draw reads moved, so a converged, unhovered tier costs no
 * uniform write.
 *
 * - A new mark takes `on` from zero; the mark it replaces moves to `off` and
 *   falls from its own weight, at its own position.
 * - ⭐ A mark the pointer RETURNS to while it is still falling is the one in
 *   `off`, and the two slots swap: it rises from where it had fallen to,
 *   never from zero — a pointer wobbling across a border between two marks
 *   must not strobe either of them.
 * - Of the two marks that could hold `off` (the one being left, the one already
 *   falling), the brighter is kept; the other has less light left to cut.
 */
export function stepStageHover(
  slots: StageHoverSlots,
  key: string | null,
  pos: readonly [number, number, number] | null | undefined,
  dt: number,
  reduced = false,
): boolean {
  let moved = false;
  const live = pos == null ? null : key;
  if (live !== slots.on.key) {
    moved = true;
    if (live !== null && live === slots.off.key) {
      const returning = slots.off;
      slots.off = slots.on;
      slots.on = returning;
    } else {
      if (slots.on.w >= slots.off.w) {
        const left = slots.on;
        slots.on = slots.off;
        slots.off = left;
      }
      slots.on.key = live;
      slots.on.w = 0;
    }
  }
  if (live !== null && pos != null) {
    const on = slots.on;
    if (on.x !== pos[0] || on.y !== pos[1] || on.z !== pos[2]) {
      on.x = pos[0];
      on.y = pos[1];
      on.z = pos[2];
      moved = true;
    }
  }
  const onW = stageAnswerEase(slots.on.w, slots.on.key === null ? 0 : 1, dt, reduced);
  const offW = stageAnswerEase(slots.off.w, 0, dt, reduced);
  if (onW !== slots.on.w || offW !== slots.off.w) moved = true;
  slots.on.w = onW;
  slots.off.w = offW;
  if (offW === 0) slots.off.key = null;
  return moved;
}
