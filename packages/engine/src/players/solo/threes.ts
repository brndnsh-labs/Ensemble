// A figure in threes across the beat: late in a solo, over a span of the line's own running
// notes, the pitches go in groups of three (the style's `group`), each group a run, each starting
// a note of the style's on from where the group before started (the first on a chord tone), so
// the same shape is said again and again a step along. The rhythm is the line's, note for note:
// a group of three eighths is a beat and a half, so the groups fall across the beat and the
// figure drifts against the bar until it lands, on a chord tone on a pulse, held, further on
// than any note of it. Each group's first note is struck louder. It is made from a phrase
// already written, offered beside it, and the critic judges both.

import { onPulse, pulseTicks } from "../../perform/meter.ts";
import type { Rng } from "../../rng.ts";
import type { ToneRole } from "../../theory/chord.ts";
import { mod12 } from "../../theory/pitch.ts";
import { RUN_STEP } from "./critique.ts";
import { isChordTone, leads } from "./harmony.ts";
import type { Spot } from "./line.ts";
import type { Phrase, Placed } from "./phrases.ts";
import type { Slot, World } from "./slots.ts";
import { levelIndex } from "./slots.ts";
import type { SoloStyle } from "./style.ts";

/** The widest move into, inside, or out of a figure: a fifth (SO-02, AU-35), as a run's. */
const WIDEST = 7;
/** The widest move into a figure from the line's last note before it: a fourth (AU-35). */
const INTO = 5;
/** The fewest groups that are a figure: two are a turn and a turn back (`threesIn` reads no fewer). */
const FEWEST = 3;

/**
 * Where a figure in threes may go: in a solo's later half, not its first or last phrase, the
 * climb or where the tune ends, at the busiest level the style's arc asks for or busier. The
 * soloist offers one only here, and `solo.threes` reads one only here, so a plain line that
 * happens to fall in threes elsewhere is not counted as one.
 */
export function mayGroup(solo: SoloStyle, slot: Slot): boolean {
  if (slot.first || slot.last || slot.peak || slot.bars.at(-1)!.ending !== null) return false;
  if (2 * (slot.chorus * slot.count + slot.index) < slot.of * slot.count) return false;
  const { stages, peak } = solo.arc;
  const named = [...stages.map((stage) => stage.density), peak.density];
  const busiest = Math.max(
    ...named.map((name) => solo.levels.findIndex((one) => one.name === name)),
  );
  return levelIndex(solo, slot.level) >= busiest;
}

/** A note on a pulse, or where a chord arrives, is a chord tone: the notes a group may take there. */
function allowed(spot: Spot, pitch: number): boolean {
  const { pool } = spot;
  if (pool.leading.has(((pitch % 12) + 12) % 12)) return false;
  const lands = spot.lands || onPulse(spot.bar.meter, spot.tick - spot.bar.start);
  return !lands || isChordTone(pool, pitch);
}

/** The next note of the style's notes from a pitch, one way, that may stand on a spot. */
function onward(spot: Spot, from: number, way: 1 | -1): number | undefined {
  const ladder = spot.pool.ladder;
  const rungs = way > 0 ? ladder.filter((p) => p > from) : ladder.filter((p) => p < from).reverse();
  return rungs.find((pitch) => allowed(spot, pitch));
}

/**
 * The next note of the style's notes from a pitch, one way, that a group may start on: one that
 * may stand on the spot, and not one that may only pass, since the group's first note is struck
 * louder. On a pulse only a chord tone may stand, so a group starting there takes the next chord
 * tone, past any note of the scale between.
 */
function opening(spot: Spot, from: number, way: 1 | -1): number | undefined {
  const ladder = spot.pool.ladder;
  const rungs = way > 0 ? ladder.filter((p) => p > from) : ladder.filter((p) => p < from).reverse();
  return rungs.find(
    (pitch) => allowed(spot, pitch) && !spot.pool.passing.has(((pitch % 12) + 12) % 12),
  );
}

/**
 * The next chord tone of a spot's chord from a pitch, one way: where a figure lands. Where the
 * landing is the phrase's last note, one of the tones the phrase was asked to end on (`ending`):
 * an answer comes to rest, a question is left open, as the phrase it was made from.
 */
