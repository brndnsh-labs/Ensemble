// The page for an ear on neo-soul's Rhodes in three (#2342), after "a little sloppy" and
// not "locked in": the working figures as he heard them, and two ways of writing them again.
//
//   node scripts/three-neosoul.ts merged   with `packages/styles/src/neosoul/chords.ts` as it
//                                           merged in #2355
//   node scripts/three-neosoul.ts held     the figures held: a chord and a re-strike on the
//                                           "and" of 2, never twice inside a quarter note
//   node scripts/three-neosoul.ts kick     the re-strike on the "a" of 2, where the kick's
//                                           pickup and the bass's late root are
//   node scripts/three-neosoul.ts lean     the held figures, with the Rhodes and the bass half
//                                           as far behind the drums (an experiment, not built)
//   node scripts/three-neosoul.ts page     the page, from what the four wrote
//
// Each phase renders its clips with the tree as it then stands and keeps what it measured
// in out/three-neosoul/<phase>.json. Each clip is the top of one take through the real
// sampler and mixer; beside it, of the bars the clip plays: the Rhodes's strikes a
// beat, how many of its chords sound for less than a beat, how many bars strike twice
// inside a quarter note, and how many strikes land with the kick or a bass note.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Meter } from "../packages/engine/src/index.ts";
import { PPQ, parseMeter, render, secondsAt, toMidi } from "../packages/engine/src/index.ts";
import { STYLES } from "../packages/styles/src/index.ts";
import { renderAudio } from "./render-audio.ts";

const out = "out/three-neosoul";
mkdirSync(out, { recursive: true });
const PHASES = ["merged", "held", "kick", "lean"] as const;
type Phase = (typeof PHASES)[number];
const phase = process.argv[2] as Phase | "page";
/** `text=1` measures without rendering audio; `keep=1` renders only the clips not there. */
const textOnly = process.argv.includes("text=1");
const keep = process.argv.includes("keep=1");
const THREE = parseMeter("3/4")!;
const FOUR = parseMeter("4/4")!;
const CHART = "library/neosoul-four-chord-d.chart";
const neosoul = STYLES.find((one) => one.id === "neosoul")!;

/**
 * The takes, by seed: 1 is the one he heard (the section draws the first working figure),
 * 2 draws the second and 3 the third. The third figure is one in both rewrites, and the
 * experiment is one clip.
 */
const SEEDS: Record<Phase, readonly number[]> = {
  merged: [1, 2, 3],
  held: [1, 2, 3],
  kick: [1, 2],
  lean: [1],
};

type Read = Record<string, string>;

function measured(
  seed: number,
  meter: Meter,
): { read: Read; seconds: number; tempo: number; midi: string } {
  const one = render(readFileSync(CHART, "utf8"), neosoul, {
    mode: "jam",
    passes: 2,
    seed,
    meter,
  });
  const notes = one.events.filter((event) => event.kind === "note" && !event.slur);
  const at = (pick: (note: (typeof notes)[number]) => boolean) =>
    new Set(notes.filter(pick).map((note) => note.tick));
  const kick = at((note) => note.seat === "drums" && /kick/i.test(note.voice ?? ""));
  const bass = at((note) => note.seat === "bass");
  const music = one.plan.bars.filter((bar) => bar.kind === "music" && !bar.ending);
  // The clip: the first pass and two bars of the second, 45 seconds at most.
  const pass = music.filter((bar) => bar.pass === music[0]!.pass).length;
  const stop = music[Math.min(music.length - 1, pass + 2)]!;
  const heard = music.filter((bar) => bar.start < stop.start);
  let [strikes, beats, short, twice, together] = [0, 0, 0, 0, 0];
  for (const bar of heard) {
    const own = notes.filter(
      (note) =>
        note.seat === "chords" && note.tick >= bar.start && note.tick < bar.start + bar.ticks,
    );
    const ticks = [...new Set(own.map((note) => note.tick))].sort((a, b) => a - b);
    beats += meter.beats;
    strikes += ticks.length;
    if (ticks.some((tick, i) => ticks[i + 1] !== undefined && ticks[i + 1]! - tick < PPQ)) twice++;
    for (const tick of ticks) {
      const rings = Math.max(
        ...own.filter((note) => note.tick === tick).map((note) => note.duration),
      );
      if (rings < 0.9 * PPQ) short++;
      if (kick.has(tick) || bass.has(tick)) together++;
    }
  }
  const pct = (n: number, of: number) => `${Math.round((100 * n) / Math.max(1, of))}%`;
  return {
    read: {
      "strikes a beat": (strikes / beats).toFixed(2),
      "chords sounding under a beat": pct(short, strikes),
      "bars struck twice inside a quarter note": pct(twice, heard.length),
      "strikes landing with the kick or a bass note": pct(together, strikes),
    },
    seconds: Math.min(45, secondsAt(one.plan, stop.start)),
    tempo: one.plan.tempo,
    midi: createHash("sha256")
      .update(toMidi(one.plan, one.events, neosoul))
      .digest("hex"),
  };
}

