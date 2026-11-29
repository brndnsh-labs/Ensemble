// The page for his word on neo-soul with no lean over the barline (#2342): what he has
// not heard of it. He chose no lean on `out/neosoul-lean/` (the band alone, in three and in
// four); here it is under a soloist and in twelve, before and after, and in three the
// working re-strike both ways.
//
//   node scripts/neosoul-no-lean.ts before   with neo-soul's `chords.ts` as on main
//                                             (`git show main:...`, and back after)
//   node scripts/neosoul-no-lean.ts after    the branch
//   node scripts/neosoul-no-lean.ts kick     the branch with three's working re-strike on the
//                                             "a" of 2 (edited by hand, not built)
//   node scripts/neosoul-no-lean.ts page     the page, from what the three wrote
//
// Each clip is cut from one take through the real sampler and mixer; beside it, of the
// bars the clip plays: how many changes at a barline the Rhodes leans into, how many of
// its chords ring longer than a beat, and how many strikes land with the kick or the bass.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { TakeOptions } from "../packages/engine/src/index.ts";
import { PPQ, parseMeter, render, secondsAt } from "../packages/engine/src/index.ts";
import { STYLES } from "../packages/styles/src/index.ts";
import { renderAudio } from "./render-audio.ts";

const out = "out/neosoul-no-lean";
mkdirSync(out, { recursive: true });
const PHASES = ["before", "after", "kick"] as const;
type Phase = (typeof PHASES)[number];
const phase = process.argv[2] as Phase | "page";
/** `text=1` measures without rendering audio; `keep=1` renders only the clips not there. */
const textOnly = process.argv.includes("text=1");
const keep = process.argv.includes("keep=1");
const neosoul = STYLES.find((one) => one.id === "neosoul")!;

interface Clip {
  readonly id: string;
  readonly chart: string;
  /** What the audition page is asked, beside the chart, the style and the seed. */
  readonly query: Readonly<Record<string, string>>;
  readonly options: TakeOptions;
  /** The clip is the soloist's pass, where there is one; else the top of the take. */
  readonly solo?: boolean;
  readonly phases: readonly Phase[];
}

const CLIPS: readonly Clip[] = [
  {
    id: "solo",
    chart: "library/neosoul-four-chord-d.chart",
    query: { passes: "3", solo: "clean-guitar" },
    options: { mode: "jam", passes: 3, seed: 1, solo: true, soloInstrument: "clean-guitar" },
    solo: true,
    phases: ["before", "after"],
  },
  {
    id: "solo-three",
    chart: "library/neosoul-four-chord-d.chart",
    query: { passes: "3", solo: "clean-guitar", meter: "3/4" },
    options: {
      mode: "jam",
      passes: 3,
      seed: 1,
      solo: true,
      soloInstrument: "clean-guitar",
      meter: parseMeter("3/4")!,
    },
    solo: true,
    phases: ["before", "after"],
  },
  {
    id: "twelve",
    chart: "library/neosoul-ballad-twelve-db.chart",
    query: { passes: "2" },
    options: { mode: "jam", passes: 2, seed: 1 },
    phases: ["before", "after"],
  },
  {
    id: "three",
    chart: "library/neosoul-four-chord-d.chart",
    query: { passes: "2", meter: "3/4" },
    options: { mode: "jam", passes: 2, seed: 1, meter: parseMeter("3/4")! },
    phases: ["after", "kick"],
  },
];

type Read = Record<string, string>;

function measured(clip: Clip): { read: Read; from: number; seconds: number } {
  const one = render(readFileSync(clip.chart, "utf8"), neosoul, clip.options);
  const notes = one.events.filter((event) => event.kind === "note" && !event.slur);
  const music = one.plan.bars.filter((bar) => bar.kind === "music" && !bar.ending);
  // The bars of the clip: the soloist's first pass, or the first pass and two bars of the
  // second; 45 seconds at most.
  const first = clip.solo ? music.find((bar) => bar.solo !== null)! : music[0]!;
  const pass = music.filter((bar) => bar.pass === first.pass);
  const from = Math.max(0, secondsAt(one.plan, first.start) - (clip.solo ? 1 : 100));
  const stopAt = music[Math.min(music.length - 1, music.indexOf(pass.at(-1)!) + 3)]!;
  const seconds = Math.min(45, secondsAt(one.plan, stopAt.start) - from);
  const heard = music.filter(
    (bar) =>
      bar.start >= first.start && secondsAt(one.plan, bar.start + bar.ticks) <= from + seconds,
  );
  const at = (pick: (note: (typeof notes)[number]) => boolean) =>
    new Set(notes.filter(pick).map((note) => note.tick));
  const kick = at((note) => note.seat === "drums" && /kick/i.test(note.voice ?? ""));
  const bass = at((note) => note.seat === "bass");
  let [changes, leans, strikes, long, together] = [0, 0, 0, 0, 0];
  heard.forEach((bar, i) => {
    const own = notes.filter(
      (note) =>
        note.seat === "chords" && note.tick >= bar.start && note.tick < bar.start + bar.ticks,
    );
    const ticks = [...new Set(own.map((note) => note.tick))];
    strikes += ticks.length;
    for (const tick of ticks) {
      const rings = Math.max(
        ...own.filter((note) => note.tick === tick).map((note) => note.duration),
      );
      const beat = bar.meter.unit === 8 ? (PPQ * 3) / 2 : PPQ;
      if (rings > beat) long++;
      if (kick.has(tick) || bass.has(tick)) together++;
    }
    const before = heard[i - 1];
    if (!before) return;
    const [was, now] = [before.spans.at(-1)?.chord, bar.spans[0]?.chord];
    if (!was || !now || JSON.stringify(was) === JSON.stringify(now)) return;
    changes++;
    // A lean: struck before the barline and still sounding once the bar has begun.
    if (
      notes.some(
        (note) =>
          note.seat === "chords" &&
          note.tick < bar.start &&
          note.tick + note.duration > bar.start + PPQ / 8,
      )
    )
      leans++;
  });
  const pct = (n: number, of: number) => `${Math.round((100 * n) / Math.max(1, of))}%`;
  return {
    read: {
      "changes at a barline the Rhodes leans into": `${leans} of ${changes}`,
      "chords ringing longer than a beat": pct(long, strikes),
      "strikes landing with the kick or a bass note": pct(together, strikes),
    },
    from: clip.solo ? from : 0,
    seconds,
  };
}

