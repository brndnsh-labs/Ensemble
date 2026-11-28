// The page for an ear on the chords in three (#2342, the third seat): seven styles' chord
// seat on the fit (its plain rhythm: a pad, or a strike on every beat) and as it plays
// now: the book made from its 4/4 one, and in neo-soul the three it wrote. Jazz and
// country had written theirs and do not change.
//
//   node scripts/three-chords.ts before   with the engine and styles as they were before this
//                                          seat (`git checkout origin/main -- packages`, and
//                                          back after): the "before" clips, kept in before.json
//   node scripts/three-chords.ts [text=1] as it plays now: the "after" clips and the page
//
// `text=1` writes the page without rendering audio (clips already there are kept).
// Each clip is the top of one take through the real sampler and mixer. Beside each, of
// the very take the clip is cut from: how many of its bars of chords are the bar at that
// place a pass before, and the seat's strikes a pulse, each beside the same chart in 4/4.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { TakeOptions } from "../packages/engine/src/index.ts";
import {
  fits,
  METER_MEASURES,
  parse,
  parseMeter,
  render,
  secondsAt,
  toMidi,
} from "../packages/engine/src/index.ts";
import { STYLES } from "../packages/styles/src/index.ts";
import { renderAudio } from "./render-audio.ts";

const out = "out/three-chords";
mkdirSync(out, { recursive: true });
const before = process.argv.includes("before");
const textOnly = process.argv.includes("text=1");
const phase = before ? "before" : "after";
const THREE = parseMeter("3/4")!;
const FOUR = parseMeter("4/4")!;
const styleOf = (id: string) => STYLES.find((one) => one.id === id)!;

interface Take {
  readonly id: string;
  readonly chart: string;
  readonly heading: string;
  /** Chords and bass alone too. */
  readonly rhythm?: boolean;
}

/** A take a style, its id the style's. */
const TAKES: readonly Take[] = [
  {
    id: "neosoul",
    chart: "library/neosoul-four-chord-d.chart",
    heading: "Neo-soul: its four-chord song read into 3/4",
    rhythm: true,
  },
  {
    id: "acoustic",
    chart: "library/acoustic-waltz-c.chart",
    heading: "Acoustic: its own folk waltz",
    rhythm: true,
  },
  {
    id: "blues",
    chart: "library/blues-12-bar-a.chart",
    heading: "The blues: the twelve-bar read into 3/4",
    rhythm: true,
  },
  {
    id: "funk",
    chart: "library/funk-one-chord-e.chart",
    heading: "Funk: its one-chord vamp read into 3/4",
  },
  {
    id: "rock",
    chart: "library/rock-three-chord-e.chart",
    heading: "Rock: the three-chord song read into 3/4",
  },
  {
    id: "disco",
    chart: "library/disco-four-chord-c.chart",
    heading: "Disco: its four-chord song read into 3/4",
  },
  {
    id: "reggae",
    chart: "library/reggae-three-chord-d.chart",
    heading: "Reggae: the three-chord song read into 3/4",
  },
];

const CLIPS = [
  ["band", "The band"],
  ["rhythm", "Chords and bass"],
] as const;

const MEASURES = ["chords.bar-of-a-pass-before", "chords.strikes-a-pulse"] as const;

type Read = Record<string, string>;
interface Kept {
  readonly [id: string]: { readonly midi: string; readonly take: Read };
}

const OPTIONS: TakeOptions = { mode: "jam", passes: 2, seed: 1 };

/** The take in three, or in 4/4 with `written`. */
function played(take: Take, written = false) {
  const text = readFileSync(take.chart, "utf8");
  if (!fits(parse(text).chart, THREE).ok) throw new Error(`${take.chart} does not read in 3/4`);
  return render(text, styleOf(take.id), { ...OPTIONS, meter: written ? FOUR : THREE });
}

function measured(take: Take, written = false): Read {
  const one = played(take, written);
  const read: Read = {};
  for (const id of MEASURES) {
    const value = METER_MEASURES.find((measure) => measure.id === id)!.of(one, styleOf(take.id));
    read[id] =
      value === null || value === undefined
        ? "not measured"
        : id.endsWith("before")
          ? `${Math.round(value.value * 100)}%`
          : value.value.toFixed(2);
  }
  return read;
}

function mp3(wav: string, seconds: number, name: string): void {
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-y",
    "-i",
    wav,
    "-t",
    String(seconds),
    "-af",
    `afade=t=out:st=${Math.max(0, seconds - 1)}:d=1`,
    "-codec:a",
    "libmp3lame",
    "-q:a",
    "3",
    `${out}/${name}.mp3`,
  ]);
}

const kept: Record<string, Kept[string]> = {};
for (const take of TAKES) {
  const one = played(take);
  // The clip: the first pass and two bars of the second, 45 seconds at most.
  const music = one.plan.bars.filter((bar) => bar.kind === "music");
  const pass = music.filter((bar) => bar.pass === music[0]!.pass).length;
  const stop = music[Math.min(music.length - 1, pass + 2)]!;
  const seconds = Math.min(45, secondsAt(one.plan, stop.start));
  for (const [who] of CLIPS) {
    if (textOnly || (who === "rhythm" && !take.rhythm)) continue;
    const file = `${take.id}-${who}-${phase}`;
    const { path } = await renderAudio(`three-chords-${file}`, {
      chartAt: `/${take.chart}`,
      style: take.id,
      seed: "1",
      passes: "2",
      meter: "3/4",
      ...(who === "rhythm" ? { only: "chords,bass" } : {}),
    });
    mp3(path, seconds, file);
    console.log(`${file}.mp3 (${seconds.toFixed(0)} s)`);
  }
  kept[take.id] = {
    midi: createHash("sha256")
      .update(toMidi(one.plan, one.events, styleOf(take.id)))
      .digest("hex"),
    take: measured(take),
  };
}

