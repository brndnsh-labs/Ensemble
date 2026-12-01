// The neck's vocabulary (#2377): the shapes a learner's hand takes on the top
// four strings, and the fingering each is taught with. All of it is data: a
// shape says which of a chord's tones each string holds, and the voicer
// (`grips.ts`) finds where on the neck that is for a chord.
//
// Nothing here goes on the 6th or 5th string: the low notes are the bass's.

/** Which of a chord's tones a string holds. A sus chord's 4th or 2nd sits in the third's seat, a 6th in the seventh's. */
export type Seat = "root" | "third" | "fifth" | "seventh";

/** A closed triad, a seventh chord's shell, or a power chord. */
export type GripKind = "triad" | "shell" | "power";

export interface NeckShape {
  /** The tones low to high, as a player says them: `R-3-7`. */
  readonly name: string;
  readonly kind: GripKind;
  /** The strings, low to high, as places in `OPEN_STRINGS`: 2 is the D string, 5 the high E. */
  readonly strings: readonly number[];
  /** The tone on each string, low to high: each is the nearest one above the string under it. */
  readonly seats: readonly Seat[];
}

/** The D, G and B strings; the G, B and E; the D, B and E with the G silent between; all four. */
const DGB = [2, 3, 4];
const GBE = [3, 4, 5];
const DBE = [2, 4, 5];
const DGBE = [2, 3, 4, 5];

/** A closed triad on three neighbouring strings, in its three inversions. */
const closed = (strings: readonly number[]): NeckShape[] => [
  { name: "R-3-5", kind: "triad", strings, seats: ["root", "third", "fifth"] },
  { name: "3-5-R", kind: "triad", strings, seats: ["third", "fifth", "root"] },
  { name: "5-R-3", kind: "triad", strings, seats: ["fifth", "root", "third"] },
];

/** What a triad plays: major, minor, diminished, augmented, and the two suspensions. */
export const TRIADS: readonly NeckShape[] = [...closed(DGB), ...closed(GBE)];

/**
 * What a seventh or sixth chord plays: its root, 3rd and 7th, the root on the
 * D or the G string. With the root on the D string the 3rd is either the next
 * string up or the top string, the G string silent under the first finger.
 */
export const SHELLS: readonly NeckShape[] = [
  { name: "R-3-7", kind: "shell", strings: DGB, seats: ["root", "third", "seventh"] },
  { name: "R-7-3", kind: "shell", strings: DBE, seats: ["root", "seventh", "third"] },
  { name: "R-3-7", kind: "shell", strings: GBE, seats: ["root", "third", "seventh"] },
];

/**
 * What a half-diminished or diminished seventh plays. Three notes cannot tell
 * a m7♭5 from a m7, so these hold the ♭5 on a fourth string: the root on the
 * D string under the rest, or on the G string with the ♭5 below it.
 */
export const FLAT_FIVES: readonly NeckShape[] = [
  { name: "R-5-7-3", kind: "shell", strings: DGBE, seats: ["root", "fifth", "seventh", "third"] },
  { name: "5-R-3-7", kind: "shell", strings: DGBE, seats: ["fifth", "root", "third", "seventh"] },
];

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
 * A shape not written here (a triad with an altered 5th) is fingered a finger
 * to a fret (`grips.ts`).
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
  // Shells, the root on the D string and the 3rd on the G: maj7, 7, m7 (6, m6 and 7sus4 are above).
  "1 0 3": [2, 1, 4],
  "1 0 2": [2, 1, 3],
  "2 0 3": [3, 1, 4],
  // The root on the G string: maj7, 7 (m7, mMaj7, 6, m6 and 7sus4 are above).
  "0 0 2": [1, 1, 3],
  // The root on the D string, the G string silent: maj7, 7, m7, mMaj7, 6, m6, 7sus4.
  "0 x 2 2": [1, 3, 4],
  "0 x 1 2": [1, 2, 3],
  "0 x 1 1": [1, 2, 3],
  "0 x 2 1": [1, 3, 2],
  "0 x 0 2": [1, 2, 4],
  "0 x 0 1": [1, 2, 3],
  "0 x 1 3": [1, 2, 4],
  // Half-diminished, the root on the D string and on the G; the diminished seventh.
  "0 1 1 1": [1, 3, 3, 3],
  "0 1 0 2": [1, 2, 1, 3],
  "0 1 0 1": [1, 3, 2, 4],
};
