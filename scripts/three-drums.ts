// The page for an ear on the drums in three (#2342, the first seat): reggae's waltz on
// the fit and on the part made from its 4/4 one, which has its drop again. In the other
// eight styles the made drums in three are the fit's stroke for stroke, so there is
// nothing of theirs to hear.
//
//   node scripts/three-drums.ts before   with the drums in three still on the fit (3/4 in the
//                                         drums' list in `style/cut.ts`): the "before" clips
//                                         and what was measured, kept in before.json
//   node scripts/three-drums.ts [text=1] with the made part: the "after" clips and the page
//
// `text=1` writes the page without rendering audio (clips already there are kept).
// Each clip is the top of one take through the real sampler and mixer. Beside each, of
// the very take the clip is cut from: how many of the bars the drums play have a kick on
// the drop (beat 2), and the drums' strikes a pulse.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { TakeOptions } from "../packages/engine/src/index.ts";
import {
  fits,
  METER_MEASURES,
  PPQ,
  parse,
  parseMeter,
  render,
  secondsAt,
  toMidi,
} from "../packages/engine/src/index.ts";
import { STYLES } from "../packages/styles/src/index.ts";
import { renderAudio } from "./render-audio.ts";

const out = "out/three-drums";
mkdirSync(out, { recursive: true });
const before = process.argv.includes("before");
const textOnly = process.argv.includes("text=1");
const phase = before ? "before" : "after";
const THREE = parseMeter("3/4")!;
const style = STYLES.find((one) => one.id === "reggae")!;

interface Take {
  readonly id: string;
  readonly chart: string;
  readonly heading: string;
  /** The level the band is held at, where it is not left to the jam's arc. */
  readonly energy?: number;
}

const TAKES: readonly Take[] = [
  {
    id: "three-chord",
    chart: "library/reggae-three-chord-d.chart",
    heading: "Reggae's three-chord song read into 3/4, as the picker does it",
  },
  {
    id: "folk-waltz",
    chart: "library/acoustic-waltz-c.chart",
    heading: "The folk waltz, a chart written in 3/4, played as reggae",
  },
  {
    id: "three-chord-hot",
    chart: "library/reggae-three-chord-d.chart",
    heading: "The three-chord song in 3/4 again, held hot: the snare has the drop",
    energy: 0.85,
  },
];

const CLIPS = [
  ["band", "The band"],
  ["rhythm", "Drums and bass"],
] as const;

type Read = Record<string, string>;
interface Kept {
  readonly [id: string]: { readonly midi: string; readonly take: Read };
}

const OPTIONS: TakeOptions = { mode: "jam", passes: 2, seed: 1 };

function played(take: Take) {
  const text = readFileSync(take.chart, "utf8");
  if (!fits(parse(text).chart, THREE).ok) throw new Error(`${take.chart} does not read in 3/4`);
  return render(text, style, {
    ...OPTIONS,
    meter: THREE,
    ...(take.energy === undefined ? {} : { energy: take.energy }),
  });
}

