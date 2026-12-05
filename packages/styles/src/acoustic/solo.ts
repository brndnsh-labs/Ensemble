// The acoustic soloist: a second steel-string guitar, the verse melody's
// cousin. Pentatonic and sung: quarters and eighths in the rhythm of a vocal
// line, landing on thirds, never a run of sixteenths and never a bend
// (ST-acoustic-25 to ST-acoustic-28). The notes' hammer-on (`.xx-`, a grace
// sixteenth flicked into the next note) is a cell of the rhythm, played as two
// plucked notes unless the phrase's one hammer-on is drawn on it, as on any
// pair a fret or two apart: the line pitches the grace by its own rules, a
// step up into the note in under a third of the cells. The half-step slur into the 3rd is
// not in the model and is not played; the heads (ST-acoustic-27, ST-acoustic-29)
// are not built, as no style's is.
//
// Reading the rhythms: sixteen sixteenths to the bar, grouped by beat. `x`
// strikes a note, `-` holds it, `.` is silence.

import type { SoloStyle, SoloTime, Way } from "@ensemble/engine";

const NEW: Way = { name: "statement", make: "new", oneRhythm: false };
const NEW_RIFFED: Way = { name: "statement", make: "new", oneRhythm: true };
const ENDING_UP: Way = { name: "new ending, up", make: "ending", direction: 1 };
const ENDING_DOWN: Way = { name: "new ending, down", make: "ending", direction: -1 };
/** A whole phrase played again on the new chords. */
const ON_THE_NEW_CHORDS: Way = { name: "again, moved with the chord", make: "again", by: "chord" };
const AS_A_RIFF: Way = {
  name: "the idea, as a riff",
  make: "grown",
  contour: "arch",
  keepOpening: true,
  oneRhythm: true,
};
// A bridge: other rhythms than the idea used, a little higher.
const ELSE = {
  name: "something else",
  make: "new",
  oneRhythm: false,
  apart: true,
  lift: 2,
} satisfies Way;

// ── in six ──────────────────────────────────────────────────────────────────
// A bar of 6/8 is two slow pulses of three eighths: a rhythm is twelve
// sixteenths, written in sixes, a pulse to a group. The line is sung in
// eighths and dotted quarters: `x-----` a pulse held, `x---x-` the long-short
// that is six-eight's own lilt ("ONE-and A"), `x-x-x-` the pulse's three
// eighths. Every rhythm is phrased in the bar's two pulses: nothing is quicker
// than the eighth, and nothing begun between the pulses is held across one,
// but an end. The levels are the levels of four (the solo's arc names them),
// a bar of six being three quarters of a bar of four.
const acousticSoloInSix: SoloTime = {
  levels: [
    {
      name: "sparse",
      notesPerBar: 1.4,
      span: 7,
      cells: ["x----- x-----", "x---x- x-----", "x----- ------", "....x- x-----"],
      shapes: [
        { weight: 4.3, bars: "L E R R" },
        { weight: 4.3, bars: "R L E R" },
        { weight: 3.6, bars: "E R L E" },
        { weight: 2.4, bars: "L L E R" },
      ],
    },
    {
      name: "medium",
      notesPerBar: 2.6,
      span: 9,
      cells: ["x---x- x---x-", "x-x-x- x-----", "x----- x-x-x-", "x---x- x-x-x-", "..x-x- x-----"],
      shapes: [
        { weight: 6, bars: "L L E R" },
        { weight: 3.6, bars: "E R L E" },
        { weight: 2, bars: "L E L E" },
      ],
    },
    {
      name: "busy",
      notesPerBar: 3.6,
      span: 10,
      cells: ["x-x-x- x-x-x-", "x---x- x-x-x-", "x-x-x- x---x-", "..x-x- x-x-x-"],
      shapes: [
        { weight: 4, bars: "L L L E" },
        { weight: 4.8, bars: "L L E R" },
        { weight: 2, bars: "L E L E" },
      ],
    },
  ],
  // Each lands on the first pulse and holds through the second, which is the next phrase's.
  endings: ["x----- ------", "x---x- ------", "x-x-x- ------", "..x-x- ------"],
  // The tune's own lead-in in six: the last eighth most of all, the long-short, and once the
  // line is moving the three eighths of the pulse.
  pickups: [
    { weight: 2, cell: "....x-" },
    { weight: 1, cell: "x---x-" },
    { weight: 1, cell: "x-x-x-", levels: ["medium", "busy"] },
  ],
  peak: "x----- ----..",
};

