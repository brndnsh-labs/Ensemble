// The neck (#2377): a chart's chords as grips on the top four strings of a
// guitar, for a player learning the song. Triads play closed triads, seventh
// chords the triad on their 3rd (their 3rd, 5th and 7th, #2381), and the low
// strings are left to the bass: a grip marks where its root is on them, and
// does not play it. Chords and a window of frets go in, a grip for each
// chord comes out: the same chords and window always give the same grips.
//
// This is not the band's guitar (`players/chords/guitar.ts`), which looks for
// what a style's player would strum. It shares that guitar's strings and hand.

import { HAND_SPAN, OPEN_STRINGS, TOP_FRET, tab } from "../players/chords/guitar.ts";
import type { Chord, ChordTone, Quality, ToneRole } from "../theory/chord.ts";
import { chordFamily, chordTones, qualityToString } from "../theory/chord.ts";
import { mod12, pitchClass } from "../theory/pitch.ts";
import type { GripKind, NeckShape, Seat } from "./shapes.ts";
import { FINGERINGS, POWERS, SHELLS, TRIADS } from "./shapes.ts";

/** The frets the hand stays in, both counted: `[2, 7]`. */
export type FretWindow = readonly [low: number, high: number];

/** Where the hand is until the player moves it. */
export const NECK_WINDOW: FretWindow = [2, 7];

/** The strings a grip may use, as places in `OPEN_STRINGS`: the D, G, B and high E. */
export const NECK_STRINGS: readonly number[] = [2, 3, 4, 5];

export interface NeckNote {
  /** The string, as a place in `OPEN_STRINGS`: 2 is the D string, 5 the high E. */
  readonly string: number;
  readonly fret: number;
  readonly pitch: number;
  /** The note's job in the chord, and its distance above the root (0 to 11). */
  readonly role: ToneRole;
  readonly interval: number;
  /** The finger that frets it: 1 (the first) to 4. */
  readonly finger: number;
  /** The grip before this one has the same string at the same fret: the finger stays down. */
  readonly held: boolean;
}

/**
 * Where a chord's root is on the 6th or 5th string near the hand: the bass's note, shown
 * beside the grip. It is not played, fingered or strummed, and no part of the grip's frets.
 */
export interface RootMark {
  /** The low E or the A string, as a place in `OPEN_STRINGS`: 0 or 1. */
  readonly string: number;
  readonly fret: number;
  readonly pitch: number;
}

export interface Grip {
  readonly chord: Chord;
  readonly kind: GripKind;
  /** Low string first. */
  readonly notes: readonly NeckNote[];
  /** The fret under the first finger. */
  readonly position: number;
  /** As a guitarist writes it, low E string first: `x x 5 5 5 x`. */
  readonly tab: string;
  /** The chord's root (never a slash bass) on the 6th or 5th string, nearest the hand. */
  readonly root: RootMark;
}

/** A place on the neck a chord could be played. */
interface Place {
  readonly shape: NeckShape;
  readonly tones: readonly ChordTone[];
  readonly pitches: readonly number[];
  readonly frets: readonly number[];
  /** The lowest fret and the highest. */
  readonly low: number;
  readonly high: number;
}

/** The tone of a chord that sits in a seat, its interval inside the octave; null when the chord has none. */
function toneIn(quality: Quality, seat: Seat): ChordTone | null {
  const tones = chordTones(quality);
  const find = (...roles: ToneRole[]): ChordTone | null => {
    for (const role of roles) {
      const tone = tones.find((t) => t.role === role);
      if (tone) return { role, interval: mod12(tone.interval) };
    }
    return null;
  };
  if (seat === "root") return find("root");
  // A dominant 11th is written without its 3rd: its 11th is the 4th of a 7sus4.
  if (seat === "third") return find("third", "sus", "eleventh");
  if (seat === "fifth") return find("fifth");
  return find("seventh", "sixth");
}

/** The shapes a chord is played with. A 9th, 11th or 13th chord plays its shell; an add9 its triad. */
function shapesFor(quality: Quality): readonly NeckShape[] {
  if (chordFamily(quality) === "power") return POWERS;
  return toneIn(quality, "seventh") === null ? TRIADS : SHELLS;
}

