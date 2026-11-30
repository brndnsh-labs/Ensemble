// The page for an ear on country in six-eight and twelve-eight (#2343): the last bars any
// style fitted from its 4/4. Country has written no dotted bar; it played the root held and a
// chord a pulse, and now plays the part made from its own: root and fifth, the chick on the
// backbeat pulses.
//
//   node scripts/country-dotted.ts fit    with the engine as on the 6/4 branch
//                                          (`git checkout six-four-2343 -- packages`, and back after)
//   node scripts/country-dotted.ts made   the branch
//   node scripts/country-dotted.ts swapped the branch as first built, the bass's fifth traded
//                                          for the half step under a root it would sound early
//                                          (`git checkout 50add131 -- packages/engine/src/players/bass/leadin.ts`)
//   node scripts/country-dotted.ts page   the page, from what the two wrote
//
// Each clip is cut from one take through the real sampler and mixer; beside it, of the bars
// the clip plays: the bass's notes a bar and how many bars have its fifth, the chord strikes
// a bar and how long a chord sounds, the drummer's strokes a bar, and under the soloist its
// notes a second.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { PPQ, parseMeter, render, secondsAt } from "../packages/engine/src/index.ts";
import { STYLES } from "../packages/styles/src/index.ts";
import { renderAudio } from "./render-audio.ts";

const out = "out/country-dotted";
mkdirSync(out, { recursive: true });
const PHASES = ["fit", "made", "swapped"] as const;
type Phase = (typeof PHASES)[number];
const phase = process.argv[2] as Phase | "page";
/** `text=1` measures without rendering audio; `keep=1` renders only the clips not there. */
const textOnly = process.argv.includes("text=1");
const keep = process.argv.includes("keep=1");
const country = STYLES.find((one) => one.id === "country")!;

interface Clip {
  readonly id: string;
  readonly label: string;
  readonly chart: string;
  readonly meter: string;
  /** Under country's own soloist: the clip is the solo from its top. */
  readonly solo?: boolean;
  /** Also as first built, where the bass's fifth was traded for a leading tone. */
  readonly swapped?: boolean;
}

const CLIPS: readonly Clip[] = [
  {
    id: "twelve",
    label: "12/8: its two-seven song",
    chart: "library/country-two-seven-a.chart",
    meter: "12/8",
  },
  {
    id: "six",
    label: "6/8: its ballad",
    chart: "library/country-ballad-g.chart",
    meter: "6/8",
  },
  {
    id: "twelve-solo",
    label: "12/8 under its soloist: the train song",
    chart: "library/country-train-e.chart",
    meter: "12/8",
    solo: true,
  },
  {
    id: "six-solo",
    label: "6/8 under its soloist: the song in G",
    chart: "library/country-song-g.chart",
    meter: "6/8",
    solo: true,
    swapped: true,
  },
];

type Read = Record<string, string>;

function measured(clip: Clip): { read: Read; from: number; seconds: number } {
  const one = render(readFileSync(clip.chart, "utf8"), country, {
    mode: "jam",
    passes: clip.solo ? 3 : 2,
    seed: 1,
    meter: parseMeter(clip.meter)!,
    ...(clip.solo ? { solo: true } : {}),
  });
  const notes = one.events.filter((event) => event.kind === "note" && !event.slur);
  const music = one.plan.bars.filter((bar) => bar.kind === "music" && !bar.ending);
  // The clip: from the top, the first pass and two bars of the second; under the soloist, the
  // solo from a second before it. 40 seconds at most.
  const first = clip.solo ? music.find((bar) => bar.solo !== null)! : music[0]!;
  const from = clip.solo ? Math.max(0, secondsAt(one.plan, first.start) - 1) : 0;
  const pass = music.filter((bar) => bar.pass === music[0]!.pass).length;
  const stop = clip.solo
    ? music.findLast((bar) => bar.solo !== null)!
    : music[Math.min(music.length - 1, pass + 1)]!;
  const seconds = Math.min(40, secondsAt(one.plan, stop.start + stop.ticks) - from);
  const heard = music.filter(
    (bar) =>
      bar.start >= first.start && secondsAt(one.plan, bar.start + bar.ticks) <= from + seconds,
  );
  let [bass, fifths, outside, strikes, rings, strokes, line] = [0, 0, 0, 0, 0, 0, 0];
  for (const bar of heard) {
    const own = notes.filter((note) => note.tick >= bar.start && note.tick < bar.start + bar.ticks);
    const low = own.filter((note) => note.seat === "bass");
    bass += low.length;
    // The fifth of the bar's first chord, in any octave.
    const root = bar.spans[0]?.chord?.root;
    const first = low[0]?.pitch;
    if (root && first !== undefined && low.some((note) => (note.pitch - first + 120) % 12 === 7))
      fifths++;
    // A half step under the root of the chord coming, a tritone from this one's: no chord tone.
    if (first !== undefined && low.some((note) => (note.pitch - first + 120) % 12 === 6)) outside++;
    const hand = own.filter((note) => note.seat === "chords");
    const ticks = [...new Set(hand.map((note) => note.tick))];
    strikes += ticks.length;
    for (const tick of ticks)
      rings += Math.max(...hand.filter((note) => note.tick === tick).map((note) => note.duration));
    strokes += own.filter((note) => note.seat === "drums").length;
    line += own.filter((note) => note.seat === "solo").length;
  }
  const a = (n: number) => (n / Math.max(1, heard.length)).toFixed(1);
  const span =
    secondsAt(one.plan, heard.at(-1)!.start + heard.at(-1)!.ticks) -
    secondsAt(one.plan, heard[0]!.start);
  return {
    read: {
      "bass notes a bar": a(bass),
      "bars with the bass's fifth": `${fifths} of ${heard.length}`,
      "bars with a bass note outside the chord": `${outside}`,
      "chord strikes a bar": a(strikes),
      "a chord sounds, on average (eighths)": (rings / Math.max(1, strikes) / (PPQ / 2)).toFixed(1),
      "drum strokes a bar": a(strokes),
      ...(clip.solo ? { "the soloist's notes a second": (line / span).toFixed(2) } : {}),
    },
    from,
    seconds,
  };
}

