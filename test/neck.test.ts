// Musical properties of the neck (#2377): a chart's chords as grips on the top four strings of
// a guitar, for a player learning the song. See docs/TESTING.md, kind 2. Each test names its
// rule; none of them knows how the grips are found. No take is rendered here.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Chord, FretWindow, Grip, NeckNote, ToneRole } from "@ensemble/engine";
import {
  BASE_QUALITIES,
  chordFamily,
  chordTones,
  chordToString,
  degreeName,
  expand,
  fretsOf,
  makeQuality,
  mod12,
  neckGrips,
  parse,
  pitchClass,
  qualityToString,
  sameChord,
  spellPitchClass,
} from "@ensemble/engine";
import { LIBRARY } from "./takes.ts";

/**
 * The hand at the first fret, low on the neck, in the middle and high: six frets, as the play
 * screen's windows are. And the neck's last four frets alone, which only the engine can be asked
 * for: there a chord held inside the window is often held on the last fret.
 */
const WINDOWS: readonly FretWindow[] = [
  [1, 6],
  [2, 7],
  [5, 10],
  [9, 14],
  [12, 15],
];

/** The low E and A strings, and the top four, as the engine counts strings (0 is the low E). */
const LOW_E = 0;
const A_STRING = 1;
const TOP_FOUR = [2, 3, 4, 5];

/** A song's chords in the order they come, each change once. */
function changes(text: string): Chord[] {
  const chords: Chord[] = [];
  let sounding: Parameters<typeof sameChord>[0] = null;
  for (const bar of expand(parse(text).chart).song) {
    for (const { chord, tied } of bar.spans) {
      if (!chord || tied || sameChord(sounding, chord)) continue;
      chords.push(chord);
      sounding = chord;
    }
  }
  return chords;
}

interface Voiced {
  readonly file: string;
  readonly window: FretWindow;
  readonly chords: readonly Chord[];
  readonly grips: readonly Grip[];
}

/**
 * Every quality the format has, unaltered, on each of the twelve roots in turn; and the 11th
 * chord with a ♯11, the one chord whose grip holds an altered tone that is not its 5th.
 */
const EVERY_CHORD: readonly { file: string; chords: Chord[] }[] = [
  ...BASE_QUALITIES.map((base) => makeQuality(base)),
  makeQuality("11", ["#11"]),
].map((quality) => ({
  file: `every "${qualityToString(quality)}" chord`,
  chords: Array.from({ length: 12 }, (_, pc) => ({
    root: spellPitchClass(pc, "flat"),
    quality,
    bass: null,
  })),
}));

/** Every library chart, and every quality on every root, with the hand in each window. */
const VOICED: readonly Voiced[] = [
  ...LIBRARY.map(({ file, text }) => ({ file, chords: changes(text) })),
  ...EVERY_CHORD,
].flatMap(({ file, chords }) =>
  WINDOWS.map((window) => ({ file, window, chords, grips: neckGrips(chords, window) })),
);

const where = (voiced: Voiced, grip: Grip): string =>
  `${voiced.file}, frets ${voiced.window.join(" to ")}: ${chordToString(grip.chord)} as ${grip.tab}`;

/** A chord's tone in a job, as a pitch class; null when the chord has none. */
function toneOf(chord: Chord, ...roles: ToneRole[]): number | null {
  for (const role of roles) {
    const tone = chordTones(chord.quality).find((t) => t.role === role);
    if (tone) return mod12(pitchClass(chord.root) + tone.interval);
  }
  return null;
}

/** A degree's distance above the root in the major scale: what its plain name means. */
const MAJOR: Readonly<Record<number, number>> = { 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11 };

/** How a degree is marked when it is not the major scale's: twice lowered, lowered, as it is, raised. */
const MARKS: Readonly<Record<number, string>> = { [-2]: "°", [-1]: "♭", 0: "", 1: "♯" };

/**
 * A note as a player names it against the root: `R`, or the degree its job counts with how far
 * it is from the major scale's. A suspension is the 2nd or the 4th it is; an 11th is a 4th.
 */
function named({ role, interval }: Pick<NeckNote, "role" | "interval">): string {
  if (role === "root") return "R";
  const degrees: Partial<Record<ToneRole, number>> = {
    sus: interval < 4 ? 2 : 4,
    third: 3,
    eleventh: 4,
    fifth: 5,
    sixth: 6,
    seventh: 7,
  };
  const degree = degrees[role]!;
  return `${MARKS[interval - MAJOR[degree]!]}${degree}`;
}

