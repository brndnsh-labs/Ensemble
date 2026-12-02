// The page for the neck's grips (#2377): three library charts, each with the hand in two
// windows, every different grip drawn on the top four strings, and over each what was
// measured of the whole song. For Brandon's eye: nothing on it says a grip is a good one.
//
//   node scripts/neck-page.ts                  writes out/neck/index.html
//   node scripts/neck-page.ts --before <dir>   writes out/neck-rootless/index.html (#2381): each
//                                              grip beside the one the engine in another checkout
//                                              (<dir>, a tree of the repository) gives, and the
//                                              whole library measured with both

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Chord, FretWindow, Grip, NeckNote, RootMark } from "../packages/engine/src/index.ts";
import {
  chordToString,
  degreeName,
  expand,
  neckGrips,
  parse,
  sameChord,
} from "../packages/engine/src/index.ts";

/** A grip as either engine gives it: one from before #2381 has no root marked. */
type AnyGrip = Omit<Grip, "root"> & { readonly root?: RootMark };
type Voicer = (chords: readonly Chord[], window: FretWindow) => readonly AnyGrip[];

const at = process.argv.indexOf("--before");
const beforeDir = at > 0 ? process.argv[at + 1] : undefined;
const before: Voicer | undefined = beforeDir
  ? (await import(resolve(beforeDir, "packages/engine/src/index.ts"))).neckGrips
  : undefined;

const out = before ? "out/neck-rootless" : "out/neck";
const CHARTS = ["acoustic-four-chord-g", "jazz-two-five-one-c", "blues-jazz-f"];
const WINDOWS: readonly FretWindow[] = [
  [2, 7],
  [7, 12],
];

/** A song's chords in the order they come, each change once. */
function changes(file: string): Chord[] {
  const chords: Chord[] = [];
  let sounding: Parameters<typeof sameChord>[0] = null;
  for (const bar of expand(parse(readFileSync(file, "utf8")).chart).song) {
    for (const { chord, tied } of bar.spans) {
      if (!chord || tied || sameChord(sounding, chord)) continue;
      chords.push(chord);
      sounding = chord;
    }
  }
  return chords;
}

/** How many frets of a grip lie outside the window, on the side it leaves by most. */
function outside(grip: AnyGrip, [low, high]: FretWindow): number {
  const frets = grip.notes.map((note) => note.fret);
  return Math.max(0, low - Math.min(...frets), Math.max(...frets) - high);
}

/** How many frets the root's mark is from the frets the grip holds. */
function markAway(grip: AnyGrip): number {
  if (!grip.root) return 0;
  const frets = grip.notes.map((note) => note.fret);
  return Math.max(0, Math.min(...frets) - grip.root.fret, grip.root.fret - Math.max(...frets));
}

/** The hand's shape: its frets above the lowest, low string first, wherever on the neck. */
const handShape = (grip: AnyGrip): string => {
  const low = Math.min(...grip.notes.map((note) => note.fret));
  return grip.notes.map((note) => note.fret - low).join(" ");
};

interface Measured {
  readonly changes: number;
  /** Frets the hand moves, over all the changes; the most at one; changes of three frets or more. */
  readonly moved: number;
  readonly most: number;
  readonly jumps: number;
  /** Notes kept on their string and fret from the grip before, of the notes played after the first grip. */
  readonly held: number;
  readonly played: number;
  /** Grips a fret past the window, and further. */
  readonly past: number;
  readonly far: number;
  /** Different shapes of the hand the song asks for. */
  readonly shapes: number;
}

function measure(grips: readonly AnyGrip[], window: FretWindow): Measured {
  let moved = 0;
  let most = 0;
  let jumps = 0;
  let held = 0;
  let played = 0;
  grips.forEach((grip, i) => {
    if (i === 0) return;
    const by = Math.abs(grip.position - grips[i - 1]!.position);
    moved += by;
    most = Math.max(most, by);
    if (by >= 3) jumps++;
    held += grip.notes.filter((note) => note.held).length;
    played += grip.notes.length;
  });
  const over = grips.map((grip) => outside(grip, window));
  return {
    changes: grips.length - 1,
    moved,
    most,
    jumps,
    held,
    played,
    past: over.filter((frets) => frets === 1).length,
    far: over.filter((frets) => frets > 1).length,
    shapes: new Set(grips.map(handShape)).size,
  };
}

