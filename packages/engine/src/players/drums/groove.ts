// The time: one bar of the style's groove at the bar's tier, with every held
// choice made (which kick, which cymbal), from the part for the bar's meter.

import type { Meter } from "../../chart/types.ts";
import { cells, LEVELS, STEP } from "../../perform/grid.ts";
import { arrivals } from "../../perform/harmony.ts";
import { barSteps, meterName, pulseTicks } from "../../perform/meter.ts";
import type { PlayerContext } from "../../perform/notes.ts";
import { heldRng } from "../../perform/notes.ts";
import type { Plan, PlanBar } from "../../plan/types.ts";
import { tierOf } from "../../style/types.ts";
import { drumTimeIn } from "./derive.ts";
import { type DrumVoice, voiceName } from "./kit.ts";
import type { DrumStyle, DrumTime, GrooveLayer, GrooveOption, Lines, When } from "./style.ts";

/** One bar of the kit: for each piece, its written level at every sixteenth (0 is a rest). */
export type BarPart = Partial<Record<DrumVoice, number[]>>;

/** In a groove line, the stick taken off: a stroke from the layers above is taken away. */
export const TAKEN = "-";

/** What the drummer reads of the chart in a bar, as the pianist would (DR-89). */
export interface BarHarmony {
  /** The harmony moves inside the bar: two chords or more. */
  readonly changeInBar: boolean;
  /** The next bar brings a new chord on its downbeat. */
  readonly changeAhead: boolean;
}

/** What a layer's conditions read besides the plan bar: its harmony, and whether a fill ends it. */
export interface BarReading extends BarHarmony {
  readonly filled: boolean;
}

/** Each bar's harmony, by plan bar index, read through the look-ahead so the last bar sees what comes. */
export function harmonyByBar(plan: Plan): Map<number, BarHarmony> {
  const inBar = new Set<number>();
  const ahead = new Set<number>();
  const starts = new Map([...plan.bars, ...plan.lookahead].map((bar) => [bar.index, bar.start]));
  for (const arrival of arrivals(plan)) {
    if (!arrival.changed) continue;
    // A new chord on a downbeat is a change at the barline for the bar before it.
    if (arrival.tick === starts.get(arrival.bar)) ahead.add(arrival.bar - 1);
    else inBar.add(arrival.bar);
  }
  return new Map(
    plan.bars.map((bar) => [
      bar.index,
      { changeInBar: inBar.has(bar.index), changeAhead: ahead.has(bar.index) },
    ]),
  );
}

/** A line's written level at each step: 0 where it rests. */
export function levels(line: string): number[] {
  return cells(line).map((symbol) =>
    symbol in LEVELS ? LEVELS[symbol as keyof typeof LEVELS] : 0,
  );
}

/** A piece's line in a bar, started empty if the piece has not played yet. */
export function lineOf(part: BarPart, voice: DrumVoice, steps: number): number[] {
  let line = part[voice];
  if (!line) {
    line = new Array<number>(steps).fill(0);
    part[voice] = line;
  }
  return line;
}

/**
 * Lay written lines over a bar from a step on. A stroke replaces what was
 * there, a rest leaves it, and "-" takes it away.
 */
export function overlay(part: BarPart, lines: Lines, from: number, steps: number): void {
  for (const [voice, text] of Object.entries(lines) as [DrumVoice, string][]) {
    const line = lineOf(part, voice, steps);
    const written = levels(text);
    cells(text).forEach((symbol, i) => {
      if (from + i >= steps) return;
      if (symbol === TAKEN) line[from + i] = 0;
      else if (written[i]! > 0) line[from + i] = written[i]!;
    });
  }
}

/**
 * What a bar strikes, as it is heard: each piece at each step it sounds, a snare under the
 * ghost line a different sound (DR-02). A stroke louder or softer is the same stroke.
 */
function struck(part: BarPart): string {
  const strokes: string[] = [];
  for (const [voice, line] of Object.entries(part) as [DrumVoice, number[]][]) {
    line.forEach((level, step) => {
      if (level > 0) strokes.push(`${voiceName(voice, level)}@${step}`);
    });
  }
  return strokes.sort().join(" ");
}

/**
 * Which of a turn's options would be heard over a bar laid this far: asked again in every
 * answer bar of a section, which lays the same bar, so answered once. The answer reads only
 * the part the layer is in (its touches), the bar's meter, and what has been laid, and those
 * are its key.
 */
const HEARD = new WeakMap<DrumTime, WeakMap<GrooveLayer, Map<string, readonly boolean[]>>>();

function heardIn(
  time: DrumTime,
  layer: GrooveLayer,
  meter: Meter,
  part: BarPart,
  answer: () => readonly boolean[],
): readonly boolean[] {
  let layers = HEARD.get(time);
  if (!layers) {
    layers = new WeakMap();
    HEARD.set(time, layers);
  }
  let known = layers.get(layer);
  if (!known) {
    known = new Map();
    layers.set(layer, known);
  }
  let key = meterName(meter);
  for (const [voice, line] of Object.entries(part)) key += `|${voice}:${line.join(",")}`;
  let heard = known.get(key);
  if (!heard) {
    heard = answer();
    known.set(key, heard);
  }
  return heard;
}

