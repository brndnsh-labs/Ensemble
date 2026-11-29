// The page for an ear on the soloist in three (#2342, the fourth seat): the line on the fit
// (the front of a 4/4 rhythm, as he passed the jazz waltz) and as it plays now: rhythms,
// endings and pickups made from the style's own, and in jazz the three it wrote.
//
//   node scripts/three-solo.ts before   with the engine and styles as on main
//                                        (`git checkout main -- packages`, and back after)
//   node scripts/three-solo.ts after    the branch
//   node scripts/three-solo.ts page     the page, from what the two wrote
//
// Each clip is the top of the solo in one take through the real sampler and mixer;
// beside it, of the bars the clip plays: the soloist's notes a second, how many of its bars
// are two notes or fewer, how many have the rhythm of the bar before, and how many end on a
// strike of the bar's last eighth with nothing on the next downbeat.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { PPQ, parseMeter, render, secondsAt } from "../packages/engine/src/index.ts";
import { STYLES } from "../packages/styles/src/index.ts";
import { renderAudio } from "./render-audio.ts";

const out = "out/three-solo";
mkdirSync(out, { recursive: true });
const PHASES = ["before", "after"] as const;
type Phase = (typeof PHASES)[number];
const phase = process.argv[2] as Phase | "page";
/** `text=1` measures without rendering audio; `keep=1` renders only the clips not there. */
const textOnly = process.argv.includes("text=1");
const keep = process.argv.includes("keep=1");
const THREE = parseMeter("3/4")!;

interface Clip {
  readonly id: string;
  readonly style: string;
  readonly label: string;
  readonly chart: string;
  readonly seed: number;
}

const CLIPS: readonly Clip[] = [
  {
    id: "jazz",
    style: "jazz",
    label: "Jazz: the waltz in F, the one you passed",
    chart: "library/jazz-waltz-f.chart",
    seed: 1,
  },
  {
    id: "jazz-4",
    style: "jazz",
    label: "Jazz: the same waltz, another take (the thinnest the review found)",
    chart: "library/jazz-waltz-f.chart",
    seed: 4,
  },
  {
    id: "acoustic",
    style: "acoustic",
    label: "Acoustic: its own folk waltz",
    chart: "library/acoustic-waltz-c.chart",
    seed: 1,
  },
  {
    id: "country",
    style: "country",
    label: "Country: its two-seven song read into 3/4",
    chart: "library/country-two-seven-a.chart",
    seed: 1,
  },
  {
    id: "blues",
    style: "blues",
    label: "The blues: the twelve-bar read into 3/4",
    chart: "library/blues-12-bar-a.chart",
    seed: 1,
  },
  {
    id: "rock",
    style: "rock",
    label: "Rock: the three-chord song read into 3/4",
    chart: "library/rock-three-chord-e.chart",
    seed: 1,
  },
];

type Read = Record<string, string>;

function measured(clip: Clip): { read: Read; from: number; seconds: number; solo: string } {
  const style = STYLES.find((one) => one.id === clip.style)!;
  const one = render(readFileSync(clip.chart, "utf8"), style, {
    mode: "jam",
    passes: 3,
    seed: clip.seed,
    solo: true,
    meter: THREE,
  });
  const line = one.events.filter(
    (event) => event.kind === "note" && event.seat === "solo" && !event.slur,
  );
  const music = one.plan.bars.filter((bar) => bar.kind === "music" && !bar.ending);
  // The clip: the solo from a second before it, 45 seconds at most.
  const first = music.find((bar) => bar.solo !== null)!;
  const from = Math.max(0, secondsAt(one.plan, first.start) - 1);
  const pass = music.filter((bar) => bar.solo !== null);
  const last = pass.at(-1)!;
  const seconds = Math.min(45, secondsAt(one.plan, last.start + last.ticks) - from);
  const heard = pass.filter((bar) => secondsAt(one.plan, bar.start + bar.ticks) <= from + seconds);
  let [notes, thin, same, cut, played] = [0, 0, 0, 0, 0];
  let before = "";
  heard.forEach((bar) => {
    const end = bar.start + bar.ticks;
    const own = line.filter((note) => note.tick >= bar.start && note.tick < end);
    notes += own.length;
    const rhythm = own.map((note) => note.tick - bar.start).join(" ");
    if (own.length > 0) {
      played++;
      if (own.length <= 2) thin++;
      if (rhythm === before) same++;
      // The last eighth struck, and nothing on the next downbeat for it to lead to.
      if (
        own.at(-1)!.tick >= end - PPQ / 2 &&
        !line.some((note) => note.tick >= end && note.tick < end + PPQ / 4)
      )
        cut++;
    }
    before = rhythm;
  });
  const span =
    secondsAt(one.plan, heard.at(-1)!.start + heard.at(-1)!.ticks) -
    secondsAt(one.plan, first.start);
  const pct = (n: number) => `${Math.round((100 * n) / Math.max(1, played))}%`;
  return {
    read: {
      "notes a second": (notes / span).toFixed(2),
      "bars of two notes or fewer": pct(thin),
      "bars with the rhythm of the bar before": pct(same),
      "bars cut off on the last eighth": pct(cut),
    },
    from,
    seconds,
    solo: style.solo.instrument,
  };
}

if (phase !== "page") {
  if (!PHASES.includes(phase)) throw new Error(`a phase: ${PHASES.join(", ")} or page`);
  const kept: Record<string, Read> = {};
  for (const clip of CLIPS) {
    const { read, from, seconds, solo } = measured(clip);
    kept[clip.id] = read;
    const file = `${phase}-${clip.id}`;
    if (textOnly || (keep && existsSync(`${out}/${file}.mp3`))) continue;
    const { path } = await renderAudio(`three-solo-${file}`, {
      chartAt: `/${clip.chart}`,
      style: clip.style,
      seed: String(clip.seed),
      passes: "3",
      solo,
      meter: "3/4",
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
<title>The soloist in three</title>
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
<h1>The soloist in three</h1>
<p>For issue #2342, the last seat. Until now the soloist in 3/4 played the first three
beats of a 4/4 rhythm, which is how you passed the jazz waltz. On the branch it plays
rhythms made for a bar of three from the style's own, with endings that come to rest and
pickups that lead into the barline. Jazz's are written by hand, because the made ones
came out thinner than the waltz you passed. Only the soloist differs between a pair
(and the chords where they answer it). Nothing here is merged.</p>
<p>By the count, these six takes are a little thinner than before (the notes a second
beside each clip), partly because the old line often struck the bar's last eighth with
nothing after it, which is gone. Over twelve takes each of jazz, country, acoustic and
the blues the pace is within 3% of before (held hot, the blues and acoustic are 4 to 5%
under), so these sit on the thin side of what you would get.</p>
<p><b>What this page asks you:</b></p>
<ol>
<li>Is the soloist in three as good as before or better, starting with the jazz waltz?</li>
<li>Is any style thinner, or stuck on one rhythm, in a way that bothers you?</li>
</ol>
${CLIPS.map(
  (clip) => `<h2>${clip.label} <small>(seed ${clip.seed})</small></h2>
<table>
${cell("Before (main)", "before", clip.id)}
${cell("After (the branch)", "after", clip.id)}
</table>`,
).join("\n")}
<p><small>Each clip is the solo from its top, 45 seconds at most, and the numbers
beside it are of the bars it plays.</small></p>
`;
writeFileSync(`${out}/index.html`, page);
console.log(`${out}/index.html`);