// ── in twelve ───────────────────────────────────────────────────────────────
// A bar of 12/8 is four slow pulses of three eighths: a rhythm is twenty-four
// sixteenths, written in sixes. ST-acoustic-26's sung cells said in pulses, as
// the bar of four is: a quarter of four is a pulse held (`x-----`), its two
// eighths the long-short (`x---x-`), and where four's busy line has a
// sixteenth, twelve has the pulse's three eighths (`x-x-x-`, six's figure).
// Nothing is quicker than the eighth, and nothing begun between the pulses is
// held across one. Four's levels by name and notes a bar, four's shapes; the
// endings land on a long note and leave the last pulse unstruck; the pickups
// are four's in pulses (the last eighth, the long-short, two pulses), half a
// bar at most.
const acousticSoloInTwelve: SoloTime = {
  levels: [
    {
      name: "sparse",
      notesPerBar: 1.8,
      span: 7,
      cells: [
        "x----- x----- x----- ------",
        "x----- ----x- x----- ------",
        "....x- x---x- x----- ......",
        "x----- x---x- ------ ......",
      ],
      shapes: [
        { weight: 4.3, bars: "L E R R" },
        { weight: 4.3, bars: "R L E R" },
        { weight: 3.6, bars: "E R L E" },
        { weight: 2.4, bars: "L L E R" },
      ],
    },
    {
      name: "medium",
      notesPerBar: 3.4,
      span: 9,
      cells: [
        "x---x- x----- x---x- x-----",
        "x----- x---x- x----- x-----",
        "....x- x---x- x---x- ......",
        "x---x- x-x-x- x----- x-----",
        "x----- ----x- x---x- x-----",
      ],
      shapes: [
        { weight: 6, bars: "L L E R" },
        { weight: 3.6, bars: "E R L E" },
        { weight: 2, bars: "L E L E" },
      ],
    },
    {
      name: "busy",
      notesPerBar: 5.2,
      span: 10,
      cells: [
        "x-x-x- x---x- x----- x-----",
        "....x- x---x- x---x- x-----",
        "x---x- x-x-x- x---x- x-----",
        "x----- x---x- x-x-x- x-----",
      ],
      shapes: [
        { weight: 4, bars: "L L L E" },
        { weight: 4.8, bars: "L L E R" },
        { weight: 2, bars: "L E L E" },
      ],
    },
  ],
  endings: [
    "x----- ------ ------ ------",
    "x----- x----- ------ ------",
    "x---x- x----- ------ ------",
    "....x- x----- ------ ------",
  ],
  // Four's anacrusis in pulses: the last eighth most of all, the long-short in the last pulse,
  // and once the line is moving the last two pulses.
  pickups: [
    { weight: 2, cell: "....x-" },
    { weight: 1, cell: "x---x-" },
    { weight: 1, cell: "x----- x-----", levels: ["medium", "busy"] },
  ],
  peak: "x----- ------ ------ ......",
};