test("the neck: a grip is on the top four strings, and a hand can hold it", () => {
  let seen = 0;
  for (const voiced of VOICED) {
    for (const grip of voiced.grips) {
      const at = where(voiced, grip);
      const strings = grip.notes.map((note) => note.string);
      const frets = grip.notes.map((note) => note.fret);
      const pitches = grip.notes.map((note) => note.pitch);
      assert.ok(
        strings.every((string) => TOP_FOUR.includes(string)),
        `a low string: ${at}`,
      );
      assert.ok(
        strings.every((string, i) => i === 0 || string > strings[i - 1]!),
        `two notes on a string: ${at}`,
      );
      assert.deepEqual(fretsOf(strings, pitches), frets, `the frets are not the pitches: ${at}`);
      assert.ok(
        frets.every((fret) => fret >= 1 && fret <= 15),
        `a fret off the neck: ${at}`,
      );
      assert.ok(Math.max(...frets) - Math.min(...frets) <= 3, `wider than four frets: ${at}`);
      // The fingers lie in the order of the frets, and one finger on two strings is on one fret.
      for (const a of grip.notes) {
        assert.ok(a.finger >= 1 && a.finger <= 4, `no such finger: ${at}`);
        for (const b of grip.notes) {
          if (a.fret < b.fret) assert.ok(a.finger < b.finger, `the fingers cross: ${at}`);
          if (a.finger === b.finger) assert.equal(a.fret, b.fret, `one finger, two frets: ${at}`);
        }
      }
      seen++;
    }
  }
  assert.ok(seen > 3000, `only ${seen} grips were read`);
});

test("the neck: a triad plays its three tones, a seventh chord its 3rd, 5th and 7th and leaves the root to the bass, and every grip marks its root on the 6th or 5th string by the hand", () => {
  let triads = 0;
  let shells = 0;
  let powers = 0;
  const names = new Set<string>();
  for (const voiced of VOICED) {
    for (const grip of voiced.grips) {
      const at = where(voiced, grip);
      const { chord } = grip;
      const sounded = new Set(grip.notes.map((note) => mod12(note.pitch)));
      const root = pitchClass(chord.root);
      // The root's mark: the chord's own root (not a slash bass), on a low string, on the neck,
      // the nearest there is to the frets the hand holds, and so no more than three frets from
      // them, but where the neck ends within three frets of the hand and leaves none that near.
      const mark = grip.root;
      assert.equal(mod12(mark.pitch), root, `the mark is not the root: ${at}`);
      assert.ok(
        mark.string === LOW_E || mark.string === A_STRING,
        `the mark is not on the 6th or 5th string: ${at}`,
      );
      assert.deepEqual(
        fretsOf([mark.string], [mark.pitch]),
        [mark.fret],
        `the mark's fret is not its pitch: ${at}`,
      );
      assert.ok(mark.fret >= 1 && mark.fret <= 15, `the mark is off the neck: ${at}`);
      const low = Math.min(...grip.notes.map((note) => note.fret));
      const high = Math.max(...grip.notes.map((note) => note.fret));
      const away = (fret: number) => Math.max(0, low - fret, fret - high);
      // Every fret 1 to 15 on the low E (MIDI 40) and the A (45) that sounds the root.
      const rootsOn = (open: number) =>
        Array.from({ length: 15 }, (_, i) => i + 1).filter((fret) => mod12(open + fret) === root);
      const onLowE = rootsOn(40);
      const roots = [...onLowE, ...rootsOn(45)];
      assert.equal(
        away(mark.fret),
        Math.min(...roots.map(away)),
        `a root on the low strings is nearer the hand: ${at}`,
      );
      // Where the 6th string's is as near, the mark is the 6th string's.
      assert.ok(
        mark.string === LOW_E || !onLowE.some((fret) => away(fret) === away(mark.fret)),
        `a root as near on the 6th string is passed over: ${at}`,
      );
      assert.ok(
        away(mark.fret) <= 3 || low <= 3 || high >= 13,
        `the mark is ${away(mark.fret)} frets from the hand: ${at}`,
      );
      // A note is named for what it is: its distance above the root, and a job the chord has there.
      for (const note of grip.notes) {
        assert.equal(note.interval, mod12(note.pitch - root), `a note misnamed: ${at}`);
        assert.ok(
          chordTones(chord.quality).some(
            (tone) => tone.role === note.role && mod12(tone.interval) === note.interval,
          ),
          `a note given a job the chord has not: ${at}`,
        );
        assert.equal(degreeName(note), named(note), `a degree misnamed: ${at}`);
        names.add(degreeName(note));
      }
      const third = toneOf(chord, "third", "sus", "eleventh");
      const fifth = toneOf(chord, "fifth");
      const seventh = toneOf(chord, "seventh", "sixth");
      if (chordFamily(chord.quality) === "power") {
        assert.deepEqual([...sounded].sort(), [root, fifth].sort(), `not root and 5th: ${at}`);
        assert.equal(grip.kind, "power", `a power chord not marked one: ${at}`);
        powers++;
      } else if (seventh === null) {
        assert.equal(grip.notes.length, 3, `not three notes: ${at}`);
        assert.deepEqual(
          [...sounded].sort(),
          [root, third, fifth].sort(),
          `not the triad's tones: ${at}`,
        );
        assert.equal(grip.kind, "triad", `a triad not marked one: ${at}`);
        triads++;
      } else {
        // Three notes, one each: the 3rd (or what sits in its seat), the 5th (a ♭5 tells a m7♭5
        // from a m7) and the 7th (or 6th). The root is the bass's.
        assert.equal(grip.notes.length, 3, `not three notes: ${at}`);
        assert.ok(!sounded.has(root), `the root is played: ${at}`);
        assert.deepEqual(
          [...sounded].sort(),
          [third, fifth, seventh].sort(),
          `not the 3rd, 5th and 7th: ${at}`,
        );
        assert.equal(grip.kind, "shell", `a seventh chord not marked one: ${at}`);
        shells++;
      }
    }
  }
  assert.ok(
    triads > 1000 && shells > 2000 && powers > 0,
    `${triads} triads, ${shells} shells and ${powers} power chords were read`,
  );
  // Every name a grip's note can have was read: the root, and each degree as the format has it.
  assert.deepEqual(
    [...names].sort(),
    ["R", "2", "♭3", "3", "4", "♯4", "♭5", "5", "♯5", "6", "°7", "♭7", "7"].sort(),
    "the names read",
  );
});

