// The page for an ear on neo-soul's lean over the barline (#2342), after "the chords are
// jumping ahead to the next chord too quickly", in three and "somewhat" in four: the Rhodes
// as it leans now (the new chord on the last eighth), with no lean at all, and with the lean
// a sixteenth before the barline. The last two are not built: each phase is rendered with
// the tree edited by hand, and nothing here is merged.
//
//   node scripts/neosoul-lean.ts now              the branch as it stood then (b0af0d1b), the
//                                                 lean an eighth before the barline
//   node scripts/neosoul-lean.ts none             `anticipation.barline` 0 at every level
//   node scripts/neosoul-lean.ts sixteenth        the lean on the bar's last sixteenth
//   node scripts/neosoul-lean.ts sixteenth-kick   the same, the working re-strike in three on
//                                                 the "a" of 2
//   node scripts/neosoul-lean.ts page             the page, from what the four wrote
//
// Each clip is the top of one take through the real sampler and mixer; beside it, of the
// bars the clip plays: how many changes the Rhodes leans into, how long it is on the new
// chord before the bass, whether the kick is with it, and the bars struck twice inside a
// quarter note.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Meter } from "../packages/engine/src/index.ts";
import { PPQ, parseMeter, render, secondsAt } from "../packages/engine/src/index.ts";
import { STYLES } from "../packages/styles/src/index.ts";
import { renderAudio } from "./render-audio.ts";

const out = "out/neosoul-lean";
mkdirSync(out, { recursive: true });
const PHASES = ["now", "none", "sixteenth", "sixteenth-kick"] as const;
type Phase = (typeof PHASES)[number];
const phase = process.argv[2] as Phase | "page";
/** `text=1` measures without rendering audio; `keep=1` renders only the clips not there. */
const textOnly = process.argv.includes("text=1");
const keep = process.argv.includes("keep=1");
const METERS = { three: parseMeter("3/4")!, four: parseMeter("4/4")! } as const;
type In = keyof typeof METERS;
const CHART = "library/neosoul-four-chord-d.chart";
const SEED = 1;
const neosoul = STYLES.find((one) => one.id === "neosoul")!;

type Read = Record<string, string>;

function measured(meter: Meter): { read: Read; seconds: number; tempo: number } {
  const one = render(readFileSync(CHART, "utf8"), neosoul, {
    mode: "jam",
    passes: 2,
    seed: SEED,
    meter,
  });
  const msPerTick = 60_000 / (one.plan.quarters * PPQ);
  const notes = one.events.filter((event) => event.kind === "note" && !event.slur);
  const music = one.plan.bars.filter((bar) => bar.kind === "music" && !bar.ending);
  // The clip: the first pass and two bars of the second, 45 seconds at most.
  const pass = music.filter((bar) => bar.pass === music[0]!.pass).length;
  const stop = music[Math.min(music.length - 1, pass + 2)]!;
  const heard = music.filter((bar) => bar.start < stop.start);
  let [changes, leans, kicked, ahead, twice] = [0, 0, 0, 0, 0];
  heard.forEach((bar, i) => {
    const own = notes.filter(
      (note) =>
        note.seat === "chords" && note.tick >= bar.start && note.tick < bar.start + bar.ticks,
    );
    const ticks = [...new Set(own.map((note) => note.tick))].sort((a, b) => a - b);
    if (ticks.some((tick, at) => ticks[at + 1] !== undefined && ticks[at + 1]! - tick < PPQ))
      twice++;
    const before = heard[i - 1];
    if (!before) return;
    const [from, to] = [before.spans.at(-1)?.chord, bar.spans[0]?.chord];
    if (!from || !to || JSON.stringify(from) === JSON.stringify(to)) return;
    changes++;
    // A lean: struck in the eighth before the barline and held over it, the One not struck.
    const lean = notes.find(
      (note) =>
        note.seat === "chords" &&
        note.tick >= bar.start - PPQ / 2 &&
        note.tick < bar.start &&
        note.tick + note.duration > bar.start + PPQ / 8,
    );
    if (!lean || ticks.includes(bar.start)) return;
    leans++;
    if (
      notes.some(
        (note) =>
          note.seat === "drums" && /kick/i.test(note.voice ?? "") && note.tick === lean.tick,
      )
    )
      kicked++;
    const bass = notes.find((note) => note.seat === "bass" && note.tick === bar.start);
    if (bass) ahead += (bass.tick + bass.offset - (lean.tick + lean.offset)) * msPerTick;
  });
  return {
    read: {
      "changes the Rhodes leans into": `${leans} of ${changes}`,
      "on the new chord before the bass": leans ? `${Math.round(ahead / leans)} ms` : "never",
      "the kick with the lean": leans ? `${kicked} of ${leans}` : "no lean",
      "bars struck twice inside a quarter note": `${twice} of ${heard.length}`,
    },
    seconds: Math.min(45, secondsAt(one.plan, stop.start)),
    tempo: one.plan.tempo,
  };
}

