// The neck's vocabulary (#2377): the shapes a learner's hand takes on the top
// four strings, and the fingering each is taught with. All of it is data: a
// shape says which of a chord's tones each string holds, and the voicer
// (`grips.ts`) finds where on the neck that is for a chord.
//
// Nothing here goes on the 6th or 5th string: the low notes are the bass's.

/** Which of a chord's tones a string holds. A sus chord's 4th or 2nd sits in the third's seat, a 6th in the seventh's. */
export type Seat = "root" | "third" | "fifth" | "seventh";

/** A closed triad, a seventh chord's shell (the triad on its 3rd), or a power chord. */
export type GripKind = "triad" | "shell" | "power";

export interface NeckShape {
  /** The tones low to high, as a player says them: `3-5-7`. */
  readonly name: string;
  readonly kind: GripKind;
  /** The strings, low to high, as places in `OPEN_STRINGS`: 2 is the D string, 5 the high E. */
  readonly strings: readonly number[];
  /** The tone on each string, low to high: each is the nearest one above the string under it. */
  readonly seats: readonly Seat[];
}

/** The D, G and B strings; the G, B and E. */
const DGB = [2, 3, 4];
const GBE = [3, 4, 5];

/** A closed triad on three neighbouring strings, in its three inversions. */
const closed = (strings: readonly number[]): NeckShape[] => [
  { name: "R-3-5", kind: "triad", strings, seats: ["root", "third", "fifth"] },
  { name: "3-5-R", kind: "triad", strings, seats: ["third", "fifth", "root"] },
  { name: "5-R-3", kind: "triad", strings, seats: ["fifth", "root", "third"] },
];

/** What a triad plays: major, minor, diminished, augmented, and the two suspensions. */
export const TRIADS: readonly NeckShape[] = [...closed(DGB), ...closed(GBE)];

/**
 * What a seventh or sixth chord plays: the triad that sits on its 3rd, its 3rd, 5th and 7th
 * closed, in their three inversions, and no root: the root is the bass's (#2381). C△7 is an E
 * minor triad, C7 an E diminished, Cm7 an E♭ major, Cm7♭5 an E♭ minor.
 */
const rootless = (strings: readonly number[]): NeckShape[] => [
  { name: "3-5-7", kind: "shell", strings, seats: ["third", "fifth", "seventh"] },
  { name: "5-7-3", kind: "shell", strings, seats: ["fifth", "seventh", "third"] },
  { name: "7-3-5", kind: "shell", strings, seats: ["seventh", "third", "fifth"] },
];

export const SHELLS: readonly NeckShape[] = [...rootless(DGB), ...rootless(GBE)];

/** What a power chord plays: root, 5th and the root again. */
export const POWERS: readonly NeckShape[] = [
  { name: "R-5-R", kind: "power", strings: DGB, seats: ["root", "fifth", "root"] },
  { name: "R-5-R", kind: "power", strings: GBE, seats: ["root", "fifth", "root"] },
];

/**
 * The fingering each shape is taught with, wherever on the neck it is. A
 * shape is known here by its frets above its lowest, low string first, `x` a
 * silent string inside it; the fingers are 1 (the first) to 4, one to a
 * sounding string. A finger written twice lies across those strings.
 *
 * A shape not written here is fingered a finger to a fret (`grips.ts`): a
 * triad with an altered 5th, and the shells it gives as a row would (`0 2 1`
 * as 1 3 2, `0 3 0` as 1 4 1, `0 3 1` as 1 4 2, `3 0 2` as 4 1 3).
 */
export const FINGERINGS: Readonly<Record<string, readonly number[]>> = {
  // Triads. Major: root position, first inversion, second, on each set of strings.
  "2 1 0": [3, 2, 1],
  "2 2 0": [2, 3, 1],
  "2 0 1": [3, 1, 2],
  "1 0 0": [2, 1, 1],
  "0 0 0": [1, 1, 1],
  "0 1 0": [1, 3, 2],
  // Minor, where it is not one of the major's.
  "2 0 0": [3, 1, 1],
  "1 0 1": [2, 1, 3],
  "1 1 0": [2, 3, 1],
  "1 2 0": [2, 3, 1],
  // Diminished.
  "3 1 0": [4, 2, 1],
  "3 2 0": [4, 3, 1],
  "2 0 2": [2, 1, 3],
  "0 2 0": [1, 3, 1],
  // Suspended.
  "2 3 0": [3, 4, 1],
  "3 0 1": [4, 1, 2],
  "0 0 1": [1, 1, 2],
  "0 1 1": [1, 2, 3],
  // Power chords.
  "0 2 3": [1, 3, 4],
  "0 3 3": [1, 3, 4],
  // Shapes no triad makes, made by the shells (the triad on a seventh chord's 3rd, #2381).
  // 5-7-3: a 7sus4 (and 11, 9sus4, 13sus4) on G-B-E, and a 7♭5 or 7alt on D-G-B.
  "1 0 2": [2, 1, 3],
  // 5-7-3: a 7sus4 on D-G-B.
  "2 0 3": [3, 1, 4],
  // 5-7-3: a 7sus4 with a ♭5 on D-G-B (and an 11♯11 on G-B-E); a 7sus4 with a ♭5 on G-B-E.
  "1 0 3": [2, 1, 4],
  "0 0 2": [1, 1, 3],
  // 5-7-3: a 6 on D-G-B.
  "3 0 3": [3, 1, 4],
  // 3-5-7: a m6 or a 7♯5 on G-B-E.
  "3 3 0": [3, 4, 1],
};