function nextTone(
  spot: Spot,
  from: number,
  way: 1 | -1,
  ending: readonly ToneRole[] | undefined,
): number | undefined {
  const ladder = spot.pool.ladder;
  const rungs = way > 0 ? ladder.filter((p) => p > from) : ladder.filter((p) => p < from).reverse();
  const role = (pitch: number) => spot.pool.tones.find((tone) => tone.pc === mod12(pitch))?.role;
  return rungs.find(
    (pitch) =>
      isChordTone(spot.pool, pitch) &&
      allowed(spot, pitch) &&
      (ending === undefined || ending.includes(role(pitch)!)),
  );
}

/**
 * The line's own running unit: the commonest distance from one of its notes to the next, inside
 * a bar or across a barline with nothing between (the shorter where two are as common).
 */
export function runningUnit(line: readonly Placed[]): number | null {
  const counts = new Map<number, number>();
  line.forEach((note, i) => {
    const next = line[i + 1];
    if (!next || note.lead || next.lead) return;
    const gap = next.spot.tick - note.spot.tick;
    if (gap > note.spot.hold) return;
    counts.set(gap, (counts.get(gap) ?? 0) + 1);
  });
  let best: number | null = null;
  for (const [gap, count] of counts) {
    const most = best === null ? -1 : counts.get(best)!;
    if (count > most || (count === most && gap < best!)) best = gap;
  }
  return best;
}

/**
 * The phrase with a figure in threes in it, or null where none will go: no note on a pulse, held
 * a pulse, that a span of the line's running notes as long as the style asks runs into; a unit
 * whose groups would be whole pulses; or pitches that leave the phrase's register, leap more than
 * a fifth, or strike one note twice running, however the figure is begun.
 */
export function threesOf(world: World, phrase: Phrase, rng: Rng): Phrase | null {
  const threes = world.solo.threes;
  if (!threes) return null;
  const { slot } = phrase;
  const first = slot.bars[0]!;
  const { meter } = first;
  const alike = (bar: (typeof slot.bars)[number]) =>
    bar.ticks === first.ticks && bar.meter.beats === meter.beats && bar.meter.unit === meter.unit;
  if (!slot.bars.every(alike)) return null;
  const pulses = pulseTicks(meter);
  const pulse = pulses[0]!;
  if (pulses.some((one) => one !== pulse)) return null;
  const { group } = threes;
  const line = phrase.line;
  const unit = runningUnit(line);
  // A running unit inside the pulse, whose groups fall across it.
  if (unit === null || unit >= pulse || pulse % unit !== 0 || (group * unit) % pulse === 0) {
    return null;
  }
  const fewest = Math.max(FEWEST, Math.ceil((threes.bars.shortest * first.ticks) / (group * unit)));
  const most = Math.floor((threes.bars.longest * first.ticks) / (group * unit));
  if (most < fewest) return null;
  const partOf = (spot: Spot) => phrase.bars[slot.bars.indexOf(spot.bar)]?.part;

  // Where it may land, latest first: a note on a pulse, held a pulse, that the line's running
  // notes run into; and how many of them run into it, every one struck a unit after the last.
  const landings: { at: number; run: number }[] = [];
  line.forEach((note, i) => {
    const { spot } = note;
    if (note.lead || spot.hold < pulse || !onPulse(meter, spot.tick - spot.bar.start)) return;
    let run = 0;
    while (run < i) {
      const [one, after] = [line[i - run - 1]!, line[i - run]!];
      const part = partOf(one.spot);
      if (one.lead || (part !== "L" && part !== "E")) break;
      if (after.spot.tick - one.spot.tick !== unit || one.spot.hold !== unit) break;
      run++;
    }
    // Out of the line: a note of it before the figure, to come to the figure from.
    if (run >= fewest * group + 1) landings.push({ at: i, run: run - 1 });
  });
  if (landings.length === 0) return null;

  // A length drawn from those the style allows, then each shorter one; the way drawn, then the
  // other; each group running against the way the figure goes first (3 2 1, 4 3 2: no note goes
  // back to the one two before it, SO-25), then with it (1 2 3, 2 3 4: the shape players run).
  // Run with the way, every join of two groups is a four-note trill (2 3 | 2 3): that is the
  // scale in threes itself, and it is kept, an exemption from SO-02's share of trills and from
  // SO-25. Without it about half the figures would go (#2422: 21 of 43 left in its scan).
  const draw = rng.fork("threes");
  const drawn = fewest + draw.fork("length").int(most - fewest + 1);
  const ways: (1 | -1)[] = draw.fork("way").chance(0.5) ? [1, -1] : [-1, 1];
  for (const { at, run } of landings.reverse()) {
    for (let k = Math.min(drawn, Math.floor(run / group)); k >= fewest; k--) {
      for (const way of ways) {
        for (const inner of [-way, way] as (1 | -1)[]) {
          const made = figure(world, phrase, at, k * group, way, inner);
          if (made) return made;
        }
      }
    }
  }
  return null;
}

