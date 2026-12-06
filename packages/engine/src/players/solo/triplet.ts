// A triplet on one pulse: where a line bar's pulse is two eighths and the next pulse is struck,
// the pulse's two notes become three, even as heard: a turn (the note, the step above, the note,
// then down a step into the next pulse's note) or a run of three steps into the next pulse's
// note. Written off the grid where the band's swing puts the thirds of the pulse (`unswing`), as
// a run in double time is, so that the feel's swing does not bend them into a swung pair. It is
// made from a phrase already written, offered beside it, and the critic judges both.

import type { Meter } from "../../chart/types.ts";
import { PPQ } from "../../chart/types.ts";
import { unswing } from "../../perform/feel.ts";
import { onPulse, pulseTicks } from "../../perform/meter.ts";
import type { Rng } from "../../rng.ts";
import { isChordTone, leads, type Pool } from "./harmony.ts";
import type { Spot } from "./line.ts";
import type { Phrase, Placed } from "./phrases.ts";
import type { World } from "./slots.ts";

/** The two shapes a triplet takes. */
export type TripletShape = "turn" | "run";

/** The widest move into a triplet's first note from the note before it: a fourth (AU-35). */
const INTO = 5;

/** Whether a pitch is neither a tone of its pool's chord nor of the chord's own scale. */
function outside(pool: Pool, pitch: number): boolean {
  const pc = ((pitch % 12) + 12) % 12;
  return !pool.chord.has(pc) && !pool.scale.has(pc);
}

/**
 * Whether a bar's pulses are quarters that two eighths fill: the only pulse a triplet of
 * eighths is three of. Not a dotted pulse, already three eighths (six-eight, twelve-eight), and
 * not a bar whose pulses are of two lengths.
 */
export function tripletBar(meter: Meter): boolean {
  return meter.unit === 4 && pulseTicks(meter).every((pulse) => pulse === PPQ);
}

/**
 * A rung of the style's notes a step from a pitch, one way, in a pool: undefined where none is.
 * Only a tone of the chord or of its own scale: a note from outside it (a blue note, the bebop
 * scale's passing tone) is on its way to the note a half step from it, which a triplet's steps
 * do not promise.
 */
function stepFrom(pool: Pool, from: number, way: 1 | -1, step: number): number | undefined {
  const rungs = pool.ladder.filter((pitch) => {
    const pc = ((pitch % 12) + 12) % 12;
    return (pool.chord.has(pc) || pool.scale.has(pc)) && !pool.leading.has(pc);
  });
  const next =
    way > 0 ? rungs.find((pitch) => pitch > from) : rungs.findLast((pitch) => pitch < from);
  return next !== undefined && Math.abs(next - from) <= step ? next : undefined;
}

/**
 * The phrase with a triplet on one of its pulses, or null where none will go: no pulse of a
 * line bar that is two eighths with the next pulse of the bar struck, among eighths, with no
 * chord arriving inside it; or pitches that leave the phrase's register or do not go by step.
 * Tried shape by shape, in an order drawn by the style's weights, and pulse by pulse from one
 * drawn.
 */