function measured(take: Take): Read {
  const one = played(take);
  const drums = one.events.filter((event) => event.kind === "note" && event.seat === "drums");
  let [bars, dropped] = [0, 0];
  for (const bar of one.plan.bars) {
    if (bar.kind !== "music" || bar.ending || bar.seats.drums === null) continue;
    bars++;
    const drop = bar.start + PPQ;
    const on = (voice: string) =>
      drums.some((note) => note.tick === drop && "voice" in note && note.voice === voice);
    if (on("kick") || on("snare")) dropped++;
  }
  const strikes = METER_MEASURES.find((measure) => measure.id === "drums.strikes-a-pulse")!;
  return {
    "bars with the drop on beat 2 (a kick, or hot the snare)": `${dropped} of ${bars}`,
    "drums.strikes-a-pulse": strikes.of(one, style)?.value.toFixed(2) ?? "not measured",
  };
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
  // The clip: the first pass and two bars of the second.
  const music = one.plan.bars.filter((bar) => bar.kind === "music");
  const pass = music.filter((bar) => bar.pass === music[0]!.pass).length;
  const stop = music[Math.min(music.length - 1, pass + 2)]!;
  const seconds = Math.min(60, secondsAt(one.plan, stop.start));
  for (const [who] of CLIPS) {
    if (textOnly) continue;
    const file = `${take.id}-${who}-${phase}`;
    const { path } = await renderAudio(`three-drums-${file}`, {
      chartAt: `/${take.chart}`,
      style: style.id,
      seed: "1",
      passes: "2",
      meter: "3/4",
      ...(take.energy === undefined ? {} : { energy: String(take.energy) }),
      ...(who === "rhythm" ? { only: "drums,bass" } : {}),
    });
    mp3(path, seconds, file);
    console.log(`${file}.mp3 (${seconds.toFixed(0)} s)`);
  }
  kept[take.id] = {
    midi: createHash("sha256")
      .update(toMidi(one.plan, one.events, style))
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
  throw new Error(`${out}/before.json is not there: run "before" with the drums on the fit`);
const was = JSON.parse(readFileSync(`${out}/before.json`, "utf8")) as Kept;

const audio = (file: string, says: string) => {
  const missing = existsSync(`${out}/${file}.mp3`) ? "" : " <small>(not rendered)</small>";
  return `<td><small>${says}</small>${missing}<br><audio controls preload="none" src="${file}.mp3"></audio></td>`;
};

const rows: string[] = [];
for (const take of TAKES) {
  const [then, now] = [was[take.id]!, kept[take.id]!];
  const one = played(take);
  const lines = Object.keys(now.take)
    .map((id) => `${id}: ${then.take[id]} on the fit, <b>${now.take[id]}</b> made`)
    .join("<br>");
  rows.push(
    `<h3>${take.heading} <small>(${style.name}, 3/4, ${one.plan.tempo} bpm, seed 1)</small></h3>`,
    then.midi === now.midi ? "<p><b>This take did not change.</b></p>" : "",
    ...CLIPS.map(
      ([who, says]) =>
        `<table><tr>${audio(`${take.id}-${who}-before`, `${says}, on the fit`)}${audio(`${take.id}-${who}-after`, `${says}, made`)}${who === "band" ? `<td class="m">${lines}</td>` : "<td></td>"}</tr></table>`,
    ),
  );
}

const page = `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The drums in three: reggae's drop</title>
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
<h1>The drums in three: reggae's drop</h1>
<p>For issue #2342, the first seat of four: in 3/4 the drummer now plays a part made from
its style's 4/4 one, where it played that part fitted to the bar.</p>
<p><b>Eight styles of nine do not change.</b> Over the library's three charts in 3/4, four
seeds and four passes each, the made drums are the fit's stroke for stroke in blues, funk,
jazz, rock, disco, neo-soul, acoustic and country: 8,192 bars, none different. The jazz
waltz you passed (<code>jazz-waltz-f.mid</code>) is the same file, byte for byte.</p>
<p><b>Reggae changes, in nearly every bar</b>, at every level. Its one drop is written on
beat 3 of four, the beat a bar of three leaves out, so on the fit it was gone: quiet and at
the working level only the hat was left, and hot the kick on the One with no snare. The made
part loses nothing whole: the drop plays on beat 2, the second beat, which is where reggae's
own rule puts it in a bar with one strong beat (it is the second pulse in 6/8). Quiet and at
the working level that is the kick and the cross-stick. Hot it is the snare alone, with the
kick on the One: the kick's own stroke on the drop goes with the beat three leaves out. The
bass, the chords and the soloist are as they were.</p>
<p><b>What this page asks you:</b></p>
<ol>
<li>Reggae in three with its drop on beat 2: is that the waltz it should play? The notes
name two other ways: on beat 3, or on both 2 and 3.</li>
<li>Hot, is the snare on 2 with the kick on the One enough of a drop?</li>
</ol>
<h2>The takes</h2>
<p>Three takes, each the first pass and two bars of the second, seed 1: the band, then drums
and bass alone, on the fit and made.</p>
${rows.join("\n")}
`;
writeFileSync(`${out}/index.html`, page);
console.log(`${out}/index.html`);
