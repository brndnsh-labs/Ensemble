// The page for an ear on neo-soul's Rhodes under a soloist (#2358): where it lays a strike
// out under the line, the chord before went silent; now it rings on through.
//
//   node scripts/neosoul-rings-on.ts before   with neo-soul's `chords.ts` as on main
//                                              (`git show main:...`, and back after)
//   node scripts/neosoul-rings-on.ts after    the branch
//   node scripts/neosoul-rings-on.ts page     the page, from what the two wrote
//
// Each clip is the soloist's first pass of one take through the real sampler and mixer;
// beside it, of the bars of one chord the clip plays under the soloist: how many the Rhodes
// leaves silent for half the bar or more, how long its chords sound, and how many of its
// strikes hold the very note the soloist is sounding.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { TakeOptions } from "../packages/engine/src/index.ts";
import { PPQ, parseMeter, render, secondsAt } from "../packages/engine/src/index.ts";
import { STYLES } from "../packages/styles/src/index.ts";
import { renderAudio } from "./render-audio.ts";

const out = "out/neosoul-rings-on";
mkdirSync(out, { recursive: true });
const PHASES = ["before", "after"] as const;
type Phase = (typeof PHASES)[number];
const phase = process.argv[2] as Phase | "page";
/** `text=1` measures without rendering audio; `keep=1` renders only the clips not there. */
const textOnly = process.argv.includes("text=1");
const keep = process.argv.includes("keep=1");
const neosoul = STYLES.find((one) => one.id === "neosoul")!;

interface Clip {
  readonly id: string;
  readonly label: string;
  readonly chart: string;
  readonly seed: number;
  /** What the audition page is asked, beside the chart, the style and the seed. */
  readonly query: Readonly<Record<string, string>>;
  readonly options: TakeOptions;
}

const solo = (
  seed: number,
  instrument: string,
  meter?: string,
): Pick<Clip, "seed" | "query" | "options"> => ({
  seed,
  query: { passes: "3", solo: instrument, ...(meter ? { meter } : {}) },
  options: {
    mode: "jam",
    passes: 3,
    seed,
    solo: true,
    soloInstrument: instrument,
    ...(meter ? { meter: parseMeter(meter)! } : {}),
  },
});

const CLIPS: readonly Clip[] = [
  {
    id: "song",
    label: "4/4, the song in B-flat under an alto sax",
    chart: "library/neosoul-song-bb.chart",
    ...solo(2, "alto-sax"),
  },
  {
    id: "guitar",
    label: "4/4, the ballad under a clean guitar",
    chart: "library/neosoul-ballad-ab.chart",
    ...solo(3, "clean-guitar"),
  },
  {
    id: "three",
    label: "3/4, the song in B-flat under an alto sax",
    chart: "library/neosoul-song-bb.chart",
    ...solo(1, "alto-sax", "3/4"),
  },
  {
    id: "twelve",
    label: "12/8, the ballad in twelve under a clean guitar",
    chart: "library/neosoul-ballad-twelve-db.chart",
    ...solo(1, "clean-guitar"),
  },
];

type Read = Record<string, string>;

function measured(clip: Clip): { read: Read; from: number; seconds: number } {
  const one = render(readFileSync(clip.chart, "utf8"), neosoul, clip.options);
  const notes = one.events.filter((event) => event.kind === "note" && !event.slur);
  const music = one.plan.bars.filter((bar) => bar.kind === "music" && !bar.ending);
  // The clip: the soloist's first pass from a second before it, 45 seconds at most.
  const first = music.find((bar) => bar.solo !== null)!;
  const from = Math.max(0, secondsAt(one.plan, first.start) - 1);
  const pass = music.filter((bar) => bar.pass === first.pass && bar.solo !== null);
  const seconds = Math.min(45, secondsAt(one.plan, pass.at(-1)!.start + pass.at(-1)!.ticks) - from);
  const heard = pass.filter((bar) => secondsAt(one.plan, bar.start + bar.ticks) <= from + seconds);
  const line = notes.filter((note) => note.seat === "solo");
  let [bars, silent, strikes, rings, doubled] = [0, 0, 0, 0, 0];
  for (const bar of heard) {
    if (bar.spans.length !== 1 || bar.spans[0]!.chord === null) continue;
    const end = bar.start + bar.ticks;
    const own = notes.filter(
      (note) => note.seat === "chords" && note.tick >= bar.start && note.tick < end,
    );
    const ticks = [...new Set(own.map((note) => note.tick))].sort((a, b) => a - b);
    if (ticks.length === 0) continue;
    bars++;
    let hole = 0;
    ticks.forEach((tick, i) => {
      const struck = own.filter((note) => note.tick === tick);
      const ends = Math.min(
        tick + Math.max(...struck.map((note) => note.duration)),
        ticks[i + 1] ?? end,
      );
      hole = Math.max(hole, (ticks[i + 1] ?? end) - ends);
      strikes++;
      rings += ends - tick;
      // The very note the soloist is sounding, for a sixteenth or more of the chord's time.
      if (
        line.some(
          (note) =>
            struck.some((mine) => mine.pitch === note.pitch) &&
            Math.min(ends, note.tick + note.duration) - Math.max(tick, note.tick) >= PPQ / 4,
        )
      )
        doubled++;
    });
    if (hole >= bar.ticks / 2) silent++;
  }
  const unit = heard[0]!.meter.unit === 8 ? "eighths" : "beats";
  const per = unit === "eighths" ? PPQ / 2 : PPQ;
  return {
    read: {
      "bars of one chord under the soloist": `${bars}`,
      "of them, silent for half the bar or more": `${silent}`,
      [`a chord sounds, on average (${unit})`]: (rings / Math.max(1, strikes) / per).toFixed(1),
      "strikes holding the note the soloist is on": `${doubled} of ${strikes}`,
    },
    from,
    seconds,
  };
}

