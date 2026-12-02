// The neck on the play screen (#2378): the engine's grips (`neckGrips`, #2377) for the chart
// as it is played, which grip is sounding while the band plays, and when the next is near.
// The engine voices; this file only looks grips up and reads the band's place.

import type {
  Chart,
  ChartChord,
  Chord,
  FretWindow,
  Grip,
  NeckNote,
  NoteName,
  Plan,
} from "@ensemble/engine";
import {
  chordToString,
  expand,
  neckGrips,
  noteAtDegree,
  noteNameToString,
  pitchClass,
  planBar,
  pulseStarts,
  qualityToString,
  sameChord,
} from "@ensemble/engine";
import type { Place } from "./jam.ts";
import { barId } from "./page.ts";

/** A change of chord in the song as written: the chord, and where it is on the page. */
export interface Change {
  readonly chord: ChartChord;
  /** Its bar on the page (`page.ts`), and where in the bar it falls, 0 to 1. */
  readonly bar: string;
  readonly at: number;
  /** Its bar's place in `Song.bars`. */
  readonly index: number;
}

export interface Song {
  /** The chords in the order they come, each change once: what the grips are voiced for. */
  readonly changes: readonly Change[];
  /** Every bar on the page in the order it is played. */
  readonly bars: readonly string[];
}

/**
 * The song's changes as `scripts/neck-page.ts` takes them for the grips he passed: over
 * `expand(chart).song`, a chord tied over, repeated, or "no chord" is no change.
 */
export function songOf(chart: Chart): Song {
  const changes: Change[] = [];
  const bars: string[] = [];
  let sounding: ChartChord | null = null;
  for (const bar of expand(chart).song) {
    const id = barId(bar.sectionIndex, bar.source.start);
    bars.push(id);
    for (const { chord, tied, start } of bar.spans) {
      if (!chord || tied || sameChord(sounding, chord)) continue;
      changes.push({ chord, bar: id, at: start / bar.ticks, index: bars.length - 1 });
      sounding = chord;
    }
  }
  return { changes, bars };
}

/** One sound, one grip, as the engine has it: the root as a pitch class and the quality. */
export const soundOf = (chord: Chord): string =>
  `${pitchClass(chord.root)} ${qualityToString(chord.quality)}`;

export interface GripBook {
  /** A grip for each change, in order: its rings are against the change before. */
  readonly steps: readonly Grip[];
  /** The grip a chord is played with in this song. */
  gripFor(chord: Chord): Grip;
}

/**
 * The song's grips with the hand in a window. A chord the song does not write (the band's
 * final chord where it resolves a turnaround) is voiced as if it came after the song's last.
 */
export function gripBook(changes: readonly Chord[], window: FretWindow): GripBook {
  const steps = neckGrips(changes, window);
  const known = new Map<string, Grip>();
  for (const grip of steps) {
    const sound = soundOf(grip.chord);
    if (!known.has(sound)) known.set(sound, grip);
  }
  return {
    steps,
    gripFor(chord) {
      const sound = soundOf(chord);
      let grip = known.get(sound);
      if (!grip) {
        grip = neckGrips([...changes, chord], window).at(-1)!;
        known.set(sound, grip);
      }
      return grip;
    },
  };
}

/** Where the band is, for the neck: the chord sounding, the next one, and whether it is near. */
export interface NeckMoment {
  /** Null in the count-in and under "no chord". */
  readonly now: ChartChord | null;
  readonly next: ChartChord | null;
  /**
   * The next grip is shown as a preview: on the last pulse before it (the felt beat, `pulseStarts`:
   * four to a bar of 12/8, two to 6/8), or all the while nothing sounds.
   */
  readonly soon: boolean;
}

/** How far ahead the next chord is looked for: a vamp on one chord has none. */
const AHEAD = 16;

/**
 * The neck at a place in a plan. A chord is the bar's span as the band plays it (on the way
 * home, the ending it lands on). The next is the first chord after it with another grip: a
 * chord repeated or tied over, a slash under the same chord, or "no chord" is not one.
 */
export function neckAt(plan: Plan, place: Place): NeckMoment {
  const { bar } = place;
  const span = bar.kind === "count-in" ? undefined : bar.spans[place.span];
  const now = span?.chord ?? null;
  const sound = now && soundOf(now);
  let next: { readonly chord: ChartChord; readonly tick: number } | undefined;
  search: for (let index = bar.index; index < bar.index + AHEAD; index++) {
    const ahead = index === bar.index ? bar : planBar(plan, index);
    if (!ahead || (ahead.kind === "tail" && ahead !== bar)) break;
    if (ahead.kind === "count-in") continue;
    for (let s = ahead === bar ? place.span + 1 : 0; s < ahead.spans.length; s++) {
      const { chord, tied, start } = ahead.spans[s]!;
      if (!chord || tied || soundOf(chord) === sound) continue;
      next = { chord, tick: ahead.start + start };
      break search;
    }
  }
  if (!next) return { now, next: null, soon: false };
  if (now === null) return { now, next: next.chord, soon: true };
  const starts = pulseStarts(bar.meter);
  const pulseEnds = bar.start + (starts[place.beat + 1] ?? bar.ticks);
  return { now, next: next.chord, soon: next.tick <= pulseEnds };
}

/** A note's colour is its job: root, 3rd (or the 4th or 2nd in its place), 5th, 7th (or 6th). */
export function job(note: NeckNote): "root" | "third" | "fifth" | "seventh" {
  if (note.role === "root") return "root";
  if (note.role === "fifth") return "fifth";
  return note.role === "seventh" || note.role === "sixth" ? "seventh" : "third";
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11] as const;

/** A grip's note by name, spelled from the chord's root: the ♭7 of C7 is B♭, not A♯. */
export function noteName(note: NeckNote, root: NoteName): string {
  const step =
    note.role === "root"
      ? 1
      : note.role === "fifth"
        ? 5
        : note.role === "seventh"
          ? 7
          : note.role === "sixth"
            ? 6
            : note.role === "third"
              ? 3
              : note.interval <= 3
                ? 2
                : 4;
  let accidental = note.interval - MAJOR[step - 1]!;
  if (accidental > 6) accidental -= 12;
  if (accidental < -6) accidental += 12;
  const name = noteAtDegree(
    { step: step as 1 | 2 | 3 | 4 | 5 | 6 | 7, accidental },
    { tonic: root, mode: "major" },
  );
  return noteNameToString(name).replace("b", "♭").replace("#", "♯");
}

/** A chord's root by name, as the dots say a note's: `B♭`. */
export const rootName = (root: NoteName): string =>
  noteNameToString(root).replace("b", "♭").replace("#", "♯");

/** The notes of a grip that the other has on the same string at the same fret: the fingers that stay. */
export const kept = (grip: Grip, other: Grip): NeckNote[] =>
  grip.notes.filter((note) =>
    other.notes.some((o) => o.string === note.string && o.fret === note.fret),
  );

/**
 * A grip as a guitarist says it: the chord (its own name, where the grip is shared), the tab low
 * string first, the fingers, and where the root is on the low strings.
 */
export const gripWords = (grip: Grip, chord: Chord = grip.chord): string =>
  `${chordToString(chord)}: ${grip.tab}, fingers ${grip.notes.map((n) => n.finger).join(" ")}, root on the ${grip.root.string === 0 ? "6th" : "5th"} string, fret ${grip.root.fret}`;
