// The page for an ear on the two parts written for 6/4 (#2374): disco's drums, the kick on
// every beat where the made bar left it out of 2 and 5, and country's bass, root on 1 and
// fifth on 4.
//
//   node scripts/six-four-written.ts made      with the engine as on main before the change
//                                               (`git checkout e9abb12d -- packages`, and back after)
//   node scripts/six-four-written.ts written   the branch
//   node scripts/six-four-written.ts page      the page, from what the two wrote
//
// Each clip is cut from one take through the real sampler and mixer; beside it, of the bars
// the clip plays: the beats the backbeat and the kick fall on in most bars, the drummer's
// strokes a bar, the bass's notes in each half of the bar, and the chord strikes a bar.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { PPQ, parseMeter, render, secondsAt } from "../packages/engine/src/index.ts";
import { STYLES } from "../packages/styles/src/index.ts";
import { renderAudio } from "./render-audio.ts";

const out = "out/six-four-written";
mkdirSync(out, { recursive: true });
const PHASES = ["made", "written"] as const;
type Phase = (typeof PHASES)[number];
const phase = process.argv[2] as Phase | "page";
/** `text=1` measures without rendering audio; `keep=1` renders only the clips not there. */
const textOnly = process.argv.includes("text=1");
const keep = process.argv.includes("keep=1");
const SIX = parseMeter("6/4")!;

interface Clip {
  readonly id: string;
  readonly style: string;
  readonly label: string;
  readonly chart: string;
  /** Under the style's own soloist: the clip is the solo from its top. */
  readonly solo?: boolean;
}

const CLIPS: readonly Clip[] = [
  {
    id: "disco",
    style: "disco",
    label: "Disco: its four-chord song",
    chart: "library/disco-four-chord-c.chart",
  },
  {
    id: "disco-vamp",
    style: "disco",
    label: "Disco: its dominant vamp",
    chart: "library/disco-dominant-vamp-bb.chart",
  },
  {
    id: "disco-solo",
    style: "disco",
    label: "Disco under its soloist: the four-chord song",
    chart: "library/disco-four-chord-c.chart",
    solo: true,
  },
  {
    id: "country",
    style: "country",
    label: "Country: its two-seven song",
    chart: "library/country-two-seven-a.chart",
  },
];

type Read = Record<string, string>;

/** The value most bars have. */
function usual(values: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "none";
}

function measured(clip: Clip): { read: Read; from: number; seconds: number; solo?: string } {
  const style = STYLES.find((one) => one.id === clip.style)!;
  const one = render(readFileSync(clip.chart, "utf8"), style, {
    mode: "jam",
    passes: clip.solo ? 3 : 2,
    seed: 1,
    meter: SIX,
    ...(clip.solo ? { solo: true } : {}),
  });
  const notes = one.events.filter((event) => event.kind === "note" && !event.slur);
  const music = one.plan.bars.filter((bar) => bar.kind === "music" && !bar.ending);
  // The clip: from the top, the first pass and two bars of the second; under a soloist, the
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
  const beats = (ticks: readonly number[]) =>
    [...new Set(ticks.filter((tick) => tick % PPQ === 0).map((tick) => tick / PPQ + 1))]
      .sort((a, b) => a - b)
      .join(" ") || "none";
  const [backbeats, kicks]: [string[], string[]] = [[], []];
  let [strokes, front, back, strikes] = [0, 0, 0, 0];
  for (const bar of heard) {
    const own = notes.filter((note) => note.tick >= bar.start && note.tick < bar.start + bar.ticks);
    const at = (pick: (voice: string) => boolean) =>
      own
        .filter((note) => note.seat === "drums" && pick(note.voice ?? ""))
        .map((note) => note.tick - bar.start);
    if (!bar.fill) {
      backbeats.push(beats(at((voice) => ["snare", "crossStick", "clap"].includes(voice))));
      kicks.push(beats(at((voice) => voice === "kick")));
    }
    strokes += own.filter((note) => note.seat === "drums").length;
    const bass = own.filter((note) => note.seat === "bass");
    front += bass.filter((note) => note.tick - bar.start < bar.ticks / 2).length;
    back += bass.filter((note) => note.tick - bar.start >= bar.ticks / 2).length;
    strikes += new Set(own.filter((note) => note.seat === "chords").map((note) => note.tick)).size;
  }
  const a = (n: number) => (n / Math.max(1, heard.length)).toFixed(1);
  return {
    read: {
      "backbeat on beats (most bars)": usual(backbeats),
      "kick on beats (most bars)": usual(kicks),
      "drum strokes a bar": a(strokes),
      "bass notes a bar, beats 1 to 3 / 4 to 6": `${a(front)} / ${a(back)}`,
      "chord strikes a bar": a(strikes),
    },
    from,
    seconds,
    ...(clip.solo ? { solo: style.solo.instrument } : {}),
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
    const { path } = await renderAudio(`six-four-written-${file}`, {
      chartAt: `/${clip.chart}`,
      style: clip.style,
      seed: "1",
      passes: clip.solo ? "3" : "2",
      meter: "6/4",
      ...(solo ? { solo } : {}),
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

const LABELS: Record<Phase, string> = {
  made: "Before: the made part",
  written: "Now: the written part",
};

const cell = (one: Phase, id: string) =>
  `<tr><td><b>${LABELS[one]}</b><br><audio controls preload="none" src="${one}-${id}.mp3"></audio></td><td class="m">${Object.entries(
    was[one][id] ?? {},
  )
    .map(([measure, value]) => `${measure}: <b>${value}</b>`)
    .join("<br>")}</td></tr>`;

const page = `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>6/4: two parts written</title>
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
<h1>6/4: two parts written</h1>
<p>For issue #2374, the two changes you said to make. Nothing here is merged.</p>
<p><b>Disco's drums.</b> The made bar left the kick out of beats 2 and 5. Written, the kick
is on all six beats. Nothing else in the band changes: the backbeat is still on 3 and 6,
and the bass and chords play what they played. The chords still strike nothing on beats 2
and 5, so the kick is alone there with the hat.</p>
<p><b>Country's bass.</b> Root on 1 and fifth on 4, built as you heard it on the last page.
Only the bass changes.</p>
<p><b>What this page asks you:</b></p>
<ol>
<li>Is disco in 6/4 right with the kick on every beat?</li>
<li>Is country's bass, as built, what you heard and chose?</li>
</ol>
${CLIPS.map(
  (clip) => `<h2>${clip.label}, read into 6/4</h2>
<table>
${PHASES.map((one) => cell(one, clip.id)).join("\n")}
</table>`,
).join("\n")}
<p><small>Each clip is seed 1 of a jam: with no soloist, the first pass and two bars of the
second from the top; under the soloist, the solo from its top. 40 seconds at most, and the
numbers beside it are of the bars it plays.</small></p>
`;
writeFileSync(`${out}/index.html`, page);
console.log(`${out}/index.html`);
