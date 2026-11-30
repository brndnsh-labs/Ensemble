// The study page for 6/4 off the fit (#2343), kept as the record of what he chose from: he
// chose B, the made part with the shape told, and it merged after. Its page says "nothing here
// is merged", which was so when he heard it. Eight styles had written no 6/4 and played the
// fit there, whose cells put 4/4's strong beat 3 on 6/4's weak beat 3. The made part takes
// beats 1, 2, 2, then 3, 2, 4. The design left one thing to his ear: 6/4 is two groups of
// three, so the rules that tell a bar's shape apply to it as they do to 5/4 and 7/8, and it
// is a meter people already feel.
//
//   node scripts/six-four-study.ts fit     with the engine as it was before the choice
//                                           (`git checkout 0821a471 -- packages`, and back after)
//   node scripts/six-four-study.ts told    the made part with the shape told (the branch)
//   node scripts/six-four-study.ts plain   the made part, the shape not told: `shapeToTell` in
//                                           `perform/meter.ts` false for 6/4, by hand, not built
//   node scripts/six-four-study.ts page    the page, from what the three wrote
//
// Each clip is the top of one take through the real sampler and mixer; beside it, of the
// take: for the drums, the bass and the chords, how many bars are the bar at that place a
// pass before, and the seat's strikes a pulse.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { METER_MEASURES, parseMeter, render, secondsAt } from "../packages/engine/src/index.ts";
import { STYLES } from "../packages/styles/src/index.ts";
import { renderAudio } from "./render-audio.ts";

const out = "out/six-four-study";
mkdirSync(out, { recursive: true });
const PHASES = ["fit", "told", "plain"] as const;
type Phase = (typeof PHASES)[number];
const phase = process.argv[2] as Phase | "page";
/** `text=1` measures without rendering audio; `keep=1` renders only the clips not there. */
const textOnly = process.argv.includes("text=1");
const keep = process.argv.includes("keep=1");

interface Clip {
  readonly id: string;
  readonly label: string;
  readonly chart: string;
}

/** A take a style, its id the style's. */
const CLIPS: readonly Clip[] = [
  { id: "blues", label: "The blues: the twelve-bar", chart: "library/blues-12-bar-a.chart" },
  { id: "rock", label: "Rock: the three-chord song", chart: "library/rock-three-chord-e.chart" },
  { id: "funk", label: "Funk: its one-chord vamp", chart: "library/funk-one-chord-e.chart" },
  {
    id: "neosoul",
    label: "Neo-soul: its four-chord song",
    chart: "library/neosoul-four-chord-d.chart",
  },
  {
    id: "reggae",
    label: "Reggae: the three-chord song",
    chart: "library/reggae-three-chord-d.chart",
  },
];
const SIX = parseMeter("6/4")!;

type Read = Record<string, string>;

function measured(clip: Clip): { read: Read; seconds: number } {
  const style = STYLES.find((one) => one.id === clip.id)!;
  const one = render(readFileSync(clip.chart, "utf8"), style, {
    mode: "jam",
    passes: 2,
    seed: 1,
    meter: SIX,
  });
  const music = one.plan.bars.filter((bar) => bar.kind === "music" && !bar.ending);
  // The clip: from the top, the first pass and two bars of the second, 40 seconds at most.
  const pass = music.filter((bar) => bar.pass === music[0]!.pass).length;
  const stop = music[Math.min(music.length - 1, pass + 2)]!;
  const seconds = Math.min(40, secondsAt(one.plan, stop.start));
  const read: Read = {};
  for (const seat of ["drums", "bass", "chords"]) {
    const of = (id: string) =>
      METER_MEASURES.find((measure) => measure.id === `${seat}.${id}`)?.of(one, style)?.value;
    const [again, strikes] = [of("bar-of-a-pass-before"), of("strikes-a-pulse")];
    read[seat] =
      `${again === undefined ? "?" : `${Math.round(again * 100)}%`} of bars the bar a pass before, ${strikes?.toFixed(2) ?? "?"} strikes a pulse`;
  }
  return { read, seconds };
}

if (phase !== "page") {
  if (!PHASES.includes(phase)) throw new Error(`a phase: ${PHASES.join(", ")} or page`);
  const kept: Record<string, Read> = {};
  for (const clip of CLIPS) {
    const { read, seconds } = measured(clip);
    kept[clip.id] = read;
    const file = `${phase}-${clip.id}`;
    if (textOnly || (keep && existsSync(`${out}/${file}.mp3`))) continue;
    const { path } = await renderAudio(`six-four-${file}`, {
      chartAt: `/${clip.chart}`,
      style: clip.id,
      seed: "1",
      passes: "2",
      meter: "6/4",
    });
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-y",
      "-i",
      path,
      "-t",
      String(seconds),
      "-af",
      `afade=t=out:st=${Math.max(0, seconds - 1)}:d=1`,
      "-codec:a",
      "libmp3lame",
      "-q:a",
      "3",
      `${out}/${file}.mp3`,
    ]);
    console.log(`${file}.mp3 (${seconds.toFixed(0)} s)`);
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
<title>6/4 off the fit</title>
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
<h1>6/4 off the fit: a study</h1>
<p>For issue #2343. Eight styles have never written a part for 6/4 (jazz has), so in 6/4
they play 4/4's bar stretched: beats 1, 2, 3, then 2, 3, 4, which puts 4/4's strong
beat 3 on 6/4's weak beat 3. The made part takes beats 1, 2, 2, then 3, 2, 4, so the
second half of the bar starts where 4/4's second half does. Nothing here is merged, and
B and C are not finished work: this is to choose a direction.</p>
<p>The design left one thing for you to hear. In 5/4 and 7/8 the band "tells" the bar's
shape: the drums mark the groups the same way every bar, and the chords keep one figure
a level and strike nothing in the middle of a group of three. 6/4 is two groups of
three, so by the rule it is told too. But it is a meter people already feel.</p>
<ul>
<li><b>A, the fit:</b> what plays today.</li>
<li><b>B, made, the shape told:</b> as 5/4 and 7/8 are.</li>
<li><b>C, made, the shape not told:</b> the style's own figures, turns and answers, cut
to the bar, as three is.</li>
</ul>
<p><b>What this page asks you:</b></p>
<ol>
<li>Is the made part (B or C) better than the fit in 6/4?</li>
<li>B or C: should 6/4 be told like 5/4, or left free like three?</li>
</ol>
${CLIPS.map(
  (clip) => `<h2>${clip.label}, read into 6/4</h2>
<table>
${cell("A, the fit (main)", "fit", clip.id)}
${cell("B, made, the shape told", "told", clip.id)}
${cell("C, made, the shape not told", "plain", clip.id)}
</table>`,
).join("\n")}
<p><small>Each clip is seed 1 of a jam with no soloist: the first pass and two bars of the
second, 40 seconds at most. The numbers beside it are of the whole take.</small></p>
`;
writeFileSync(`${out}/index.html`, page);
console.log(`${out}/index.html`);
