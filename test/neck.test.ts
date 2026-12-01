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

/** The D and G strings, and the top four, as the engine counts strings (0 is the low E). */
const D_STRING = 2;
const G_STRING = 3;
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

test("the neck: a triad plays its three tones, and a seventh chord its 3rd and 7th over a root on the D or G string", () => {
  let triads = 0;
  let shells = 0;
  for (const voiced of VOICED) {
    for (const grip of voiced.grips) {
      const at = where(voiced, grip);
      const { chord } = grip;
      const sounded = new Set(grip.notes.map((note) => mod12(note.pitch)));
      const root = pitchClass(chord.root);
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
      } else if (seventh === null) {
        assert.equal(grip.notes.length, 3, `not three notes: ${at}`);
        assert.deepEqual(
          [...sounded].sort(),
          [root, third, fifth].sort(),
          `not the triad's tones: ${at}`,
        );
        triads++;
      } else {
        assert.ok(third !== null && sounded.has(third), `no 3rd: ${at}`);
        assert.ok(sounded.has(seventh), `no 7th: ${at}`);
        assert.ok(
          grip.notes.some(
            (note) =>
              mod12(note.pitch) === root && (note.string === D_STRING || note.string === G_STRING),
          ),
          `no root on the D or G string: ${at}`,
        );
        // A half-diminished or diminished seventh is told from a minor one by its ♭5.
        const family = chordFamily(chord.quality);
        if (family === "half-diminished" || family === "diminished") {
          assert.ok(fifth !== null && sounded.has(fifth), `no ♭5: ${at}`);
        }
        const tones = new Set(chordTones(chord.quality).map((tone) => mod12(root + tone.interval)));
        assert.ok(
          [...sounded].every((pc) => tones.has(pc)),
          `a note that is not the chord's: ${at}`,
        );
        shells++;
      }
    }
  }
  assert.ok(triads > 1000 && shells > 2000, `${triads} triads and ${shells} shells were read`);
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