function copyOf(part: BarPart): BarPart {
  return Object.fromEntries(
    Object.entries(part).map(([voice, line]) => [voice, [...line]]),
  ) as BarPart;
}

/** A bar's pulses, each a length in sixteenths. */
export function pulses(meter: Meter): number[] {
  return pulseTicks(meter).map((ticks) => ticks / STEP);
}

/**
 * What the drummer has for a bar: the style itself in 4/4, and in any other meter the part
 * written for it or made for it. Every style has one made in every meter a chart can write
 * (#2343): a meter with none is a fault in the style's data, and is said so.
 */
export function timeOf(drums: DrumStyle, bar: PlanBar): DrumTime {
  const name = meterName(bar.meter);
  if (name === "4/4") return drums;
  const time = drumTimeIn(drums, bar.meter);
  if (!time) throw new Error(`The drums have no part for a bar of ${name}.`);
  return time;
}

/** The bar of time the drummer plays under this bar, before any fill or crash. */
export function grooveBar(
  drums: DrumStyle,
  bar: PlanBar,
  energy: number,
  reading: BarReading,
  rng: PlayerContext["rng"],
): BarPart {
  const part: BarPart = {};
  const time = timeOf(drums, bar);
  const steps = barSteps(bar.meter);
  /** The bar as it will be played: one hand to the hat, and the touches. */
  const played = (groove: BarPart) => finish(groove, time);
  for (const layer of time.grooves[tierOf(energy)]) {
    if (!applies(layer.when, bar, energy, reading, part)) continue;
    // One draw per decision per span: the section's kick is the same kick every bar (X-A-29).
    const options = layer.options.filter((option) => option.weight > 0);
    if (options.length === 0) continue;
    const held = heldRng(rng, `groove:${layer.id}`, layer.hold, bar);
    let choice: GrooveOption | undefined = held.weighted(options, (option) => option.weight);
    if (layer.audible) {
      // A turn is heard in the bar as played: a stroke where the piece is silent, one taken
      // away, a snare across the ghost line. A turn drawn can be one that changes nothing in
      // the bar, in 4/4 (a stroke where the piece already strikes) and in a part made for a
      // meter (a pulse takes only part of a written beat, #2308). The next one in the written
      // list that would be heard, from the one drawn, round to it; where none would, no turn.
      const heard = heardIn(time, layer, bar.meter, part, () => {
        const without = struck(played(copyOf(part)));
        return layer.options.map((option) => {
          if (option.weight <= 0) return false;
          const turned = copyOf(part);
          overlay(turned, option.lines, 0, steps);
          return struck(played(turned)) !== without;
        });
      });
      const list = layer.options;
      const at = list.indexOf(choice);
      choice = undefined;
      for (let i = 0; i < list.length; i++) {
        if (heard[(at + i) % list.length]) {
          choice = list[(at + i) % list.length]!;
          break;
        }
      }
      if (!choice) continue;
    }
    overlay(part, choice.lines, 0, steps);
  }
  return played(part);
}

/** The groove as laid, made the bar: one hand to the hat, and the touches. */
function finish(part: BarPart, time: DrumTime): BarPart {
  // One hand, one cymbal (DR-03): the stick that opens the hat is not also closing it.
  const open = part.openHat;
  const closed = part.closedHat;
  if (open && closed) {
    open.forEach((level, step) => {
      if (level > 0) closed[step] = 0;
    });
  }

  for (const touch of time.touches) {
    for (const voice of touch.voices) {
      const line = part[voice];
      if (!line) continue;
      for (const step of touch.steps ?? line.keys()) {
        if (line[step]) line[step] = Math.max(1, Math.round(line[step] * touch.scale));
      }
    }
  }
  return part;
}

function applies(
  when: When | undefined,
  bar: PlanBar,
  energy: number,
  reading: BarReading,
  part: BarPart,
): boolean {
  if (!when) return true;
  if (when.phraseBars && !when.phraseBars.includes(bar.phrase.bar + 1)) return false;
  if (when.energyFrom !== undefined && energy < when.energyFrom) return false;
  if (when.energyBelow !== undefined && energy >= when.energyBelow) return false;
  if (when.playing && !part[when.playing]?.some((level) => level > 0)) return false;
  const last = bar.phrase.bar === bar.phrase.length - 1;
  if (when.phraseEnd !== undefined && when.phraseEnd !== last) return false;
  if (when.fill !== undefined && when.fill !== reading.filled) return false;
  if (when.changeInBar !== undefined && when.changeInBar !== reading.changeInBar) return false;
  if (when.changeAhead !== undefined && when.changeAhead !== reading.changeAhead) return false;
  if (when.meters && !when.meters.includes(meterName(bar.meter))) return false;
  return true;
}