export function tripletOf(world: World, phrase: Phrase, rng: Rng): Phrase | null {
  const triplet = world.solo.triplet;
  if (!triplet) return null;
  // Never quicker than the instrument plays, by the measure a run in double time is held to:
  // three notes to the quarter, as heard.
  if ((3 * world.ticksPerSecond) / PPQ > world.instrument.fastest + 1e-9) return null;
  const { slot } = phrase;
  const line = phrase.line;
  const step = world.solo.line.step;
  const partOf = (spot: Spot) => phrase.bars[slot.bars.indexOf(spot.bar)];

  // Where it may go: a pulse of a line bar whose notes are its two eighths, the next pulse of the
  // bar struck and held an eighth at least, the note before (if any) an eighth or more before it,
  // and no chord arriving inside the pulse. Among eighths, so it is never heard as part of a run of
  // quicker notes (`burstsIn`).
  const places: number[] = [];
  line.forEach((a, i) => {
    const [b, c] = [line[i + 1], line[i + 2]];
    if (!b || !c || a.lead || b.lead || c.lead) return;
    const { bar, tick } = a.spot;
    if (!tripletBar(bar.meter)) return;
    const half = PPQ / 2;
    const plan = partOf(a.spot);
    if (plan?.part !== "L" || plan.stab) return;
    const at = tick - bar.start;
    if (!onPulse(bar.meter, at) || at + PPQ >= bar.ticks) return;
    if (a.spot.hold !== half || b.spot.bar !== bar || b.spot.tick !== tick + half) return;
    if (b.spot.hold !== half || c.spot.bar !== bar || c.spot.tick !== tick + PPQ) return;
    if (c.spot.hold < half) return;
    // Not the phrase's first note: a pickup (its own, or one the pass before made) is written to
    // land on that note, and a triplet rewrites it from the next pulse backwards. Nor straight
    // after a note of a pickup.
    const before = line[i - 1];
    if (!before || before.lead || tick - before.spot.tick < half) return;
    // A note from outside the chord's scale before it (a chromatic approach, the bebop scale's
    // passing tone) is on its way to the pulse's note a half step on, which the triplet would
    // take the place of: it is not left hanging.
    if (leads(before.spot.pool, before.pitch) || outside(before.spot.pool, before.pitch)) return;
    const here = world.arrivalAt(tick);
    if (!here || world.arrivalAt(tick + PPQ - 1)?.index !== here.index) return;
    places.push(i);
  });
  if (places.length === 0) return null;

  const draw = rng.fork("triplet");
  const shapes: TripletShape[] = (["turn", "run"] as const).filter((shape) => triplet[shape] > 0);
  if (shapes.length === 0) return null;
  const firstShape = draw.fork("shape").weighted(shapes, (shape) => triplet[shape]);
  const order = [firstShape, ...shapes.filter((shape) => shape !== firstShape)];
  const from = draw.fork("pulse").int(places.length);
  const pulses = [...places.slice(from), ...places.slice(0, from)];
  const ways: (1 | -1)[] = draw.fork("way").chance(0.5) ? [1, -1] : [-1, 1];
  const { low, high } = slot;
  const inside = (pitch: number) => pitch >= low && pitch <= high;

  for (const shape of order) {
    for (const i of pulses) {
      const c = line[i + 2]!;
      const { pool } = line[i]!.spot;
      const before = line[i - 1]!;
      // The pulse's note: a chord tone, as a note on a pulse is (not one that may only pass),
      // come to from the note before by a fourth at most and not that note again.
      const opens = (first: number) =>
        isChordTone(pool, first) &&
        !pool.passing.has(((first % 12) + 12) % 12) &&
        first !== before.pitch &&
        Math.abs(first - before.pitch) <= INTO;
      let pitches: number[] | null = null;
      if (shape === "turn") {
        // The note, the step above, the note; the note a step above the next pulse's note, so
        // that it goes down a step into it. (Up into it, the step above would come again: a
        // trill, a-b-a-b, not a turn.)
        const note = stepFrom(pool, c.pitch, 1, step);
        const above = note === undefined ? undefined : stepFrom(pool, note, 1, step);
        // Not the note before again: before, note, above, note would be a trill (SO-25).
        if (note !== undefined && above !== undefined && opens(note) && above !== before.pitch) {
          pitches = [note, above, note];
        }
      } else {
        // Three steps one way into the next pulse's note, the first on the pulse.
        for (const way of ways) {
          const back = -way as 1 | -1;
          const third = stepFrom(pool, c.pitch, back, step);
          const second = third === undefined ? undefined : stepFrom(pool, third, back, step);
          const first = second === undefined ? undefined : stepFrom(pool, second, back, step);
          if (first === undefined || second === undefined || third === undefined) continue;
          if (!opens(first)) continue;
          pitches = [first, second, third];
          break;
        }
      }
      if (pitches === null || !pitches.every(inside)) continue;
      return withTriplet(world, phrase, i, pitches, shape);
    }
  }
  return null;
}

/** The phrase with the pulse at `i` (its note and the "and" after it) played as three notes. */
function withTriplet(
  world: World,
  phrase: Phrase,
  i: number,
  pitches: readonly number[],
  shape: TripletShape,
): Phrase {
  const line = phrase.line;
  const [a, b, c] = [line[i]!, line[i + 1]!, line[i + 2]!];
  const { bar } = a.spot;
  const at = a.spot.tick - bar.start;
  // Even as heard: a third of the pulse apart where the band's swing puts them, written where
  // the swing must start from to put them there.
  const ticks = [0, 1, 2].map(
    (j) => bar.start + Math.round(unswing(at + (j * PPQ) / 3, world.feel)),
  );
  const notes: Placed[] = ticks.map((tick, j) => {
    const hold = (ticks[j + 1] ?? c.spot.tick) - tick;
    const spot: Spot = {
      ...(j === 0 ? a.spot : b.spot),
      tick,
      hold,
      lands: j === 0 ? a.spot.lands : false,
    };
    return { spot, pitch: pitches[j]! };
  });
  return {
    ...phrase,
    kind: `${phrase.kind}, a triplet ${shape}`,
    line: [...line.slice(0, i), ...notes, ...line.slice(i + 2)],
    plain: phrase,
    triplet: { at: a.spot.tick, shape },
  };
}