if (phase !== "page") {
  if (!PHASES.includes(phase)) throw new Error(`a phase: ${PHASES.join(", ")} or page`);
  const kept: Record<string, Read> = {};
  for (const clip of CLIPS.filter((one) => phase !== "swapped" || one.swapped)) {
    const { read, from, seconds } = measured(clip);
    kept[clip.id] = read;
    const file = `${phase}-${clip.id}`;
    if (textOnly || (keep && existsSync(`${out}/${file}.mp3`))) continue;
    const { path } = await renderAudio(`country-dotted-${file}`, {
      chartAt: `/${clip.chart}`,
      style: "country",
      seed: "1",
      passes: clip.solo ? "3" : "2",
      meter: clip.meter,
      ...(clip.solo ? { solo: country.solo.instrument } : {}),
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
<title>Country in six and twelve</title>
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
<h1>Country in six and twelve</h1>
<p>For issue #2343. Country is the one style that never wrote a part for 6/8 or 12/8, so
there it has played a stand-in: the bass holds the root, and the chords strike once a
pulse. On the branch it plays a part made from its own 4/4: the bass plays root and
fifth, and the chords play the chick on the backbeat. The drums' time is the same stroke
for stroke; only their fills differ. No other style changes. Nothing here is merged.</p>
<p>The soloist has rhythms written for 6/8 and 12/8 now (rock's, said in dotted pulses, as
country's 4/4 rhythms are rock's). In 6/8 it plays fewer notes than the stand-in did:
over 30 takes 1.54 a second against 2.05, where its 4/4 is 1.83. The stand-in played
straight sixteenths across the dotted beat; the written part plays nothing quicker than
an eighth. In 12/8 the pace is the same over 30 takes (1.20 a second against 1.16),
though the take here has fewer notes than it had.</p>
<p><b>What this page asks you:</b></p>
<ol>
<li>Is country in 6/8 and 12/8 better made than as it was? Is the soloist in 6/8 enough?</li>
<li>In 6/8 the bass's fifth is sometimes the root of the next chord (C going to G). As
first built it was traded for a half step under the new root; I kept the fifth, as
country plays it in 4/4. The last clip has both: which is right?</li>
</ol>
${CLIPS.map(
  (clip) => `<h2>${clip.label}, read into ${clip.meter}</h2>
<table>
${cell("Before: the fit", "fit", clip.id)}
${cell("Now: the made part", "made", clip.id)}${clip.swapped ? `\n${cell("The made part as first built: the fifth traded for a leading tone", "swapped", clip.id)}` : ""}
</table>`,
).join("\n")}
<p><small>Each clip is seed 1 of a jam: with no soloist, the first pass and two bars of the
second from the top; under the soloist, the solo from its top. 40 seconds at most, and the
numbers beside it are of the bars it plays.</small></p>
`;
writeFileSync(`${out}/index.html`, page);
console.log(`${out}/index.html`);