/** Every place on the neck a chord's shapes fall: fretted notes only, inside a four-fret hand. */
function places(chord: Chord): Place[] {
  const root = pitchClass(chord.root);
  const found: Place[] = [];
  for (const shape of shapesFor(chord.quality)) {
    const tones = shape.seats.map((seat) => toneIn(chord.quality, seat));
    // No quality the format has trips this: each has a tone for every seat of its shapes. One
    // added without would have no place here, and so no grip, which the properties would say.
    if (!tones.every((tone) => tone !== null)) continue;
    // Each string's note above the lowest: the nearest of its tone over the string under it.
    const above = [0];
    for (let i = 1; i < tones.length; i++) {
      above.push(above[i - 1]! + (mod12(tones[i]!.interval - tones[i - 1]!.interval) || 12));
    }
    for (let fret = 1; fret <= TOP_FRET; fret++) {
      const lowest = OPEN_STRINGS[shape.strings[0]!]! + fret;
      if (mod12(lowest - root - tones[0]!.interval) !== 0) continue;
      const pitches = above.map((up) => lowest + up);
      const frets = pitches.map((pitch, i) => pitch - OPEN_STRINGS[shape.strings[i]!]!);
      const low = Math.min(...frets);
      const high = Math.max(...frets);
      if (low < 1 || high > TOP_FRET || high - low > HAND_SPAN) continue;
      found.push({ shape, tones: tones as ChordTone[], pitches, frets, low, high });
    }
  }
  return found;
}

/** How many frets of a place lie outside the window, on the side it leaves by most. */
const outside = (place: Place, [low, high]: FretWindow): number =>
  Math.max(0, low - place.low, place.high - high);

/**
 * The places a chord may take with the hand in this window: those inside it;
 * where it holds none, those a fret past it; where there is still none, every
 * place the chord has, so no chord goes without a grip.
 */
function offered(chord: Chord, window: FretWindow): Place[] {
  const all = places(chord);
  const inside = all.filter((place) => outside(place, window) === 0);
  if (inside.length > 0) return inside;
  const near = all.filter((place) => outside(place, window) === 1);
  return near.length > 0 ? near : all;
}

/** How hard the window's middle pulls on a place, a fret; and how hard the window pulls back one that left it. */
const PULL = 0.1;
const LEFT = 2;

const fretOn = (place: Place, string: number): number | undefined =>
  place.frets[place.shape.strings.indexOf(string)];

/** What a place costs where it is: its distance from the window's middle, and from the window. */
function standing(place: Place, window: FretWindow): number {
  const middle = (window[0] + window[1]) / 2;
  return PULL * Math.abs((place.low + place.high) / 2 - middle) + LEFT * outside(place, window);
}

/**
 * What a change of grip costs: the frets the hand moves, and on each string
 * the frets its finger moves, a finger lifted or laid down counting as one.
 * A note both grips hold on one string at one fret costs nothing.
 */
function change(a: Place, b: Place): number {
  let cost = Math.abs(a.low - b.low);
  for (const string of NECK_STRINGS) {
    const from = fretOn(a, string);
    const to = fretOn(b, string);
    if (from === undefined || to === undefined) cost += from === to ? 0 : 1;
    else cost += Math.abs(from - to);
  }
  return cost;
}

/** The low E and A strings, where the root is marked. */
const LOW_STRINGS: readonly number[] = [0, 1];

/**
 * The chord's root on the 6th or 5th string nearest the frets a grip holds: the fewest frets
 * outside them, inside frets 1 to 15, no open string. Where two are as near, the 6th string's.
 * The 6th string has the root at some fret r and the 5th at r+7 or r−5, so the nearest is never
 * more than three frets from the hand, but at either end of the neck, where it can be four or five.
 */
function rootMark(chord: Chord, low: number, high: number): RootMark {
  const root = pitchClass(chord.root);
  let mark: RootMark | undefined;
  let least = Infinity;
  for (const string of LOW_STRINGS) {
    for (let fret = 1; fret <= TOP_FRET; fret++) {
      const pitch = OPEN_STRINGS[string]! + fret;
      if (mod12(pitch - root) !== 0) continue;
      const away = Math.max(0, low - fret, fret - high);
      if (away < least) {
        least = away;
        mark = { string, fret, pitch };
      }
    }
  }
  return mark!;
}

/**
 * One finger to a fret from the lowest, the first lying across the lowest fret: for a shape of
 * three notes with no taught fingering.
 */
function fingerToAFret(frets: readonly number[]): number[] {
  const low = Math.min(...frets);
  const fingers = frets.map(() => 1);
  let next = 2;
  for (const fret of [...new Set(frets)].sort((a, b) => a - b)) {
    if (fret === low) continue;
    next = Math.max(next, 1 + fret - low);
    frets.forEach((at, i) => {
      if (at === fret) fingers[i] = Math.min(4, next++);
    });
  }
  return fingers;
}

/** The fingers a place is played with: the fingering its shape is taught with, low string first. */
function fingersOf(place: Place): readonly number[] {
  const { strings } = place.shape;
  const marks: string[] = [];
  for (let string = strings[0]!; string <= strings.at(-1)!; string++) {
    const fret = fretOn(place, string);
    marks.push(fret === undefined ? "x" : String(fret - place.low));
  }
  return FINGERINGS[marks.join(" ")] ?? fingerToAFret(place.frets);
}