export const acousticSolo: SoloStyle = {
  // Six-eight and twelve-eight, written above.
  meters: { "6/8": acousticSoloInSix, "12/8": acousticSoloInTwelve },
  instrument: "steel-guitar",
  // Home a fourth over the instrument's own, above the strummed guitar (ST-acoustic-28).
  lift: 5,

  notes: {
    // The key's major pentatonic, or its minor pentatonic in a minor key, with each chord's
    // own tones; no blue third. A key note that would rub on the chord only passes, which is
    // the engine's rule for any pool, and over a chord from outside the key what is left is
    // mostly the chord (ST-acoustic-25).
    chordScale: false,
    key: { major: [0, 2, 4, 7, 9], minor: [0, 3, 5, 7, 10] },
    blue: [],
    passing: [],
  },
  // Changes land on the 3rd, then a written 7th, the 5th, the root; phrases rest on the 3rd
  // or the root (ST-acoustic-25).
  arrive: ["third", "seventh", "fifth", "root"],
  settle: ["third", "root", "fifth"],
  hang: ["fifth", "third", "seventh"],
  landing: { perRank: 1.25, reach: 4 },
  // A pentatonic's step is up to a minor third.
  line: {
    step: 3,
    skip: 5,
    skipCosts: 1.5,
    leapCosts: 3,
    halfStepOffChord: 2,
    halfStepsInARow: 4,
    offChordOnBeat: 3,
    // A note held across a beat is weighed as on that beat (#2426, SO-25), as its pushed cells
    // ask (#2420). 1.5 and 3 both hold them on the chord as often as the notes struck on one,
    // and read alike on every other line within the draw's noise; 3 is taken because it is
    // `offChordOnBeat`'s value, a held note weighed exactly as a struck one.
    offChordHeldOverBeat: 3,
    strandsTheBeat: 0,
  },

  // ST-acoustic-26's cells: quarters and eighths in the rhythm of a sung line. Two of its sparse
  // ones hold the "and" of 2 across 3; one more at the medium and the busy level does so (#2420),
  // each a cell of the notes with its 3 tied over from the "and" before. The sparse level gains
  // none: one more there took half its bars.
  levels: [
    {
      name: "sparse",
      notesPerBar: 1.8,
      span: 7,
      cells: [
        "x--- x--- x--- ----",
        "x--- --x- x--- ----",
        "..x- x-x- ---- ....",
        "x--- x-x- ---- ....",
      ],
      shapes: [
        { weight: 4.3, bars: "L E R R" },
        { weight: 4.3, bars: "R L E R" },
        { weight: 3.6, bars: "E R L E" },
        { weight: 2.4, bars: "L L E R" },
      ],
    },
    {
      name: "medium",
      notesPerBar: 3.4,
      span: 9,
      cells: [
        "x-x- x--- x-x- x---",
        "x--- x-x- x--- x---",
        "..x- x-x- x-x- ----",
        "x-x- x-.x x--- x---",
        "x--- --x- x-x- x---",
        // ST-acoustic-26's "x---x-x-x---x---", its 3 tied over.
        "x--- x-x- ---- x---",
      ],
      shapes: [
        { weight: 6, bars: "L L E R" },
        { weight: 3.6, bars: "E R L E" },
        { weight: 2, bars: "L E L E" },
      ],
    },
    {
      name: "busy",
      notesPerBar: 4.8,
      span: 10,
      cells: [
        "x-x- x-x- x--- x---",
        "..x- x-x- x-x- x---",
        "x-x- .xx- x-x- x---",
        "x--- x-x- x-.x x---",
        // ST-acoustic-26's "x-x-x-x-x---x---", its 3 tied over and struck on the "and".
        "x-x- x-x- --x- x---",
      ],
      shapes: [
        { weight: 4, bars: "L L L E" },
        { weight: 4.8, bars: "L L E R" },
        { weight: 2, bars: "L E L E" },
      ],
    },
  ],
  // ST-acoustic-26's phrase endings.
  endings: [
    "x--- ---- ---- ----",
    "x--- x--- ---- ----",
    "x-x- x--- ---- ----",
    "..x- x--- ---- ----",
  ],

  // What a chorus is made of: the disco, neo-soul and reggae forms, by length. The notes give
  // only the head's period (ST-acoustic-27).
  forms: [
    { weight: 4, phrases: "s a" },
    { weight: 2, phrases: "v a" },
    { weight: 2, phrases: "r a" },
    { weight: 4, phrases: "s r a" },
    { weight: 4, phrases: "s v a" },
    { weight: 2, phrases: "v r a" },
    { weight: 4, phrases: "s r v a" },
    { weight: 2, phrases: "s r c a" },
    { weight: 1.5, phrases: "v r v a" },
    { weight: 4, phrases: "s r v a c a" },
    { weight: 1.5, phrases: "v r v a c a" },
    { weight: 1, phrases: "s r v a c r b a" },
  ],
  contours: { arch: 4, fall: 3, climb: 2, wave: 2 },

  book: {
    opening: [NEW, NEW_RIFFED, NEW, NEW_RIFFED],
    roles: {
      s: [
        NEW,
        NEW_RIFFED,
        NEW,
        {
          name: "the first idea back",
          make: "grown",
          of: "first",
          contour: "arch",
          keepOpening: true,
          oneRhythm: false,
        },
      ],
      // Said again: on the new chords first, then as it was, or with a new end.
      r: [ON_THE_NEW_CHORDS, { name: "again", make: "again", by: 0 }, ENDING_UP, AS_A_RIFF],
      v: [
        ENDING_UP,
        ENDING_DOWN,
        ON_THE_NEW_CHORDS,
        { name: "a step along", make: "again", by: 1 },
        AS_A_RIFF,
        {
          name: "the idea, opened out",
          make: "grown",
          contour: "arch",
          keepOpening: true,
          oneRhythm: false,
        },
      ],
      a: [
        { name: "answer", make: "turned", contour: { rose: "fall", fell: "climb" } },
        { name: "answer", make: "turned", contour: "arch" },
        { name: "answer", make: "turned", contour: { rose: "wave", fell: "fall" } },
        {
          name: "answer, as a riff",
          make: "grown",
          contour: "fall",
          keepOpening: false,
          oneRhythm: true,
        },
      ],
      c: [ELSE, ELSE, { ...ELSE, name: "something else, one rhythm", oneRhythm: true }],
      b: [
        { name: "the opening idea back", make: "again", of: "opening", by: 0 },
        {
          name: "the opening idea, grown",
          make: "grown",
          of: "opening",
          contour: "arch",
          keepOpening: true,
          oneRhythm: false,
        },
      ],
    },
    peak: [
      {
        name: "the idea, climbing",
        make: "grown",
        contour: "climb",
        keepOpening: false,
        oneRhythm: false,
      },
      NEW,
      NEW_RIFFED,
    ],
    outgrown: { levels: 2, ways: [NEW, NEW_RIFFED] },
  },
  likeness: { related: 0.5, same: 0.9 },

  arc: {
    stages: [
      { density: "sparse", register: -3 },
      { density: "sparse", register: -1 },
      { density: "medium", register: 0 },
      { density: "medium", register: 1 },
      { density: "busy", register: 2 },
      { density: "medium", register: 1 },
    ],
    // The peak stays within an octave of home (ST-acoustic-28).
    peak: {
      above: 12,
      clear: 3,
      density: "busy",
      fromEnd: 1,
      shape: "L L E R",
      contour: "climb",
      sequence: true,
      ending: "x--- ---- ---- ....",
    },
    windDown: { density: "sparse", register: 0, contour: "fall" },
  },

  // An acoustic bar is about two and a half seconds at 95.
  tempo: { slowBar: 3.2, fastBar: 1.7 },

  space: {
    breath: 0.6,
    // A phrase takes a roomier shape 30% of the time (ST-acoustic-28).
    roomier: 0.3,
    emptyBars: 1,
    patience: 7,
  },

  // Busier than its arc: six tenths of the phrases that can go a level up do, three tenths of its room given
  // up (acoustic's space is 0.3, SO-11). It played little more than a note a second at 66 to
  // 108. To move the default, change these two numbers.
  busier: { lift: 0.6, room: 0.3 },

  // None: a sung line in quarters and eighths (ST-acoustic-26). Its eighths doubled would be
  // sixteenths.
  doubleTime: {
    perPulse: 4,
    chance: 0,
    bars: { shortest: 0.5, longest: 1 },
    climbOnly: true,
    slow: null,
  },

  habits: {
    // A riff repeated 0.25; a chromatic approach 0.05; no enclosures (ST-acoustic-28).
    riff: 0.25,
    riffIs: "the same",
    stab: 0,
    tie: 0,
    chromatic: 0.05,
    enclosure: 0,
    // A sung line is led in as a tune is, by its anacrusis: a phrase that would start on the
    // one is led in a third of the time, by the "and" of 4, two eighths, or at the medium
    // level two quarters on 3 and 4, in the quarters and eighths of its cells (ST-acoustic-26).
    // ST-acoustic-28 gave none, because none was built for the style.
    pickup: {
      chance: 0.35,
      figures: [
        // The "and" of 4.
        { weight: 2, cell: "..x-" },
        // Two eighths on 4.
        { weight: 1, cell: "x-x-" },
        // Two quarters, beats 3 and 4.
        { weight: 1, cell: "x---x---", levels: ["medium", "busy"] },
      ],
      rising: 0.6,
      approach: false,
    },
    // Seldom: a singer-songwriter's line is a sung melody, said again where it was sung.
    // Early 0.4 where it could go either way. A sung note that, a beat late, sounds past the
    // barline is held over it where it is a tone of the chord it is held into; still about one
    // phrase in eight hundred is moved, since a sung line mostly breathes before the barline
    // and its moved notes must keep the idea's lengths. Not the opening idea brought back (`b`).
    displace: { chance: 0.2, early: 0.4, roles: ["r", "v"], holds: true },
    // A restatement with one thing changed: not played. A push and a split would be an eighth.
    vary: { chance: 0, kinds: { leave: 0, push: 0, add: 0 }, by: 2 },
    // No whole-step bends and no scoops (ST-acoustic-28); the acoustic guitars' hands do not bend,
    // and on an instrument that can the line is still sung, not bent.
    bend: { third: 0, rootOrFifth: 0, around: 0, elsewhere: 0 },
    // No slide: the notes give acoustic none (ST-acoustic-25 to ST-acoustic-28), and the line
    // is sung. Its slur into the 3rd from the half step below is not played (see the top).
    slide: { chance: 0, into: "landing" },
    // A hammer-on: the notes write one into the rhythm (ST-acoustic-26, `.xx-`), so the style
    // hammers on nearly as often as rock; a pull-off they do not name, half that. The cell itself
    // is two plucked notes unless its pair is drawn (see the top).
    hammerOn: 0.3,
    pullOff: 0.15,
    // Vibrato on notes of eight sixteenths or longer (ST-acoustic-28).
    shake: 2,
    // No scoops (ST-acoustic-28), and no falls: the line is sung.
    scoop: 0,
    fall: 0,
  },

  // A plucked melody over a quiet band: a little under the horns, legato.
  touch: {
    level: 84,
    peak: 94,
    perSemitone: 0.8,
    offbeat: 4,
    valley: 10,
    pickup: 6,
    floor: 40,
    ceiling: 116,
    legato: 0.92,
  },
};