if (phase !== "page") {
  if (!PHASES.includes(phase)) throw new Error(`a phase: ${PHASES.join(", ")} or page`);
  const kept: Record<string, Read> = {};
  for (const clip of CLIPS) {
    const { read, from, seconds } = measured(clip);
    kept[clip.id] = read;
    const file = `${phase}-${clip.id}`;
    if (textOnly || (keep && existsSync(`${out}/${file}.mp3`))) continue;
    const { path } = await renderAudio(`neosoul-rings-on-${file}`, {
      chartAt: `/${clip.chart}`,
      style: "neosoul",
      seed: String(clip.seed),
      ...clip.query,
    });
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-y",
      "-ss",
      String(from),
      "-i",
      path,
      "-t",
      String(seconds),
      "-af",
      `afade=t=in:st=0:d=0.5,afade=t=out:st=${Math.max(0, seconds - 1)}:d=1`,
      "-codec:a",
      "libmp3lame",
      "-q:a",
      "3",
      `${out}/${file}.mp3`,
    ]);
    console.log(`${file}.mp3 (${seconds.toFixed(0)} s from ${from.toFixed(0)} s)`);
  }
  writeFileSync(`${out}/${phase}.json`, `${JSON.stringify(kept, null, 2)}\n`);
  process.exit(0);
}

const was = Object.fromEntries(
  PHASES.map((one) => {
    if (!existsSync(`${out}/${one}.json`)) throw new Error(`run "${one}" first`);
    return [one, JSON.parse(readFileSync(`${out}/${one}.json`, "utf8")) as Record<string, Read>];
  }),
) as Record<Phase, Record<string, Read>>;

const cell = (label: string, one: Phase, id: string) =>
  `<tr><td><b>${label}</b><br><audio controls preload="none" src="${one}-${id}.mp3"></audio></td><td class="m">${Object.entries(
    was[one][id] ?? {},
  )
    .map(([measure, value]) => `${measure}: <b>${value}</b>`)
    .join("<br>")}</td></tr>`;

const page = `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Neo-soul: the Rhodes under a soloist</title>
<style>
  body { font: 16px/1.45 system-ui, sans-serif; margin: 1rem auto; padding: 0 1rem; max-width: 60rem; }
  table { border-collapse: collapse; width: 100%; margin-bottom: 0.75rem; }
  td { padding: 0.5rem; border-bottom: 1px solid #ccc; text-align: left; vertical-align: top; width: 50%; }
  td.m { font-size: 0.85rem; }
  audio { width: 18rem; max-width: 100%; }
  small { font-weight: normal; color: #666; }
  h2 { margin-top: 2.5rem; border-top: 2px solid #333; padding-top: 0.75rem; }
  @media (prefers-color-scheme: dark) {
    body { background: #111; color: #ddd; } small { color: #999; }
    td { border-color: #444; } h2 { border-color: #aaa; }
  }
</style>
<h1>Neo-soul: the Rhodes under a soloist</h1>
<p>For issue #2358. Under a soloist the Rhodes leaves out a strike that would come down
on top of a note of the line. Until now the chord before it stopped where it was written
to, so the Rhodes struck on 1 and then went silent for most of the bar. On the branch that
chord rings on through the strike left out. It strikes where it did; only how long chords
sound differs, and here and there a voicing, since a chord that rings longer is voiced
against more of the line. Nothing here is merged.</p>
<p><b>What this page asks you:</b></p>
<ol>
<li>Under the soloist, is the Rhodes better ringing on than going silent?</li>
<li>Does the longer chord ever crowd the soloist?</li>
</ol>
${CLIPS.map(
  (clip) => `<h2>${clip.label} <small>(seed ${clip.seed})</small></h2>
<table>
${cell("Before (main)", "before", clip.id)}
${cell("After (the branch)", "after", clip.id)}
</table>`,
).join("\n")}
<p><small>Each clip is the soloist's first pass, 45 seconds at most, and the numbers beside
it are of the bars of one chord it plays.</small></p>
`;
writeFileSync(`${out}/index.html`, page);
console.log(`${out}/index.html`);
