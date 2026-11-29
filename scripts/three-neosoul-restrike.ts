// The page for an ear on where neo-soul's Rhodes re-strikes in three (#2342): the main
// working figure's re-strike on the "and" of 2, as merged in #2359, beside the "a" of 2. No
// lean in either. Three takes of the four-chord song in 3/4, chosen by what is under the
// "a" of 2: the kick's pickup (seed 1), the bass's lazy re-strike (seed 10), nothing (seed 8).
//
//   node scripts/three-neosoul-restrike.ts and    with neo-soul's `chords.ts` as on main
//                                                 before this change (`git show`, and back)
//   node scripts/three-neosoul-restrike.ts a      the branch
//   node scripts/three-neosoul-restrike.ts page   the page, from what the two wrote
//
// Each clip is the top of one take through the real sampler and mixer; beside it, of the
// bars it plays: how many of the Rhodes's strikes land with the kick or a bass note, and
// how many are alone on a swung sixteenth (no kick, snare or bass with them).

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { PPQ, parseMeter, render, secondsAt } from "../packages/engine/src/index.ts";
import { STYLES } from "../packages/styles/src/index.ts";
import { renderAudio } from "./render-audio.ts";

const out = "out/three-neosoul-restrike";
mkdirSync(out, { recursive: true });
const PHASES = ["and", "a"] as const;
type Phase = (typeof PHASES)[number];
const phase = process.argv[2] as Phase | "page";
const CHART = "library/neosoul-four-chord-d.chart";
const THREE = parseMeter("3/4")!;
const neosoul = STYLES.find((one) => one.id === "neosoul")!;

const TAKES = [
  { seed: 1, under: 'the kick\'s pickup is on the "a" of 2' },
  { seed: 10, under: 'the bass\'s lazy re-strike is on the "a" of 2, the kick is not' },
  { seed: 8, under: 'nothing but the hat is on the "a" of 2' },
] as const;

type Read = Record<string, string>;

function measured(seed: number): { read: Read; seconds: number; tempo: number } {
  const one = render(readFileSync(CHART, "utf8"), neosoul, {
    mode: "jam",
    passes: 2,
    seed,
    meter: THREE,
  });
  const notes = one.events.filter((event) => event.kind === "note" && !event.slur);
  const music = one.plan.bars.filter((bar) => bar.kind === "music" && !bar.ending);
  // The clip: the first pass and two bars of the second, 45 seconds at most.
  const pass = music.filter((bar) => bar.pass === music[0]!.pass).length;
  const stop = music[Math.min(music.length - 1, pass + 2)]!;
  const at = (pick: (note: (typeof notes)[number]) => boolean) =>
    new Set(notes.filter(pick).map((note) => note.tick));
  const kick = at((note) => note.seat === "drums" && /kick/i.test(note.voice ?? ""));
  const snare = at(
    (note) => note.seat === "drums" && /snare|cross/i.test(note.voice ?? "") && note.velocity > 50,
  );
  const bass = at((note) => note.seat === "bass");
  const strikes = [
    ...at(
      (note) => note.seat === "chords" && note.tick >= music[0]!.start && note.tick < stop.start,
    ),
  ];
  const together = strikes.filter((tick) => kick.has(tick) || bass.has(tick)).length;
  const alone = strikes.filter(
    (tick) => tick % (PPQ / 2) !== 0 && !kick.has(tick) && !bass.has(tick) && !snare.has(tick),
  ).length;
  return {
    read: {
      "strikes landing with the kick or a bass note": `${together} of ${strikes.length}`,
      "strikes alone on a swung sixteenth": `${alone} of ${strikes.length}`,
    },
    seconds: Math.min(45, secondsAt(one.plan, stop.start)),
    tempo: one.plan.tempo,
  };
}

if (phase !== "page") {
  if (!PHASES.includes(phase)) throw new Error(`a phase: ${PHASES.join(", ")} or page`);
  const kept: Record<string, Read> = {};
  for (const { seed } of TAKES) {
    const { read, seconds } = measured(seed);
    kept[seed] = read;
    const file = `${phase}-${seed}`;
    if (process.argv.includes("text=1")) continue;
    const { path } = await renderAudio(`three-neosoul-restrike-${file}`, {
      chartAt: `/${CHART}`,
      style: "neosoul",
      seed: String(seed),
      passes: "2",
      meter: "3/4",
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

const cell = (label: string, one: Phase, seed: number) =>
  `<tr><td><b>${label}</b><br><audio controls preload="none" src="${one}-${seed}.mp3"></audio></td><td class="m">${Object.entries(
    was[one][seed] ?? {},
  )
    .map(([measure, value]) => `${measure}: <b>${value}</b>`)
    .join("<br>")}</td></tr>`;

const { tempo } = measured(1);
const page = `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Neo-soul in three: where the Rhodes re-strikes</title>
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
<h1>Neo-soul in three: where the Rhodes re-strikes</h1>
<p>For issue #2342. No lean in any clip. At the working level the Rhodes's main figure in
three is a chord on the One and one lazy re-strike. Merged, the re-strike is on the "and"
of 2. Here it is on the "a" of 2 beside that: the place the style's notes give it and
4/4 plays it, where the kick's pickup and the bass's lazy re-strike fall when their
sections have them. Where they do not, the Rhodes is alone there on a swung sixteenth.</p>
<p><b>What this page asks you:</b> the "a" of 2 or the "and" of 2? The third take is the
one to judge the "a" by: nothing is under it.</p>
${TAKES.map(
  ({
    seed,
    under,
  }) => `<h2>Seed ${seed} <small>(${under}; the four-chord song in 3/4, ${tempo} bpm)</small></h2>
<table>
${cell('The "and" of 2, as merged', "and", seed)}
${cell('The "a" of 2', "a", seed)}
</table>`,
).join("\n")}
<p><small>Each clip is the first pass and two bars of the second, and the numbers beside it
are of those bars. A third of sections draw this figure; the other two figures are the same
in both.</small></p>
`;
writeFileSync(`${out}/index.html`, page);
console.log(`${out}/index.html`);