/**
 * The figure of `count` notes into the note at `at`, or null where it will not go: its groups'
 * first notes going `way`, each a note of the style's on from the last; each group running
 * `inner`, a note of the style's at a time (a chord tone on a pulse, so a rung may be passed by
 * there); the line turning at every group's first note, which with the accent is what is heard
 * as the group. Begun on the chord tone nearest the note before it, within a fourth.
 */
function figure(
  world: World,
  phrase: Phrase,
  at: number,
  count: number,
  way: 1 | -1,
  inner: 1 | -1,
): Phrase | null {
  const threes = world.solo.threes!;
  const { group, accent } = threes;
  const { slot } = phrase;
  const line = phrase.line;
  const from = at - count;
  const before = line[from - 1]!;
  const lands = line[at]!;
  const after = line[at + 1];
  const spots = line.slice(from, at).map((note) => note.spot);
  const { low, high } = slot;
  const inside = (pitch: number) => pitch >= low && pitch <= high;
  // A note before it that only leads was left for the note a half step on: the figure begins there.
  const led = leads(before.spot.pool, before.pitch);
  const starts = spots[0]!.pool.ladder
    .filter((pitch) => isChordTone(spots[0]!.pool, pitch) && allowed(spots[0]!, pitch))
    .filter((pitch) => pitch !== before.pitch && Math.abs(pitch - before.pitch) <= INTO)
    .filter((pitch) => !led || Math.abs(pitch - before.pitch) === 1)
    .filter(inside)
    .sort((a, b) => Math.abs(a - before.pitch) - Math.abs(b - before.pitch) || a - b);
  for (const start of starts) {
    const pitches: number[] = [];
    let opened = start;
    let ok = true;
    for (const [j, spot] of spots.entries()) {
      const next =
        j === 0
          ? start
          : j % group === 0
            ? opening(spot, opened, way)
            : onward(spot, pitches[j - 1]!, inner);
      if (next === undefined || !inside(next)) {
        ok = false;
        break;
      }
      if (j % group === 0) opened = next;
      pitches.push(next);
    }
    if (!ok) continue;
    // The line turns at every group's first note: that turn, with the accent, is the group.
    const turns = pitches.every(
      (pitch, j) => j === 0 || j % group !== 0 || Math.sign(pitch - pitches[j - 1]!) === -inner,
    );
    if (!turns) continue;
    // It lands further on than every note of it: on the chord tone after the furthest.
    const furthest = way > 0 ? Math.max(...pitches) : Math.min(...pitches);
    const landed = nextTone(lands.spot, furthest, way, after ? undefined : phrase.ending);
    if (landed === undefined || !inside(landed)) continue;
    // Nothing struck twice running, and no move wider than a fifth: into it, inside it, into
    // its landing, and on to the note after, where that follows without a breath.
    const pulse = pulseTicks(lands.spot.bar.meter)[0]!;
    const goesOn = after && after.spot.tick - (lands.spot.tick + lands.spot.hold) < pulse;
    const moves = [before.pitch, ...pitches, landed, ...(goesOn ? [after.pitch] : [])];
    const wide = (pitch: number, j: number) =>
      pitch === moves[j] || Math.abs(pitch - moves[j]!) > WIDEST;
    // A group is a run: no step inside it wider than a major third.
    const skips = pitches.some(
      (pitch, j) => j % group !== 0 && Math.abs(pitch - pitches[j - 1]!) > RUN_STEP,
    );
    if (skips || moves.slice(1).some(wide)) continue;
    const notes: Placed[] = spots.map((spot, j) => {
      const { bend: _, ...plain } = line[from + j]!;
      const stressed = j % group === 0 && accent > 0;
      return { ...plain, spot, pitch: pitches[j]!, ...(stressed ? { accent } : {}) };
    });
    const { bend: _, ...plainLanding } = lands;
    const landing: Placed = landed === lands.pitch ? lands : { ...plainLanding, pitch: landed };
    return {
      ...phrase,
      kind: `${phrase.kind}, in threes`,
      line: [...line.slice(0, from), ...notes, landing, ...line.slice(at + 1)],
      plain: phrase,
      threes: { from: spots[0]!.tick, lands: lands.spot.tick },
    };
  }
  return null;
}