/** A note's colour is its job in the chord: root, 3rd (or the 4th or 2nd in its place), 5th, 7th (or 6th). */
function job(note: NeckNote): "root" | "third" | "fifth" | "seventh" {
  if (note.role === "root") return "root";
  if (note.role === "fifth") return "fifth";
  return note.role === "seventh" || note.role === "sixth" ? "seventh" : "third";
}

const FRET = 26;
const STRING = 17;
const LEFT = 16;
const TOP = 12;
const INLAYS = [3, 5, 7, 9, 12, 15];

/** The frets a grip's drawing takes in: its notes, and its root's mark. */
const fretsDrawn = (grip: AnyGrip): number[] => [
  ...grip.notes.map((note) => note.fret),
  ...(grip.root ? [grip.root.fret] : []),
];

/** One grip on a stretch of neck: the high E string on top, as tab is written. */
function board(grip: AnyGrip, window: FretWindow, from: number, to: number): string {
  const frets = to - from + 1;
  const width = LEFT + frets * FRET + 6;
  const height = TOP + 5 * STRING + 24;
  const x = (fret: number) => LEFT + (fret - from) * FRET + FRET / 2;
  /** Strings as the engine counts them, 0 the low E: the high E is drawn on top. */
  const y = (string: number) => TOP + (5 - string) * STRING;
  const parts: string[] = [];
  parts.push(
    `<rect class="window" x="${LEFT + (window[0] - from) * FRET}" y="${TOP - 7}" width="${(window[1] - window[0] + 1) * FRET}" height="${5 * STRING + 14}" rx="4"/>`,
  );
  for (let fret = from; fret <= to + 1; fret++) {
    const at = LEFT + (fret - from) * FRET;
    parts.push(`<line class="fret" x1="${at}" y1="${TOP}" x2="${at}" y2="${TOP + 5 * STRING}"/>`);
  }
  for (let string = 0; string < 6; string++) {
    parts.push(
      `<line class="${string < 2 ? "string low" : "string"}" x1="${LEFT}" y1="${y(string)}" x2="${LEFT + frets * FRET}" y2="${y(string)}"/>`,
    );
  }
  for (let fret = from; fret <= to; fret++) {
    if (!INLAYS.includes(fret) && fret !== window[0] && fret !== window[1]) continue;
    parts.push(
      `<text class="${INLAYS.includes(fret) ? "number inlay" : "number"}" x="${x(fret)}" y="${TOP + 5 * STRING + 17}">${fret}</text>`,
    );
  }
  // A string inside the grip that is not played is silent under the first finger.
  const played = grip.notes.map((note) => note.string);
  for (let string = played[0]!; string <= played.at(-1)!; string++) {
    if (!played.includes(string)) {
      parts.push(`<text class="silent" x="${LEFT - 8}" y="${y(string) + 4}">×</text>`);
    }
  }
  // The root on the 6th or 5th string: the bass's note, not played. A hollow diamond, no number.
  if (grip.root) {
    const cx = x(grip.root.fret);
    const cy = y(grip.root.string);
    const r = 7.5;
    parts.push(
      `<path class="rootmark" d="M${cx} ${cy - r}L${cx + r} ${cy}L${cx} ${cy + r}L${cx - r} ${cy}Z"/>`,
    );
  }
  for (const note of grip.notes) {
    if (note.held) {
      parts.push(`<circle class="held" cx="${x(note.fret)}" cy="${y(note.string)}" r="10.5"/>`);
    }
    parts.push(
      `<circle class="dot ${job(note)}" cx="${x(note.fret)}" cy="${y(note.string)}" r="7.5"/>`,
      `<text class="finger" x="${x(note.fret)}" y="${y(note.string) + 4}">${note.finger}</text>`,
    );
  }
  const rootWords = grip.root
    ? `, root on the ${grip.root.string === 0 ? "6th" : "5th"} string, fret ${grip.root.fret}`
    : "";
  return `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${chordToString(grip.chord)}: ${grip.tab}${rootWords}">${parts.join("")}</svg>`;
}