async function clip(file: string, seed: number, meter: string, seconds: number): Promise<void> {
  if (textOnly || (keep && existsSync(`${out}/${file}.mp3`))) return;
  const { path } = await renderAudio(`three-neosoul-${file}`, {
    chartAt: `/${CHART}`,
    style: "neosoul",
    seed: String(seed),
    passes: "2",
    meter,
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

if (phase !== "page") {
  if (!PHASES.includes(phase)) throw new Error(`a phase: ${PHASES.join(", ")} or page`);
  const kept: Record<string, Read> = {};
  // Every seed is measured, so the page can say which takes a phase leaves as they were.
  for (const seed of [1, 2, 3]) {
    const { read, seconds, midi } = measured(seed, THREE);
    kept[`${seed}`] = { ...read, midi };
    if (SEEDS[phase].includes(seed)) await clip(`${phase}-${seed}`, seed, "3/4", seconds);
  }
  if (phase === "held") {
    const { read, seconds } = measured(1, FOUR);
    kept.four = read;
    await clip("four-1", 1, "4/4", seconds);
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

// What the page says is the same take is the same take.
const same = (a: Phase, b: Phase, seed: number) => was[a][seed]!.midi === was[b][seed]!.midi;
if (!same("held", "kick", 3)) throw new Error("a take the page calls unchanged has changed");
for (const [a, b, seed] of [
  ["merged", "held", 1],
  ["merged", "kick", 1],
  ["held", "kick", 1],
  ["merged", "held", 2],
  ["merged", "held", 3],
  ["merged", "kick", 2],
] as const)
  if (same(a, b, seed)) throw new Error(`${a} and ${b} are one take on seed ${seed}`);

const cell = (label: string, file: string, read: Read | undefined) =>
  `<tr><td><b>${label}</b><br><audio controls preload="none" src="${file}.mp3"></audio></td><td class="m">${Object.entries(
    read ?? {},
  )
    .filter(([name]) => name !== "midi")
    .map(([name, value]) => `${name}: <b>${value}</b>`)
    .join("<br>")}</td></tr>`;

const { tempo } = measured(1, THREE);
const page = `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Neo-soul's Rhodes in three</title>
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
<h1>Neo-soul's Rhodes in three</h1>
<p>For issue #2342. You heard neo-soul's chords in three as "a little sloppy" and not
"locked in with the other instruments". Read note by note, nothing is later against the
bass and the drums than in 4/4. What differed is at the working level, where a jam sits:
the Rhodes kept four's strikes in a bar a beat shorter, so it struck a third more often by
the beat, over half its chords sounded for less than a beat, and it often struck twice
three sixteenths apart (a stab on the "a" of 2, then a lean on the "and" of 3).</p>
<p>Two ways of writing the working figures again, each a chord and one lazy re-strike a
bar. Quiet and hot are untouched. Neither is merged.</p>
<ul>
<li><b>B, held:</b> the re-strike on the "and" of 2. Never twice inside a quarter note, as
in four. It sits on the hat's eighth. Over many takes it lands with the kick or the bass
as often as the one you heard (44% of strikes; four is 54%), but in the take you heard the
kick's pickup is on the "a" of 2, and there it lands with them far less (25% against 75%).</li>
<li><b>C, with the kick:</b> the re-strike on the "a" of 2, where the notes put it
("dragging into 3") and where the kick's pickup and the bass's late root fall. It lands
with them as often as four does (54%), and still strikes twice inside a quarter note in
the bars that lean into the next chord (17% of bars; the one you heard, 38%).</li>
</ul>
<p><b>What this page asks you:</b></p>
<ol>
<li>Is B or C locked in, or neither?</li>
<li>D is B with the Rhodes and the bass half as far behind the drums (12 and 16 ms where
the style has 25 and 32). Is it tighter than B in a way that matters?</li>
</ol>
<h2>The take you heard <small>(the four-chord song in 3/4, ${tempo} bpm, seed 1)</small></h2>
<table>
${cell("A, as you heard it", "merged-1", was.merged["1"])}
${cell("B, held", "held-1", was.held["1"])}
${cell("C, with the kick", "kick-1", was.kick["1"])}
${cell("D, B with half the lag (an experiment)", "lean-1", was.lean["1"])}
${cell("The same take in 4/4, which you passed", "four-1", was.held.four)}
</table>
<h2>The second figure <small>(the same song, seed 2: off the "e" of 1)</small></h2>
<p>On this song B strikes where A did, and holds the second chord to the barline where A
let it go half a beat early.</p>
<table>
${cell("A, as you heard it", "merged-2", was.merged["2"])}
${cell("B, held", "held-2", was.held["2"])}
${cell("C, with the kick", "kick-2", was.kick["2"])}
</table>
<h2>The third figure <small>(the same song, seed 3: the One held, then late after 3)</small></h2>
<p>B and C write this figure the same way.</p>
<table>
${cell("A, as you heard it", "merged-3", was.merged["3"])}
${cell("B and C", "held-3", was.held["3"])}
</table>
<p><small>Each clip is the first pass and two bars of the second, all at the working
level, and the numbers beside it are of those bars. D is not something the styles can say yet: the lag is the
style's in every meter, so keeping it would mean a lag for three alone.</small></p>
`;
writeFileSync(`${out}/index.html`, page);
console.log(`${out}/index.html`);
