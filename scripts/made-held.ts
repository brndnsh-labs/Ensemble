// The page for an ear on the chord seat in the made meters (#2362): in 5/4 and 7/8 neo-soul's
// working figure was a chord and then rest, and before a change the Rhodes went silent for
// two beats; now the chord is held. One jazz figure in 5/4 (2+3) is held again too.
//
//   node scripts/made-held.ts before   with the engine as on main
//                                       (`git checkout main -- packages`, and back after)
//   node scripts/made-held.ts after    the branch
//   node scripts/made-held.ts page     the page, from what the two wrote
//
// Each clip is the top of one take through the real sampler and mixer; beside it, of the
// bars of one chord the clip plays: how many the chord seat leaves silent for half the bar
// or more, how long a chord sounds, and how many times it strikes.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { PPQ, parseMeter, render, secondsAt } from "../packages/engine/src/index.ts";
import { STYLES } from "../packages/styles/src/index.ts";
import { renderAudio } from "./render-audio.ts";

const out = "out/made-held";
mkdirSync(out, { recursive: true });
const PHASES = ["before", "after"] as const;
type Phase = (typeof PHASES)[number];
const phase = process.argv[2] as Phase | "page";
/** `text=1` measures without rendering audio; `keep=1` renders only the clips not there. */
const textOnly = process.argv.includes("text=1");
const keep = process.argv.includes("keep=1");

interface Clip {
  readonly id: string;
  readonly style: string;
  readonly label: string;
  readonly chart: string;
  readonly meter: string;
  readonly tempo?: number;
}

const CLIPS: readonly Clip[] = [
  {
    id: "seven",
    style: "neosoul",
    label: "Neo-soul in 7/8 (2+2+3): its four-chord song",
    chart: "library/neosoul-four-chord-d.chart",
    meter: "7/8",
  },
  {
    id: "seven-232",
    style: "neosoul",
    label: "Neo-soul in 7/8 (2+3+2): the song in B-flat",
    chart: "library/neosoul-song-bb.chart",
    meter: "7/8 (2+3+2)",
  },
  {
    id: "five",
    style: "neosoul",
    label: "Neo-soul in 5/4 (3+2): its four-chord song",
    chart: "library/neosoul-four-chord-d.chart",
    meter: "5/4",
  },
  {
    id: "jazz",
    style: "jazz",
    label: "Jazz in 5/4 (2+3): the two-five-one",
    chart: "library/jazz-two-five-one-c.chart",
    meter: "5/4 (2+3)",
  },
];

type Read = Record<string, string>;

function measured(clip: Clip): { read: Read; seconds: number } {
  const style = STYLES.find((one) => one.id === clip.style)!;
  const one = render(readFileSync(clip.chart, "utf8"), style, {
    mode: "jam",
    passes: 2,
    seed: 1,
    meter: parseMeter(clip.meter)!,
  });
  const notes = one.events.filter(
    (event) => event.kind === "note" && event.seat === "chords" && !event.slur,
  );
  const music = one.plan.bars.filter((bar) => bar.kind === "music" && !bar.ending);
  // The clip: from the top, the first pass and two bars of the second, 45 seconds at most.
  const pass = music.filter((bar) => bar.pass === music[0]!.pass).length;
  const stop = music[Math.min(music.length - 1, pass + 2)]!;
  const seconds = Math.min(45, secondsAt(one.plan, stop.start));
  const heard = music.filter((bar) => secondsAt(one.plan, bar.start + bar.ticks) <= seconds);
  let [bars, silent, strikes, rings] = [0, 0, 0, 0];
  for (const bar of heard) {
    if (bar.spans.length !== 1 || bar.spans[0]!.chord === null) continue;
    const end = bar.start + bar.ticks;
    const own = notes.filter((note) => note.tick >= bar.start && note.tick < end);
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
    });
    if (hole >= bar.ticks / 2) silent++;
  }
  return {
    read: {
      "bars of one chord": `${bars}`,
      "of them, silent for half the bar or more": `${silent}`,
      "a chord sounds, on average (quarter notes)": (rings / Math.max(1, strikes) / PPQ).toFixed(1),
      strikes: `${strikes}`,
    },
    seconds,
  };
}

if (phase !== "page") {
  if (!PHASES.includes(phase)) throw new Error(`a phase: ${PHASES.join(", ")} or page`);
  const kept: Record<string, Read> = {};
  for (const clip of CLIPS) {
    const { read, seconds } = measured(clip);
    kept[clip.id] = read;
    const file = `${phase}-${clip.id}`;
    if (textOnly || (keep && existsSync(`${out}/${file}.mp3`))) continue;
    const { path } = await renderAudio(`made-held-${file}`, {
      chartAt: `/${clip.chart}`,
      style: clip.style,
      seed: "1",
      passes: "2",
      meter: clip.meter,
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
<title>The chords in 5/4 and 7/8, held</title>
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
<h1>The chords in 5/4 and 7/8, held</h1>
<p>For issue #2362. In 5/4 and 7/8 each style's chord figures are made from its 4/4 ones,
and the hand leaves out a strike in the middle of a group of three. Neo-soul lets its
chord go a sixteenth before that strike, so with the strike left out its working figure
was a chord and then rest, and before a change of chord the Rhodes was silent for two
beats. On the branch the chord is held through. The strikes fall where they did; only
how long chords sound differs. One jazz figure in 5/4 (2+3), a chord on the "and" of 2
held to the barline, had lost its hold the same way and has it back. Nothing here is
merged.</p>
<p><b>What this page asks you:</b></p>
<ol>
<li>In 7/8 and 5/4, is neo-soul's Rhodes better held than going silent?</li>
<li>Is the held chord ever too thick against the bass and drums?</li>
</ol>
${CLIPS.map(
  (clip) => `<h2>${clip.label}</h2>
<table>
${cell("Before (main)", "before", clip.id)}
${cell("After (the branch)", "after", clip.id)}
</table>`,
).join("\n")}
<p><small>Each clip is seed 1 of a jam with no soloist: the first pass and two bars of
the second, 45 seconds at most. The numbers beside it are of the bars of one chord it
plays.</small></p>
`;
writeFileSync(`${out}/index.html`, page);
console.log(`${out}/index.html`);