function card(grip: AnyGrip, window: FretWindow, from: number, to: number): string {
  const over = outside(grip, window);
  const degrees = grip.notes
    .map((note) => `<span class="${job(note)}">${degreeName(note)}</span>`)
    .join(" ");
  const note =
    over === 0
      ? ""
      : `<div class="over">${over === 1 ? "a fret past the window" : `${over} frets past the window`}</div>`;
  return `<figure>
  <figcaption><b>${chordToString(grip.chord)}</b> <code>${grip.tab}</code></figcaption>
  ${board(grip, window, from, to)}
  <div class="says">${degrees} · fingers ${grip.notes.map((n) => n.finger).join(" ")}</div>${note}
</figure>`;
}

const said = (grip: AnyGrip) => `${chordToString(grip.chord)} ${grip.tab}`;

/** Each different grip once, where it first comes: its rings are against the grip before it there. */
const firsts = <G extends AnyGrip>(grips: readonly G[]): G[] =>
  grips.filter((grip, i) => grips.findIndex((g) => said(g) === said(grip)) === i);

function measuredWords(grips: readonly AnyGrip[], window: FretWindow): string {
  const m = measure(grips, window);
  return `${m.changes} changes, ${firsts(grips).length} different grips, ${m.shapes} different shapes of the hand.
The hand moves ${m.moved} frets in all, ${m.most} at most at one change, and ${m.jumps} of the changes move it three frets or more.
${m.held} of the ${m.played} notes played after the first grip are kept from the grip before (ringed).
${m.past} of the ${grips.length} chords are played a fret past the window and ${m.far} further.`;
}

function section(name: string, window: FretWindow): string {
  const chords = changes(`library/${name}.chart`);
  const grips = neckGrips(chords, window);
  const all = grips.flatMap(fretsDrawn);
  const from = Math.max(1, Math.min(window[0] - 1, ...all));
  const to = Math.max(window[1] + 1, ...all);
  const first = firsts(grips);
  return `<h3>${name}, frets ${window[0]} to ${window[1]}</h3>
<p class="m">The song: ${grips.map((grip) => chordToString(grip.chord)).join(" ")}</p>
<p class="m">Measured: ${grips.length} chords in the order they come, ${measuredWords(grips, window)}</p>
<div class="grips">${first.map((grip) => card(grip, window, from, to)).join("\n")}</div>`;
}

/** The same song and window, each different chord's grip before and after, side by side. */
function sideBySide(name: string, window: FretWindow, old: Voicer): string {
  const chords = changes(`library/${name}.chart`);
  const after = neckGrips(chords, window);
  const was = old(chords, window);
  const all = [...after, ...was].flatMap(fretsDrawn);
  const from = Math.max(1, Math.min(window[0] - 1, ...all));
  const to = Math.max(window[1] + 1, ...all);
  // Each chord sound once, where it first comes in the song: the two engines' grips for it.
  const rows = after
    .map((grip, i) => ({ grip, old: was[i]! }))
    .filter(({ grip }, i) => after.findIndex((g) => sameChord(g.chord, grip.chord)) === i);
  const marks = after.map(markAway);
  return `<h3>${name}, frets ${window[0]} to ${window[1]}</h3>
<p class="m">The song: ${after.map((grip) => chordToString(grip.chord)).join(" ")}</p>
<p class="m"><b>Before:</b> ${measuredWords(was, window)}</p>
<p class="m"><b>After:</b> ${measuredWords(after, window)}
The root's mark is inside the hand's frets for ${marks.filter((a) => a === 0).length} of the ${after.length} chords, and at most ${Math.max(...marks)} frets from them.</p>
<div class="pairs">${rows
    .map(
      ({ grip, old }) =>
        `<div class="pair"><div class="was"><small>before</small>${card(old, window, from, to)}</div><div class="now"><small>after</small>${card(grip, window, from, to)}</div></div>`,
    )
    .join("\n")}</div>`;
}

const LIBRARY_FILES = readdirSync("library")
  .filter((file) => file.endsWith(".chart"))
  .sort();