/** The open strings, low E first, and the two sets of three neighbours among the top four. */
const OPEN = [40, 45, 50, 55, 59, 64];
const NEIGHBOURS = [
  [2, 3, 4],
  [3, 4, 5],
];

/**
 * Whether a hand in the window can hold the chord there: its tones as the rule above has them
 * (a power chord its root, 5th and root), one to a string on three neighbouring strings of the
 * top four, no wider than four frets. Every way of putting three fingers down is tried.
 */
function holdable(chord: Chord, [low, high]: FretWindow): boolean {
  const root = pitchClass(chord.root);
  const fifth = toneOf(chord, "fifth");
  const seventh = toneOf(chord, "seventh", "sixth");
  const power = chordFamily(chord.quality) === "power";
  const tones = [toneOf(chord, "third", "sus", "eleventh"), fifth, seventh ?? root].sort();
  for (const strings of NEIGHBOURS) {
    for (let a = low; a <= high; a++) {
      for (let b = Math.max(low, a - 3); b <= Math.min(high, a + 3); b++) {
        for (let c = Math.max(low, a - 3, b - 3); c <= Math.min(high, a + 3, b + 3); c++) {
          const sounded = [a, b, c].map((fret, i) => mod12(OPEN[strings[i]!]! + fret));
          if (power) {
            if (sounded[0] === root && sounded[1] === fifth && sounded[2] === root) return true;
          } else if (sounded.sort().every((tone, i) => tone === tones[i])) return true;
        }
      }
    }
  }
  return false;
}

test("the neck: a chord has one grip through a song, a triad never leaves a window of six frets, and no grip leaves a window that a hand could hold inside it", () => {
  let left = 0;
  let atTheTop = 0;
  for (const voiced of VOICED) {
    const taken = new Map<string, string>();
    const [low, high] = voiced.window;
    for (const grip of voiced.grips) {
      const at = where(voiced, grip);
      const sound = `${pitchClass(grip.chord.root)} ${qualityToString(grip.chord.quality)}`;
      const known = taken.has(sound);
      assert.equal(taken.get(sound) ?? grip.tab, grip.tab, `a second grip for one chord: ${at}`);
      taken.set(sound, grip.tab);
      const inside = grip.notes.every((note) => note.fret >= low && note.fret <= high);
      if (grip.kind === "triad" && high - low === 5) {
        assert.ok(inside, `a triad outside the window: ${at}`);
      }
      if (known) continue;
      if (inside) {
        if (grip.notes.some((note) => note.fret === 15)) atTheTop++;
        continue;
      }
      assert.ok(!holdable(grip.chord, voiced.window), `it could be held inside the window: ${at}`);
      left++;
    }
  }
  // Both were read: grips that left the window, and grips on the neck's last fret.
  assert.ok(left > 200 && atTheTop > 100, `${left} grips left the window, ${atTheTop} at fret 15`);
});

test("the neck: every quality the format has, on every root, has a grip, and the same chords give the same grips", () => {
  for (const voiced of VOICED) {
    assert.equal(voiced.grips.length, voiced.chords.length, `${voiced.file}: a chord with no grip`);
    assert.ok(
      voiced.grips.every((grip) => grip.notes.length >= 3),
      `${voiced.file}: a grip of fewer than three notes`,
    );
    assert.deepEqual(neckGrips(voiced.chords, voiced.window), voiced.grips, voiced.file);
  }
});
