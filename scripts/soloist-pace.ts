// The page for an ear on the soloist's pace in a meter no style has written (#2346):
// the same takes before and after the soloist was asked for the same pace as in 4/4.
//
//   node scripts/soloist-pace.ts before   with the measure in the tree and the change not yet
//                                          (`solo.notes-a-second` is read here): the "before"
//                                          clips and what was measured, kept in before.json
//   node scripts/soloist-pace.ts [text=1] after it: the "after" clips and the page
//
// `text=1` writes the page without rendering audio (clips already there are kept).
// Each clip is the top of one take with the soloist from the top, through the real
// sampler and mixer. Beside each, of the very take the clip is cut from: the soloist's
// notes a second and its bars of one note, and the same chart and seed in 4/4. Above
// them, each style over 48 takes of its own charts (`ensemble score --meter`).

import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { TakeOptions } from "../packages/engine/src/index.ts";
import {
  METER_MEASURES,
  meterName,
  parseMeterChoice,
  render,
  secondsAt,
  toMidi,
} from "../packages/engine/src/index.ts";
import { STYLES } from "../packages/styles/src/index.ts";
import { renderAudio } from "./render-audio.ts";

const out = "out/soloist-pace";
mkdirSync(out, { recursive: true });
const before = process.argv.includes("before");
const textOnly = process.argv.includes("text=1");
const phase = before ? "before" : "after";

interface Take {
  readonly id: string;
  readonly style: string;
  readonly chart: string;
  readonly meter: string;
  readonly heading: string;
  /** The seed, where it is not 1, and why the take is on the page. */
  readonly seed?: number;
  readonly says?: string;
}

const TAKES: readonly Take[] = [
  {
    id: "rock-7-8",
    style: "rock",
    chart: "library/rock-four-chord-g.chart",
    meter: "7/8",
    heading: "Rock's four-chord song in 7/8 (2+2+3)",
  },
  {
    id: "funk-7-8",
    style: "funk",
    chart: "library/funk-one-chord-e.chart",
    meter: "7/8",
    heading: "Funk's one chord in 7/8 (2+2+3)",
  },
  {
    id: "acoustic-7-8",
    style: "acoustic",
    chart: "library/acoustic-canon-d.chart",
    meter: "7/8 (3+2+2)",
    heading: "Acoustic's canon in 7/8 (3+2+2)",
  },
  {
    id: "country-7-8",
    style: "country",
    chart: "library/country-ballad-g.chart",
    meter: "7/8 (2+3+2)",
    heading: "Country's ballad in 7/8 (2+3+2)",
  },
  {
    id: "country-5-4",
    style: "country",
    chart: "library/country-two-seven-a.chart",
    meter: "5/4",
    seed: 30,
    heading: "Country's two-seven in 5/4 (3+2), a take picked for what the change costs",
    says: "Picked, not typical: of country's takes in 5/4 this is among those with the most bars of one note after the change (the review found it). Read over four passes, this chart and seed had seven phrases in a row that were a busy bar and then one held note.",
  },
  {
    id: "jazz-5-4",
    style: "jazz",
    chart: "library/jazz-two-five-one-c.chart",
    meter: "5/4",
    heading: "A two-five-one read into 5/4 (3+2) as jazz",
  },
];

/** The soloist's measures a page shows, in the order it shows them. */
const SHOWN = ["solo.notes-a-second", "solo.bars-of-one-note"] as const;
type Read = Record<string, string>;

interface Kept {
  /** By take id: the take's MIDI file as a hash, its measures, and its style's over 48 takes. */
  readonly [id: string]: { readonly midi: string; readonly take: Read; readonly style: Read };
}

const styleOf = (take: Take) => STYLES.find((one) => one.id === take.style)!;
const OPTIONS: TakeOptions = { mode: "jam", passes: 2, solo: true, soloFromTop: true, seed: 1 };