/** The whole library with the hand in one window: how many grips leave it, by the kind of grip. */
function library(window: FretWindow): string {
  const count = { triad: [0, 0], shell: [0, 0], power: [0, 0] };
  let far = 0;
  for (const file of LIBRARY_FILES) {
    for (const grip of neckGrips(changes(`library/${file}`), window)) {
      const over = outside(grip, window);
      count[grip.kind][0]! += 1;
      if (over > 0) count[grip.kind][1]! += 1;
      if (over > 1) far++;
    }
  }
  return `<tr><td>frets ${window[0]} to ${window[1]}</td><td>${count.triad[1]} of ${count.triad[0]}</td><td>${count.shell[1]} of ${count.shell[0]}</td><td>${far}</td></tr>`;
}

interface Totals {
  changes: number;
  moved: number;
  jumps: number;
  shells: number;
  shellsPast: number;
  shellsFar: number;
  shapes: number;
  mostShapes: number;
  songs: number;
}

function totals(voicer: Voicer, window: FretWindow): Totals {
  const t: Totals = {
    changes: 0,
    moved: 0,
    jumps: 0,
    shells: 0,
    shellsPast: 0,
    shellsFar: 0,
    shapes: 0,
    mostShapes: 0,
    songs: 0,
  };
  for (const file of LIBRARY_FILES) {
    const grips = voicer(changes(`library/${file}`), window);
    const m = measure(grips, window);
    t.changes += m.changes;
    t.moved += m.moved;
    t.jumps += m.jumps;
    t.shapes += m.shapes;
    t.mostShapes = Math.max(t.mostShapes, m.shapes);
    t.songs++;
    for (const grip of grips) {
      if (grip.kind !== "shell") continue;
      t.shells++;
      const over = outside(grip, window);
      if (over === 1) t.shellsPast++;
      if (over > 1) t.shellsFar++;
    }
  }
  return t;
}

/** The whole library before and after, the hand in one window. */
function beforeAfter(old: Voicer, window: FretWindow): string {
  const b = totals(old, window);
  const a = totals(neckGrips, window);
  const cells = (t: Totals) =>
    `<td>${t.moved} (${(t.moved / t.changes).toFixed(2)} a change)</td><td>${t.jumps}</td><td>${t.shellsPast} and ${t.shellsFar} of ${t.shells}</td><td>${(t.shapes / t.songs).toFixed(1)}, at most ${t.mostShapes}</td>`;
  return `<tr><td rowspan="2">frets ${window[0]} to ${window[1]}</td><td>before</td>${cells(b)}</tr>
<tr><td>after</td>${cells(a)}</tr>`;
}

/** How far each root's mark is from the hand's frets, over the library, the hand in one window. */
function marksAway(window: FretWindow): string {
  const by = [0, 0, 0, 0, 0, 0];
  const strings = [0, 0];
  for (const file of LIBRARY_FILES) {
    for (const grip of neckGrips(changes(`library/${file}`), window)) {
      by[Math.min(5, markAway(grip))]! += 1;
      strings[grip.root.string]! += 1;
    }
  }
  return `<tr><td>frets ${window[0]} to ${window[1]}</td>${by
    .slice(0, 5)
    .map((n) => `<td>${n}</td>`)
    .join("")}<td>${strings[0]} / ${strings[1]}</td></tr>`;
}

/** The pictures of the board in the app, where they have been taken (`scripts/look.ts`). */
const PICTURES: readonly { readonly file: string; readonly says: string }[] = [
  {
    file: "app-phone-light-blues.png",
    says: "393×852, light: blues-jazz-f stopped on its first change (F7, the root on the 6th string at fret 1), the dots saying fingers: the mark says nothing.",
  },
  {
    file: "app-phone-dark-degrees.png",
    says: "393×852, dark: the same blues a change on (B♭7), the dots saying degrees, the mark saying R.",
  },
  {
    file: "app-phone-light-notes.png",
    says: "393×852, light: the fourth change (Cm7, the triad E♭ G B♭), the dots saying notes, the mark saying C.",
  },
  {
    file: "app-desk-light-blues.png",
    says: "1280×800, light: the whole neck on the fifth change (F7), the dots saying degrees.",
  },
  {
    file: "app-desk-dark-preview.png",
    says: "1280×800, dark: the band playing F7, on the last beat before B♭7: the next grip and its root's mark as ghosts (dashed).",
  },
  {
    file: "app-phone-dark-preview.png",
    says: "393×852, dark: the same preview on a phone.",
  },
];

