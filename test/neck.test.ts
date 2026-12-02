// Musical properties of the neck (#2377): a chart's chords as grips on the top four strings of
// a guitar, for a player learning the song. See docs/TESTING.md, kind 2. Each test names its
// rule; none of them knows how the grips are found. No take is rendered here.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Chord, FretWindow, Grip, ToneRole } from "@ensemble/engine";
import {
  BASE_QUALITIES,
  chordFamily,
  chordTones,
  chordToString,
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

/** The hand low on the neck, in the middle and high. */
const WINDOWS: readonly FretWindow[] = [
  [2, 7],
  [5, 10],
  [9, 14],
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

/** Every quality the format has, unaltered, on each of the twelve roots in turn. */
const EVERY_CHORD: readonly { file: string; chords: Chord[] }[] = BASE_QUALITIES.map((base) => ({
  file: `every "${base}" chord`,
  chords: Array.from({ length: 12 }, (_, pc) => ({
    root: spellPitchClass(pc, "flat"),
    quality: makeQuality(base),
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
      }
      const third = toneOf(chord, "third", "sus", "eleventh");
      const fifth = toneOf(chord, "fifth");
      const seventh = toneOf(chord, "seventh", "sixth");
      if (chordFamily(chord.quality) === "power") {
        assert.deepEqual([...sounded].sort(), [root, fifth].sort(), `not root and 5th: ${at}`);
        powers++;
      } else if (seventh === null) {
        assert.equal(grip.notes.length, 3, `not three notes: ${at}`);
        assert.deepEqual(
          [...sounded].sort(),
          [root, third, fifth].sort(),
          `not the triad's tones: ${at}`,
        );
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
        shells++;
      }
    }
  }
  assert.ok(
    triads > 1000 && shells > 2000 && powers > 0,
    `${triads} triads, ${shells} shells and ${powers} power chords were read`,
  );
});

test("the neck: a chord has one grip through a song, and a triad never leaves the window", () => {
  for (const voiced of VOICED) {
    const taken = new Map<string, string>();
    for (const grip of voiced.grips) {
      const at = where(voiced, grip);
      const sound = `${pitchClass(grip.chord.root)} ${qualityToString(grip.chord.quality)}`;
      assert.equal(taken.get(sound) ?? grip.tab, grip.tab, `a second grip for one chord: ${at}`);
      taken.set(sound, grip.tab);
      if (grip.kind !== "triad") continue;
      const [low, high] = voiced.window;
      assert.ok(
        grip.notes.every((note) => note.fret >= low && note.fret <= high),
        `a triad outside the window: ${at}`,
      );
    }
  }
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