async function clip(file: string, meter: string, seconds: number): Promise<void> {
  if (textOnly || (keep && existsSync(`${out}/${file}.mp3`))) return;
  const { path } = await renderAudio(`neosoul-lean-${file}`, {
    chartAt: `/${CHART}`,
    style: "neosoul",
    seed: String(SEED),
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
  // The re-strike on the "a" of 2 is three's alone.
  for (const name of phase === "sixteenth-kick"
    ? (["three"] as In[])
    : (["three", "four"] as In[])) {
    const { read, seconds } = measured(METERS[name]);
    kept[name] = read;
    await clip(`${phase}-${name}`, name === "three" ? "3/4" : "4/4", seconds);
  }
  writeFileSync(`${out}/${phase}.json`, `${JSON.stringify(kept, null, 2)}\n`);
  process.exit(0);
}

const was = Object.fromEntries(
  PHASES.map((one) => {
    if (!existsSync(`${out}/${one}.json`)) throw new Error(`run "${one}" first`);
    return [one, JSON.parse(readFileSync(`${out}/${one}.json`, "utf8")) as Record<string, Read>];
  }),
) as Record<Phase, Record<In, Read>>;

const cell = (label: string, one: Phase, name: In) =>
  `<tr><td><b>${label}</b><br><audio controls preload="none" src="${one}-${name}.mp3"></audio></td><td class="m">${Object.entries(
    was[one][name] ?? {},
  )
    .map(([measure, value]) => `${measure}: <b>${value}</b>`)
    .join("<br>")}</td></tr>`;

const { tempo } = measured(METERS.three);
const page = `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Neo-soul's lean into the next chord</title>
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
<h1>Neo-soul's lean into the next chord</h1>
<p>For issue #2342. You heard the chords "jumping ahead to the next chord too quickly", in
three and somewhat in 4/4. What the Rhodes does: at some changes it plays the new chord on
the last eighth of the bar and holds it over the barline, and does not strike again on the
One. At this tempo that puts it on the new chord about 370 ms before the bass arrives (the
blues and jazz lean about 175 ms ahead, on a swung eighth at a quicker tempo), and the kick
is never with it. The style asks for a lean into a quarter of the changes at the working
level; this take happens to lean into nearly half.</p>
<p>Two other ways, neither built into the styles yet:</p>
<ul>
<li><b>No lean:</b> every chord lands on the One.</li>
<li><b>A sixteenth early:</b> the new chord on the bar's last sixteenth, swung, as often as
now. About half as far ahead.</li>
</ul>
<p><b>What this page asks you:</b></p>
<ol>
<li>Does the sixteenth fix the jump, or should neo-soul not lean at all?</li>
<li>In three with the sixteenth: the re-strike on the "and" of 2, or on the "a" of 2 with
the kick?</li>
</ol>
<h2>In three <small>(the four-chord song in 3/4, ${tempo} bpm, seed 1: the take you heard, with the held figures)</small></h2>
<table>
${cell("The lean an eighth early, as it is", "now", "three")}
${cell("No lean", "none", "three")}
${cell("A sixteenth early", "sixteenth", "three")}
${cell('A sixteenth early, the re-strike on the "a" of 2', "sixteenth-kick", "three")}
</table>
<h2>In 4/4 <small>(the same song and seed)</small></h2>
<table>
${cell("The lean an eighth early, as it is", "now", "four")}
${cell("No lean", "none", "four")}
${cell("A sixteenth early", "sixteenth", "four")}
</table>
<p><small>Each clip is the first pass and two bars of the second, all at the working level,
and the numbers beside it are of those bars.</small></p>
`;
writeFileSync(`${out}/index.html`, page);
console.log(`${out}/index.html`);