/** One sound, one grip: the chord's root as a pitch class and its quality. A slash bass is the bass's. */
const soundOf = (chord: Chord): string =>
  `${pitchClass(chord.root)} ${qualityToString(chord.quality)}`;

/**
 * A grip for each chord, in order, with the hand in a window of frets.
 *
 * A chord has one grip through the song, however often it comes. Between
 * neighbours the grips are the ones nearest each other (`change`), the song's
 * last chord counted as coming before its first, since a form comes round.
 * Every grip is inside the window where the chord has one there (`offered`).
 */
export function neckGrips(chords: readonly Chord[], window: FretWindow = NECK_WINDOW): Grip[] {
  // The different chords in the order they first come, and what each may play.
  const sounds = new Map<string, number>();
  const offers: Place[][] = [];
  const order = chords.map((chord) => {
    const sound = soundOf(chord);
    let at = sounds.get(sound);
    if (at === undefined) {
      at = offers.length;
      sounds.set(sound, at);
      offers.push(offered(chord, window));
    }
    return at;
  });

  // How often each pair of chords stands side by side.
  const beside: number[][] = offers.map(() => offers.map(() => 0));
  order.forEach((at, i) => {
    const next = order[(i + 1) % order.length]!;
    if (next === at) return;
    beside[at]![next]! += 1;
    beside[next]![at]! += 1;
  });

  /** What a set of places costs: each where it stands, and every change between neighbours. */
  const costOf = (taken: readonly Place[]): number => {
    let cost = 0;
    taken.forEach((place, at) => {
      cost += standing(place, window);
      for (let other = at + 1; other < taken.length; other++) {
        const times = beside[at]![other]!;
        if (times > 0) cost += times * change(place, taken[other]!);
      }
    });
    return cost;
  };

  /**
   * Each chord takes the place that costs least beside the places its neighbours have, first
   * in the order the chords come and then again, until a pass through them moves none. `first`
   * is one chord given a place before the others have any.
   */
  const settle = (first?: readonly [at: number, place: Place]): Place[] => {
    const taken: (Place | undefined)[] = offers.map(() => undefined);
    if (first) taken[first[0]] = first[1];
    const best = (at: number): Place => {
      let least = Infinity;
      let place = offers[at]![0]!;
      for (const offer of offers[at]!) {
        let cost = standing(offer, window);
        beside[at]!.forEach((times, other) => {
          const neighbour = taken[other];
          if (times > 0 && neighbour) cost += times * change(offer, neighbour);
        });
        // The place a chord already has stays unless another is cheaper.
        if (cost < least - 1e-9 || (cost < least + 1e-9 && offer === taken[at])) {
          least = cost;
          place = offer;
        }
      }
      return place;
    };
    for (let pass = 0; pass < 12; pass++) {
      let moved = false;
      for (let at = 0; at < offers.length; at++) {
        const place = best(at);
        if (place !== taken[at]) moved = true;
        taken[at] = place;
      }
      if (!moved) break;
    }
    return taken as Place[];
  };

  // One chord moved alone to another set of strings costs more, where two moved together would
  // cost less: so the chords settle once from every place of every chord, and the cheapest
  // settling is the one played (the first found, where two cost the same).
  let chosen = settle();
  let least = costOf(chosen);
  offers.forEach((places, at) => {
    for (const place of places) {
      const taken = settle([at, place]);
      const cost = costOf(taken);
      if (cost < least - 1e-9) {
        least = cost;
        chosen = taken;
      }
    }
  });

  let before: Place | undefined;
  return chords.map((chord, i) => {
    const place = chosen[order[i]!]!;
    const fingers = fingersOf(place);
    const { strings } = place.shape;
    const grip: Grip = {
      chord,
      kind: place.shape.kind,
      notes: strings.map((string, n) => ({
        string,
        fret: place.frets[n]!,
        pitch: place.pitches[n]!,
        role: place.tones[n]!.role,
        interval: place.tones[n]!.interval,
        finger: fingers[n]!,
        held: before !== undefined && fretOn(before, string) === place.frets[n],
      })),
      position: place.low,
      tab: tab(strings, place.pitches),
      root: rootMark(chord, place.low, place.high),
    };
    before = place;
    return grip;
  });
}

/** A grip's note as a player names it against the root: `R`, `♭3`, `5`, `♭7`. */
export function degreeName(note: Pick<NeckNote, "role" | "interval">): string {
  if (note.role === "root") return "R";
  if (note.role === "seventh" && note.interval === 9) return "°7";
  // An 11th chord's ♯11 is its 4th raised: the chord has its 5th as well.
  if (note.role === "eleventh" && note.interval === 6) return "♯4";
  return NAMES[note.interval] ?? String(note.interval);
}

const NAMES: readonly string[] = ["R", "♭2", "2", "♭3", "3", "4", "♭5", "5", "♯5", "6", "♭7", "7"];