if (phase !== "page") {
  if (!PHASES.includes(phase)) throw new Error(`a phase: ${PHASES.join(", ")} or page`);
  const kept: Record<string, Read> = {};
  for (const clip of CLIPS.filter((one) => one.phases.includes(phase))) {
    const { read, from, seconds } = measured(clip);
    kept[clip.id] = read;
    const file = `${phase}-${clip.id}`;
    if (textOnly || (keep && existsSync(`${out}/${file}.mp3`))) continue;
    const { path } = await renderAudio(`neosoul-no-lean-${file}`, {
      chartAt: `/${clip.chart}`,
      style: "neosoul",
      seed: "1",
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
      `afade=t=in:st=0:d=${from > 0 ? 0.5 : 0.01},afade=t=out:st=${Math.max(0, seconds - 1)}:d=1`,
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
<title>Neo-soul with no lean: what you have not heard</title>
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
<h1>Neo-soul with no lean: what you have not heard</h1>
<p>For issue #2342. You chose no lean and signed it off on the band alone, in three and in
4/4. The Rhodes no longer plays a chord before the barline it arrives on, in any meter.
This page is the rest of it, before the scorecard is accepted again: under a soloist, and
in the ballad's twelve.</p>
<p>Neo-soul's scorecard moves, and two measures fall past its tolerance:</p>
<ul>
<li>changes anticipated: 28% of them before, 3% now (what is left is inside a bar: a chord
that changes on beat 3 is still struck a sixteenth early, as it was);</li>
<li>takes where a fifth of the chords ring longer than a beat: 91% before, 83% now. A lean
was always a long chord, and hot takes have few others;</li>
<li>takes where the Rhodes is louder in the soloist's breaths than under the line: 84%
before, 77% now, of 43 takes. A lean often fell in a breath.</li>
</ul>
<p>One thing the reviews found that you should listen for: with a soloist the Rhodes is
silent for a beat or more a little more often now (in 4/4, 192 times where it was 156 over
the same takes; in three 227 where it was 142), because a lean used to fill the end of a
bar where the hand lays out under the line. The laying out itself is older than this
change and is its own issue (#2358).</p>
<p><b>What this page asks you:</b></p>
<ol>
<li>Under the soloist and in twelve, is no lean still right? Your yes accepts the
scorecard and the change merges.</li>
<li>In three, the working re-strike: on the "and" of 2 (as in the clip you liked), or on
the "a" of 2 with the kick?</li>
</ol>
<h2>Under a soloist <small>(the four-chord song in 4/4, seed 1: the guitar's pass)</small></h2>
<table>
${cell("With the lean, as it was", "before", "solo")}
${cell("No lean", "after", "solo")}
</table>
<h2>Under a soloist in three <small>(the same song in 3/4, seed 1: the guitar's pass)</small></h2>
<table>
${cell("With the lean, as it was", "before", "solo-three")}
${cell("No lean", "after", "solo-three")}
</table>
<h2>In twelve <small>(the ballad in 12/8, seed 1)</small></h2>
<p>This chart has bars of two chords. Where a chord changes inside the bar the Rhodes still
plays it an eighth early, before and after: that is not this change, and it is yours to
hear next (#2356).</p>
<table>
${cell("With the lean, as it was", "before", "twelve")}
${cell("No lean", "after", "twelve")}
</table>
<h2>In three, no lean <small>(the four-chord song in 3/4, seed 1)</small></h2>
<table>
${cell('The re-strike on the "and" of 2, as built', "after", "three")}
${cell('The re-strike on the "a" of 2, with the kick', "kick", "three")}
</table>
<p><small>The numbers beside a clip are of the bars it plays.</small></p>
`;
writeFileSync(`${out}/index.html`, page);
console.log(`${out}/index.html`);