/** The take a clip is cut from: the chart in the meter, or in its own 4/4. */
function played(take: Take, inMeter: boolean) {
  const text = readFileSync(take.chart, "utf8");
  return render(text, styleOf(take), {
    ...OPTIONS,
    seed: take.seed ?? 1,
    ...(inMeter ? { meter: parseMeterChoice(take.meter)! } : {}),
  });
}

function measured(take: Take, inMeter: boolean): Read {
  const one = played(take, inMeter);
  const read: Read = {};
  for (const measure of METER_MEASURES) {
    if (!SHOWN.includes(measure.id as (typeof SHOWN)[number])) continue;
    const value = measure.of(one, styleOf(take))?.value;
    read[measure.id] =
      value === undefined
        ? "not measured"
        : measure.unit === "share"
          ? `${Math.round(value * 100)}%`
          : value.toFixed(2);
  }
  return read;
}

/**
 * A style's soloist over its own charts played in the meter, as `ensemble score --meter`
 * prints it: 48 takes, or 200 where 48 hold none with a soloist (jazz, which has the most charts).
 */
function ofStyle(take: Take): Read {
  for (const seeds of ["48", "200"]) {
    const run = spawnSync(
      "node",
      [
        "packages/cli/src/main.ts",
        "score",
        "--style",
        take.style,
        "--meter",
        take.meter,
        "--seeds",
        seeds,
      ],
      { encoding: "utf8", maxBuffer: 1 << 26 },
    );
    const read: Read = {};
    for (const id of SHOWN) {
      const line = run.stdout.split("\n").find((one) => one.trim().startsWith(`${id}:`));
      if (line) read[id] = line.trim().slice(id.length + 2);
    }
    if (SHOWN.every((id) => id in read)) return { ...read, takes: seeds };
  }
  return Object.fromEntries(SHOWN.map((id) => [id, "not measured"]));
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
const clipOf = (take: Take, which: string) => `${take.id}-${which}`;
for (const take of TAKES) {
  const one = played(take, true);
  // The clip: the first pass and two bars of the second.
  const music = one.plan.bars.filter((bar) => bar.kind === "music");
  const pass = music.filter((bar) => bar.pass === music[0]!.pass).length;
  const stop = music[Math.min(music.length - 1, pass + 2)]!;
  const seconds = Math.min(75, secondsAt(one.plan, stop.start));
  if (!textOnly) {
    const { path } = await renderAudio(`soloist-pace-${clipOf(take, phase)}`, {
      chartAt: `/${take.chart}`,
      style: take.style,
      seed: String(take.seed ?? 1),
      passes: "2",
      meter: take.meter,
      solo: styleOf(take).solo.instrument,
      fromtop: "1",
    });
    mp3(path, seconds, clipOf(take, phase));
    console.log(`${clipOf(take, phase)}.mp3 (${seconds.toFixed(0)} s)`);
  }
  kept[take.id] = {
    midi: createHash("sha256")
      .update(toMidi(one.plan, one.events, styleOf(take)))
      .digest("hex"),
    take: measured(take, true),
    style: ofStyle(take),
  };
}

if (before) {
  writeFileSync(`${out}/before.json`, `${JSON.stringify(kept, null, 2)}\n`);
  console.log(`${out}/before.json`);
  process.exit(0);
}

if (!existsSync(`${out}/before.json`))
  throw new Error(`${out}/before.json is not there: run "before" on the commit before the change`);
const was = JSON.parse(readFileSync(`${out}/before.json`, "utf8")) as Kept;

const audio = (take: Take, which: string, says: string) => {
  const file = `${clipOf(take, which)}.mp3`;
  const missing = existsSync(`${out}/${file}`) ? "" : " <small>(not rendered)</small>";
  return `<td><small>${says}</small>${missing}<br><audio controls preload="none" src="${file}"></audio></td>`;
};

const rows: string[] = [];
const table: string[] = [];
for (const take of TAKES) {
  const style = styleOf(take);
  const [then, now] = [was[take.id]!, kept[take.id]!];
  const own = measured(take, false);
  const same = then.midi === now.midi;
  const lines = SHOWN.map(
    (id) =>
      `${id}: ${then.take[id]} before, <b>${now.take[id]}</b> after <small>(${own[id]} on this chart and seed in 4/4)</small>`,
  ).join("<br>");
  const one = played(take, true);
  rows.push(
    `<h3>${take.heading} <small>(${style.name}, ${meterName(parseMeterChoice(take.meter)!)}, ${one.plan.tempo} bpm, seed ${take.seed ?? 1})</small></h3>`,
    ...(take.says ? [`<p>${take.says}</p>`] : []),
    same
      ? `<p><b>This take did not change</b>: the same MIDI file before and after, byte for byte. One clip.</p><table><tr>${audio(take, "after", "Before and after")}<td class="m">${lines}</td></tr></table>`
      : `<table><tr>${audio(take, "before", "Before")}${audio(take, "after", "After")}<td class="m">${lines}</td></tr></table>`,
  );
  table.push(
    `<tr><td>${style.name}, ${take.meter}</td>${SHOWN.map(
      (id) => `<td>${then.style[id]}</td><td><b>${now.style[id]}</b></td>`,
    ).join("")}</tr>`,
  );
}

const page = `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The soloist's pace in 5/4 and 7/8</title>
<style>
  body { font: 16px/1.45 system-ui, sans-serif; margin: 1rem auto; padding: 0 1rem; max-width: 72rem; }
  table { border-collapse: collapse; width: 100%; margin-bottom: 0.75rem; }
  td, th { padding: 0.4rem 0.5rem; border-bottom: 1px solid #ccc; text-align: left; vertical-align: top; }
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
<h1>The soloist's pace in 5/4 and 7/8</h1>
<p>For issue #2346, from your words on the last page: "might need a little more for the
soloist - i agree with the measurement that it's a bit thinner".</p>
<p><b>What was wrong.</b> The soloist is asked for so many notes in a bar of four, and a bar of
another length is asked for as many as its length makes it. In a meter no style has written
that was done twice over: a bar of 7/8 was asked for 77% of a 4/4 bar's notes, where seven
eighths (87.5%) is the same pace, and a bar of 5/4 for 156%, where five quarters (125%) is.
So the soloist was thinner than in 4/4 in 7/8, and a little busier than in 4/4 in 5/4.</p>
<p><b>What changed.</b> Two things, both in the soloist's part and nothing in the band under
it. It is asked once: in 7/8 that brings it up to its 4/4 pace. <b>In 5/4 it brings it down
to it</b>, which is the other half of the same mistake and is here for you to hear: you did
not ask for less in 5/4. And its pickups: a pickup of two beats is more than half a bar of
7/8 and was left out, so rock had one of its four pickups there and a phrase often came in
cold after a bar of one long note. Now a pickup too long for the bar keeps its last beat.</p>
<p><b>Measured, not heard.</b> Notes a second while the soloist has the lead, and the share
of its bars that are one note and no more. Each style over 48 takes of its own 4/4 charts
played in the meter (jazz over 200; <code>ensemble score --meter</code>), with the same
takes in 4/4 after "and". In 7/8 the notes a second now sit near 4/4's: a little under it
in funk, and over it in rock, whose rhythms made for 7/8 keep the notes of a 4/4 bar in a
shorter one. One take is not the forty-eight: funk's below plays fewer notes after than
before.</p>
<table>
<tr><th></th><th colspan="2">notes a second</th><th colspan="2">bars of one note</th></tr>
<tr><th></th><th>before</th><th>after</th><th>before</th><th>after</th></tr>
${table.join("\n")}
</table>
<p><b>What this page asks you:</b></p>
<ol>
<li>In 7/8, is the soloist enough now, or too much?</li>
<li>In 5/4, is it still enough? It is asked for a little less than the one you heard.</li>
</ol>
<h2>The takes</h2>
<p>${TAKES.length} takes, each the first pass and two bars of the second with the soloist
from the top. Beside each clip, what was measured of the very take it is cut from.</p>
${rows.join("\n")}
`;
writeFileSync(`${out}/index.html`, page);
console.log(`${out}/index.html`);