const style = `<style>
  :root { --root: #c8434f; --third: #2a7fa8; --fifth: #4f8a3a; --seventh: #8457b3; --line: #999; --faint: #ccc; --shade: #f1ead9; --ink: #222; --paper: #fff; }
  body { font: 16px/1.45 system-ui, sans-serif; margin: 1rem auto; padding: 0 1rem; max-width: 72rem; color: var(--ink); background: var(--paper); }
  h2 { margin-top: 2.5rem; border-top: 2px solid #333; padding-top: 0.75rem; }
  h3 { margin: 1.75rem 0 0.25rem; }
  p.m, table { font-size: 0.9rem; }
  table { border-collapse: collapse; } td, th { padding: 0.25rem 0.9rem 0.25rem 0; text-align: left; border-bottom: 1px solid var(--faint); vertical-align: top; }
  .grips { display: flex; flex-wrap: wrap; gap: 0.9rem 1.1rem; }
  .pairs { display: flex; flex-direction: column; gap: 0.6rem; }
  .pair { display: flex; flex-wrap: wrap; gap: 0.4rem 1.6rem; border-bottom: 1px solid var(--faint); padding-bottom: 0.5rem; }
  .pair small { color: #888; display: block; }
  figure { margin: 0; } figcaption { font-size: 0.95rem; } code { font-size: 0.8rem; color: #666; }
  .says { font-size: 0.8rem; } .over { font-size: 0.75rem; color: #a35a00; }
  .root { color: var(--root); fill: var(--root); } .third { color: var(--third); fill: var(--third); }
  .fifth { color: var(--fifth); fill: var(--fifth); } .seventh { color: var(--seventh); fill: var(--seventh); }
  .says span { font-weight: 600; }
  svg { display: block; margin: 0.15rem 0; }
  .window { fill: var(--shade); } .fret { stroke: var(--line); stroke-width: 1; }
  .string { stroke: var(--ink); stroke-width: 1; } .string.low { stroke: var(--faint); }
  .number { font-size: 9px; fill: #888; text-anchor: middle; } .number.inlay { font-weight: 700; }
  .silent { font-size: 12px; fill: #888; text-anchor: middle; }
  .finger { font-size: 10px; font-weight: 700; fill: #fff; text-anchor: middle; }
  .held { fill: none; stroke: var(--ink); stroke-width: 1.5; }
  .rootmark { fill: var(--paper); stroke: var(--root); stroke-width: 2; }
  .key span { font-weight: 600; margin-right: 0.9rem; }
  .shots { display: flex; flex-wrap: wrap; gap: 1rem; } .shots figure { max-width: 22rem; } .shots img { max-width: 100%; border: 1px solid var(--faint); }
  .shots figure.wide { max-width: 100%; }
  @media (prefers-color-scheme: dark) {
    :root { --root: #e0606b; --third: #4a9fc8; --fifth: #6aa854; --seventh: #a57bd0; --line: #666; --faint: #3a3a3a; --shade: #2a2619; --ink: #ddd; --paper: #111; }
    h2 { border-color: #aaa; } code { color: #999; } .over { color: #d99a4a; }
  }
</style>`;

const KEY = `<p class="key">How to read a board: the high E string is on top, as in tab, and the two grey strings
are the ones left alone. The shaded frets are the window the hand was told to stay in. A dot's
number is the finger; its colour is the note's job:
<span class="root">root</span><span class="third">3rd (or a sus chord's 4th or 2nd)</span><span class="fifth">5th</span><span class="seventh">7th (or 6th)</span>
A ring round a dot is a note kept from the grip before, on its string and fret. An × is a string
inside the grip that is not played.`;

const pageBefore = `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The neck: grips on the top four strings</title>
${style}
<h1>The neck: grips on the top four strings</h1>
<p>Each chord of a chart as a grip on the D, G, B and E strings, the low two left to the bass:
triads as closed triads, seventh chords as the triad on their 3rd, with the root marked on the
6th or 5th string (a hollow diamond, not played).</p>
${KEY} A hollow diamond on a grey string is the chord's root there, nearest the hand: the bass's note, not played.</p>

<h2>What was measured over the whole library</h2>
<table>
<tr><th>The hand in</th><th>Triads that leave the window</th><th>Shells that leave it</th><th>Of those, by more than a fret</th></tr>
${(
  [
    [1, 6],
    [2, 7],
    [5, 10],
    [7, 12],
  ] as const
)
  .map((window) => library(window))
  .join("\n")}
</table>
<p class="m">A triad has six shapes and always has one inside six frets. No open string is used:
every shape is one that moves.</p>

${CHARTS.map((name) => `<h2>${name}</h2>\n${WINDOWS.map((window) => section(name, window)).join("\n")}`).join("\n")}
`;