if (before) {
  writeFileSync(`${out}/before.json`, `${JSON.stringify(kept, null, 2)}\n`);
  console.log(`${out}/before.json`);
  process.exit(0);
}

if (!existsSync(`${out}/before.json`))
  throw new Error(`${out}/before.json is not there: run "before" with the chords on the fit`);
const was = JSON.parse(readFileSync(`${out}/before.json`, "utf8")) as Kept;

const audio = (file: string, says: string) => {
  const missing = existsSync(`${out}/${file}.mp3`) ? "" : " <small>(not rendered)</small>";
  return `<td><small>${says}</small>${missing}<br><audio controls preload="none" src="${file}.mp3"></audio></td>`;
};

const rows: string[] = [];
for (const take of TAKES) {
  const [then, now] = [was[take.id]!, kept[take.id]!];
  const one = played(take);
  const four = measured(take, true);
  const lines = Object.keys(now.take)
    .map(
      (id) => `${id}: ${then.take[id]} on the fit, <b>${now.take[id]}</b> now; ${four[id]} in 4/4`,
    )
    .join("<br>");
  rows.push(
    `<h3>${take.heading} <small>(${styleOf(take.id).name}, 3/4, ${one.plan.tempo} bpm, seed 1)</small></h3>`,
    then.midi === now.midi ? "<p><b>This take did not change.</b></p>" : "",
    ...CLIPS.filter(([who]) => who === "band" || take.rhythm).map(
      ([who, says]) =>
        `<table><tr>${audio(`${take.id}-${who}-before`, `${says}, on the fit`)}${audio(`${take.id}-${who}-after`, `${says}, now`)}${who === "band" ? `<td class="m">${lines}</td>` : "<td></td>"}</tr></table>`,
    ),
  );
}

const page = `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The chords in three</title>
<style>
  body { font: 16px/1.45 system-ui, sans-serif; margin: 1rem auto; padding: 0 1rem; max-width: 72rem; }
  table { border-collapse: collapse; width: 100%; margin-bottom: 0.75rem; }
  td, th { padding: 0.4rem 0.5rem; border-bottom: 1px solid #ccc; text-align: left; vertical-align: top; width: 33%; }
  td.m { font-size: 0.85rem; }
  audio { width: 15rem; max-width: 100%; }
  small { font-weight: normal; color: #666; }
  h2 { margin-top: 2.5rem; border-top: 2px solid #333; padding-top: 0.75rem; }
  h3 { margin-top: 1.75rem; }
  @media (prefers-color-scheme: dark) {
    body { background: #111; color: #ddd; } small { color: #999; }
    td, th { border-color: #444; } h2 { border-color: #aaa; }
  }
</style>
<h1>The chords in three</h1>
<p>For issue #2342, the third seat of four: in 3/4 the chord seat plays its style's own
comping, where it played a pad or struck every beat.</p>
<p><b>Jazz and country do not change</b>: they had written their three. Nothing outside 3/4
moves in any style, and no seat but the chords moves in three.</p>
<p><b>Seven change.</b> Six play the comping made from their 4/4 book, cut to the bar;
neo-soul wrote its three, since the cut left its Rhodes with bars of nothing struck.</p>
<ul>
<li><b>Neo-soul</b>, the fault you named on the fit (a block chord on every beat of three):
one chord laid in and held, never struck on every beat. Like the blues it is busier by the
beat than in four (0.75 strikes a beat at the working level against 0.57).</li>
<li><b>Acoustic</b>, in its own meter: the guitar is finger-picked in eighths when quiet and
in some sections at the working level, where it strummed every beat; hot it strums 1, 2-and,
3-and. Its three strum lines come out one pattern in three, and two of its picked patterns
another, so it has three working figures where four has six. Its scorecard moved on six chord
measures, all inside tolerance and inside what you have passed.</li>
<li><b>The blues</b>: a pad and a re-strike quiet, stabs on 2 and 3 at the working level, the
pump on every beat hot. The same strikes as a bar of four in a shorter bar, so it is busier
by the beat: under a hot soloist 2.01 strikes a bar here against 2.07 in four (0.67 a beat
against 0.52).</li>
<li><b>Funk</b>: its lines with their scratches. The cut leaves out four's third beat, the
scratchiest, so the scratches are 31% of its strokes at the working level against 40% in
four (its notes ask 30% to 80%), and the chord sits within a fourth over the bass a little
more often (5% of strikes against 3%; the measure asks 5% at most, and 2 takes of 6 are over
it).</li>
<li><b>Rock</b>: one held chord quiet, a chord a beat at the working level (as before),
eighths hot. <b>Disco</b>: the chop on every "and". <b>Reggae</b>: the chop on 2 and 3, as
before, below the hot level; hot, every eighth but the One.</li>
</ul>
<p><b>What this page asks you:</b></p>
<ol>
<li>Is each style's comping in three its own now, and is any of the seven wrong?</li>
<li>Acoustic's waltz, picked where it was strummed: keep it, or should a folk waltz strum?</li>
</ol>
<h2>The takes</h2>
<p>Seven takes, one a style, each the first pass and two bars of the second (45 seconds at
most), seed 1, at the level the jam itself takes: the band on the fit and now, and for
neo-soul, acoustic and the blues the chords and bass alone as well.</p>
${rows.join("\n")}
`;
writeFileSync(`${out}/index.html`, page);
console.log(`${out}/index.html`);
