// The page for an ear on neo-soul's chords inside the bar (#2356): where a bar has two
// chords, the Rhodes struck the second early and tied it over, as it did at the barline
// before he chose no lean (#2342). Now it lands on its beat.
//
//   node scripts/neosoul-land.ts before   with neo-soul's `chords.ts` as on main
//                                          (`git show main:...`, and back after)
//   node scripts/neosoul-land.ts after    the branch
//   node scripts/neosoul-land.ts page     the page, from what the two wrote
//
// Each clip is cut from one take through the real sampler and mixer, around its bars of
// two chords; beside it, of the chords that arrive inside a bar the clip plays: how many
// the Rhodes strikes early and holds over, how many it strikes where they arrive, and how
// many it strikes later.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { PPQ, render, secondsAt } from "../packages/engine/src/index.ts";
import { STYLES } from "../packages/styles/src/index.ts";
import { renderAudio } from "./render-audio.ts";

const out = "out/neosoul-land";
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
  /** The bars the clip plays, by the numbers `ensemble read` prints. */
  readonly bars: readonly [number, number];
}

const CLIPS: readonly Clip[] = [
  {
    id: "four",
    label: "4/4, the song in B-flat, into the chorus (the second chord on 3 in bars 16 and 20)",
    chart: "library/neosoul-song-bb.chart",
    bars: [13, 21],
  },
  {
    id: "ballad",
    label: "4/4, the ballad, from the top (bars 3 and 11)",
    chart: "library/neosoul-ballad-ab.chart",
    bars: [1, 12],
  },
  {
    id: "six",
    label: "6/8, the slow six (the second chord on the second pulse: bars 15, 18, 20, 22, 24)",
    chart: "library/neosoul-slow-six-fm.chart",
    bars: [13, 25],
  },
  {
    id: "twelve",
    label: "12/8, the ballad in twelve, from the top (the second chord on 3: bars 3, 4, 8)",
    chart: "library/neosoul-ballad-twelve-db.chart",
    bars: [1, 9],
  },
];

type Read = Record<string, string>;

function measured(clip: Clip): { read: Read; from: number; seconds: number; tempo: number } {
  const one = render(readFileSync(clip.chart, "utf8"), neosoul, {
    mode: "jam",
    passes: 2,
    seed: 1,
  });
  const strikes = one.events.filter(
    (event) => event.kind === "note" && event.seat === "chords" && !event.slur,
  );
  const heard = one.plan.bars.filter(
    (bar) => bar.kind === "music" && bar.index >= clip.bars[0] && bar.index <= clip.bars[1],
  );
  const [first, last] = [heard[0]!, heard.at(-1)!];
  const from = clip.bars[0] === 1 ? 0 : secondsAt(one.plan, first.start);
  const seconds = secondsAt(one.plan, last.start + last.ticks) - from;
  let [changes, early, on, late] = [0, 0, 0, 0];
  for (const bar of heard) {
    bar.spans.forEach((span, i) => {
      const at = bar.start + span.start;
      const end = at + span.duration;
      if (i === 0 || span.chord === null) return;
      changes++;
      // Early: struck before the chord and still sounding once it has arrived.
      if (strikes.some((note) => note.tick < at && note.tick + note.duration > at + PPQ / 8))
        early++;
      else if (strikes.some((note) => note.tick === at)) on++;
      else if (strikes.some((note) => note.tick > at && note.tick < end)) late++;
    });
  }
  return {
    read: {
      "chords arriving inside a bar": `${changes}`,
      "struck early and held over": `${early}`,
      "struck where they arrive": `${on}`,
      "struck later": `${late}`,
    },
    from,
    seconds,
    tempo: one.plan.tempo,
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
    const { path } = await renderAudio(`neosoul-land-${file}`, {
      chartAt: `/${clip.chart}`,
      style: "neosoul",
      seed: "1",
      passes: "2",
    });
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-y",
      "-ss",
      String(Math.max(0, from - 0.5)),
      "-i",
      path,
      "-t",
      String(seconds + 0.5),
      "-af",
      `afade=t=in:st=0:d=${from > 0 ? 0.5 : 0.01},afade=t=out:st=${Math.max(0, seconds - 0.5)}:d=1`,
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
<title>Neo-soul: a chord inside the bar</title>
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
<h1>Neo-soul: a chord inside the bar</h1>
<p>For issue #2356. You chose no lean over the barline. Where a bar has two chords the
Rhodes was still doing the same thing inside the bar: it struck the second chord a
sixteenth or an eighth before the bass got there, and held it over. On the branch the
second chord is struck where it arrives, with the bass. Nothing here is merged.</p>
<p>In 6/8 there is a second change: the working figure struck the second chord an eighth
<i>after</i> the bass ("late after the backbeat"). Inside a bar of two chords it now lands
on the pulse too.</p>
<p><b>What this page asks you:</b></p>
<ol>
<li>In the bars of two chords, is the Rhodes with the band now, and better than before?</li>
<li>In 6/8, do you miss the late strike after the second pulse?</li>
</ol>
${CLIPS.map(
  (clip) => `<h2>${clip.label}</h2>
<table>
${cell("Before (main)", "before", clip.id)}
${cell("After (the branch)", "after", clip.id)}
</table>`,
).join("\n")}
<p><small>Every clip is seed 1 of a jam with no soloist, the bars named and nothing else,
and the numbers beside it are of those bars. Only the Rhodes differs between a pair.</small></p>
`;
writeFileSync(`${out}/index.html`, page);
console.log(`${out}/index.html`);