const TABLE_WINDOWS: readonly FretWindow[] = [
  [1, 6],
  [2, 7],
  [5, 10],
  [7, 12],
];

const pageRootless = (old: Voicer): string => `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The neck without the root</title>
${style}
<h1>The neck: seventh chords without the root (#2381)</h1>
<p>Your words, playing blues with the neck showing: "i'm regretting slightly the idea that the root
needs to stay on bottom. that's not how the pros play it, and that's not how we should teach it.
my mistake. perhaps illustrating the roots on the lower strings somehow?"</p>
<p>Now a seventh or sixth chord plays the triad that sits on its 3rd: its 3rd, 5th and 7th (a 6th in
the 7th's place, a sus chord's 4th in the 3rd's), closed, on D-G-B or G-B-E, in three inversions,
and no root. C△7 is an E minor triad, C7 an E diminished, Cm7 an E♭ major, Cm7♭5 an E♭ minor.
The four-string m7♭5 and dim7 grips are gone: the ♭5 is one of the three notes. Triads and power
chords are as they were. Every grip, triads too, marks its chord's root on the 6th or 5th string,
the one nearest the frets the hand holds: a hollow diamond in the root's colour, not played.</p>
<p><b>Two questions:</b></p>
<ol>
<li>Should a triad's grip carry the root's mark too, or only a seventh chord's? (Now every grip has it.)</li>
<li>On the app's board, is the hollow diamond on the grey string told apart from a dot to finger and from the ghost of the next grip? (Pictures at the end.)</li>
</ol>
${KEY} A hollow diamond on a grey string is the chord's root there, nearest the hand: the bass's note,
not played. "Before" is the engine on main (root, 3rd and 7th with the root on the D or G string);
"after" is this branch.</p>

<h2>What was measured over the whole library</h2>
<p class="m">${LIBRARY_FILES.length} charts, each chord change once, the hand in each window. The hand's moves are the
first finger's fret from one change to the next, added up. A shape of the hand is its frets above
its lowest, wherever on the neck: a song "asks for" each different one it has.</p>
<table>
<tr><th>The hand in</th><th></th><th>Frets the hand moves, all songs</th><th>Changes of 3 frets or more</th><th>Shells a fret past the window, and further, of all shells</th><th>Shapes a song asks for, on average</th></tr>
${TABLE_WINDOWS.map((window) => beforeAfter(old, window)).join("\n")}
</table>
<p class="m">How far the root's mark is from the frets the hand holds (after), over the same chords:</p>
<table>
<tr><th>The hand in</th><th>inside them</th><th>1 fret</th><th>2</th><th>3</th><th>4 or more</th><th>6th string / 5th</th></tr>
${TABLE_WINDOWS.map((window) => marksAway(window)).join("\n")}
</table>
<p class="m">The 6th string has the root at some fret and the 5th string seven frets above it or five below,
so the nearest is never more than three frets from the hand, but at the ends of the neck: with no
open string and nothing past fret 15, a hand at frets 1 to 3 or 13 to 15 can be four from the
nearest (an E chord low, a D♭ or D high), and five where it is lowest (an E with a raised 5th at
frets 1 and 2, which no chart of the library has).</p>

${CHARTS.map((name) => `<h2>${name}</h2>\n${WINDOWS.map((window) => sideBySide(name, window, old)).join("\n")}`).join("\n")}

<h2>The board in the app</h2>
<div class="shots">${PICTURES.filter(({ file }) => existsSync(`${out}/${file}`))
  .map(
    ({ file, says }) =>
      `<figure${file.includes("desk") ? ' class="wide"' : ""}><img src="${file}" alt="${says}"><figcaption>${says}</figcaption></figure>`,
  )
  .join("\n")}</div>
`;

mkdirSync(out, { recursive: true });
writeFileSync(`${out}/index.html`, before ? pageRootless(before) : pageBefore);
console.log(`wrote ${out}/index.html`);
