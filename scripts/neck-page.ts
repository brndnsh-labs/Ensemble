// The page for the neck's grips (#2377): three library charts, each with the hand in two
// windows, every different grip drawn on the top four strings, and over each what was
// measured of the whole song. For Brandon's eye: nothing on it says a grip is a good one.
//
//   node scripts/neck-page.ts     writes out/neck/index.html

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Chord, FretWindow, Grip, NeckNote } from "../packages/engine/src/index.ts";
import {
  chordToString,
  degreeName,
  expand,
  neckGrips,
  parse,
  sameChord,
} from "../packages/engine/src/index.ts";

const out = "out/neck";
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
function outside(grip: Grip, [low, high]: FretWindow): number {
  const frets = grip.notes.map((note) => note.fret);
  return Math.max(0, low - Math.min(...frets), Math.max(...frets) - high);
}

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
}

function measure(grips: readonly Grip[], window: FretWindow): Measured {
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

/** One grip on a stretch of neck: the high E string on top, as tab is written. */
function board(grip: Grip, window: FretWindow, from: number, to: number): string {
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
  for (const note of grip.notes) {
    if (note.held) {
      parts.push(`<circle class="held" cx="${x(note.fret)}" cy="${y(note.string)}" r="10.5"/>`);
    }
    parts.push(
      `<circle class="dot ${job(note)}" cx="${x(note.fret)}" cy="${y(note.string)}" r="7.5"/>`,
      `<text class="finger" x="${x(note.fret)}" y="${y(note.string) + 4}">${note.finger}</text>`,
    );
  }
  return `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${chordToString(grip.chord)}: ${grip.tab}">${parts.join("")}</svg>`;
}

function card(grip: Grip, window: FretWindow, from: number, to: number): string {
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

function section(name: string, window: FretWindow): string {
  const chords = changes(`library/${name}.chart`);
  const grips = neckGrips(chords, window);
  const all = grips.flatMap((grip) => grip.notes.map((note) => note.fret));
  const from = Math.max(1, Math.min(window[0] - 1, ...all));
  const to = Math.max(window[1] + 1, ...all);
  const m = measure(grips, window);
  // Each different grip once, where it first comes: its rings are against the grip before it there.
  const said = (grip: Grip) => `${chordToString(grip.chord)} ${grip.tab}`;
  const first = grips.filter((grip, i) => grips.findIndex((g) => said(g) === said(grip)) === i);
  return `<h3>${name}, frets ${window[0]} to ${window[1]}</h3>
<p class="m">The song: ${grips.map((grip) => chordToString(grip.chord)).join(" ")}</p>
<p class="m">Measured: ${grips.length} chords in the order they come, ${m.changes} changes, ${first.length} different grips (each drawn once, where it first comes).
The hand moves ${m.moved} frets in all, ${m.most} at most at one change, and ${m.jumps} of the changes move it three frets or more.
${m.held} of the ${m.played} notes played after the first grip are kept from the grip before (ringed).
${m.past} of the ${grips.length} chords are played a fret past the window and ${m.far} further.</p>
<div class="grips">${first.map((grip) => card(grip, window, from, to)).join("\n")}</div>`;
}

/** The whole library with the hand in one window: how many grips leave it, by the kind of grip. */
function library(window: FretWindow): string {
  const count = { triad: [0, 0], shell: [0, 0], power: [0, 0] };
  let far = 0;
  const files = readdirSync("library").filter((file) => file.endsWith(".chart"));
  for (const file of files) {
    for (const grip of neckGrips(changes(`library/${file}`), window)) {
      const over = outside(grip, window);
      count[grip.kind][0]! += 1;
      if (over > 0) count[grip.kind][1]! += 1;
      if (over > 1) far++;
    }
  }
  return `<tr><td>frets ${window[0]} to ${window[1]}</td><td>${count.triad[1]} of ${count.triad[0]}</td><td>${count.shell[1]} of ${count.shell[0]}</td><td>${far}</td></tr>`;
}

const page = `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The neck: grips on the top four strings</title>
<style>
  :root { --root: #c8434f; --third: #2a7fa8; --fifth: #4f8a3a; --seventh: #8457b3; --line: #999; --faint: #ccc; --shade: #f1ead9; --ink: #222; }
  body { font: 16px/1.45 system-ui, sans-serif; margin: 1rem auto; padding: 0 1rem; max-width: 72rem; color: var(--ink); }
  h2 { margin-top: 2.5rem; border-top: 2px solid #333; padding-top: 0.75rem; }
  h3 { margin: 1.75rem 0 0.25rem; }
  p.m, table { font-size: 0.9rem; }
  table { border-collapse: collapse; } td, th { padding: 0.25rem 0.9rem 0.25rem 0; text-align: left; border-bottom: 1px solid var(--faint); }
  .grips { display: flex; flex-wrap: wrap; gap: 0.9rem 1.1rem; }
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
  .key span { font-weight: 600; margin-right: 0.9rem; }
  @media (prefers-color-scheme: dark) {
    :root { --root: #e0606b; --third: #4a9fc8; --fifth: #6aa854; --seventh: #a57bd0; --line: #666; --faint: #3a3a3a; --shade: #2a2619; --ink: #ddd; }
    body { background: #111; } h2 { border-color: #aaa; } code { color: #999; } .over { color: #d99a4a; }
  }
</style>
<h1>The neck: grips on the top four strings</h1>
<p>For issue #2377. Each chord of a chart as a grip on the D, G, B and E strings, the low two
left to the bass: triads as closed triads, seventh chords as their root, 3rd and 7th with the
root on the D or G string. This is the engine's part only: the grips, drawn one beside the next.
The view on the play screen is #2378 and waits on what you say here.</p>
<p><b>Two things to say:</b> whether these are grips and fingerings you would take, and anything
about how a grip is drawn that you would want different on the play screen.</p>
<p class="key">How to read a board: the high E string is on top, as in tab, and the two grey strings
are the ones left alone. The shaded frets are the window the hand was told to stay in. A dot's
number is the finger; its colour is the note's job:
<span class="root">root</span><span class="third">3rd (or a sus chord's 4th or 2nd)</span><span class="fifth">5th</span><span class="seventh">7th (or 6th)</span>
A ring round a dot is a note kept from the grip before, on its string and fret. An × is a string
inside the grip that is not played.</p>

<h2>What was measured over the whole library</h2>
<table>
<tr><th>The hand in</th><th>Triads that leave the window</th><th>Shells that leave it</th><th>Of those, by more than a fret</th></tr>
${[
  [1, 6],
  [2, 7],
  [5, 10],
  [7, 12],
]
  .map((window) => library(window as [number, number]))
  .join("\n")}
</table>
<p class="m">A triad has six shapes and always has one inside six frets. A shell with its root on
the D or G string does not: for some roots the nearest one is a fret past the window, or
more, and that is the grip shown. No open string is used: every shape is one that moves.</p>

${CHARTS.map((name) => `<h2>${name}</h2>\n${WINDOWS.map((window) => section(name, window)).join("\n")}`).join("\n")}
`;

mkdirSync(out, { recursive: true });
writeFileSync(`${out}/index.html`, page);
console.log(`wrote ${out}/index.html`);
