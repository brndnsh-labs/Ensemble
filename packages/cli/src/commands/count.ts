// ensemble count <query.ts> [--base REF] [--styles a,b] [--seeds 1-20] [--passes 4]
//   [--tempo chart|style|both] [--energy 0..1] [--show N] [--jobs N]:
// how often the band does a thing, by style, over every library chart, with the takes named.
//
// A change to a player is measured before and after it (#2449, #2450), and a property is pinned
// on the takes that broke its rule. This is that measurement, made once. The query is a file
// the caller writes, anywhere (under `out/` for a count nobody keeps):
//
//   import { PPQ } from "@ensemble/engine";
//   export default ({ take }) => {
//     const solo = take.events.filter((e) => e.kind === "note" && e.seat === "solo");
//     const long = solo.filter((note) => note.duration > 4 * PPQ);
//     return { judged: solo.length, hits: long.map((note) => `tick ${note.tick}: ${note.pitch}`) };
//   };
//
// It is handed `{ style, chart: { file, text }, options, take }` and returns `{ hits, judged? }`
// (`count-worker.ts`, `Jam` and `Found`). Every style plays every library chart: a jam of
// `--passes` passes with the soloist on each seed, at the chart's own tempo and at the style's
// usual one where that differs (the app plays a borrowed chart at the style's). `--energy` holds
// the level. With `--base`, the same query counts that commit's engine, styles and library
// beside the working tree's, and says how many takes differ.
//
// A style is a process, at most `--jobs` at once, and a take is dropped once counted.

import type { ChildProcess } from "node:child_process";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { styleIds } from "@ensemble/styles";
import type { Command } from "../command.ts";
import { UsageError } from "../command.ts";
import type { Counted, Job } from "../count-worker.ts";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const WORKER = fileURLToPath(new URL("../count-worker.ts", import.meta.url));

function seedsOf(value: string): number[] {
  const match = /^(\d+)(?:-(\d+))?$/.exec(value.trim());
  const first = Number(match?.[1]);
  const last = Number(match?.[2] ?? match?.[1]);
  if (!match || first < 1 || last < first)
    throw new UsageError(`--seeds is a seed or a range of seeds (7, or 1-20), not "${value}"`);
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

function wholeNumber(flag: string, value: string, least: number): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < least)
    throw new UsageError(`--${flag} is a whole number, ${least} or more, not "${value}"`);
  return n;
}

/** The commit's engine, styles and library, unpacked where the workers can read them. */
function treeAt(ref: string, into: string): string {
  let commit: string;
  try {
    commit = execFileSync("git", ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], {
      cwd: ROOT,
      encoding: "utf8",
    }).trim();
  } catch {
    throw new UsageError(`--base: no commit "${ref}"`);
  }
  const tar = join(into, "base.tar");
  const paths = ["packages/engine", "packages/styles", "library"];
  execFileSync("git", ["archive", "--format=tar", "-o", tar, commit, ...paths], { cwd: ROOT });
  execFileSync("tar", ["-xf", tar, "-C", into]);
  rmSync(tar);
  return commit;
}

/** A worker that did not finish: the query threw, or the commit's engine cannot be counted. */
class CountFailed extends Error {}

const running = new Set<ChildProcess>();

function work(job: Job): Promise<Counted> {
  return new Promise((done, failed) => {
    const child = spawn(process.execPath, [WORKER, JSON.stringify(job)], {
      // What a query prints goes to stderr with the progress; the answer has a pipe of its own.
      stdio: ["ignore", 2, "inherit", "pipe"],
    });
    running.add(child);
    let out = "";
    child.stdio[3]!.on("data", (chunk: Buffer) => {
      out += chunk.toString("utf8");
    });
    child.on("error", (error) => {
      running.delete(child);
      failed(new CountFailed(`counting ${job.style}: ${error.message}`));
    });
    child.on("close", (code, signal) => {
      running.delete(child);
      const how = signal ? `was stopped by ${signal}` : `ended with exit code ${code}`;
      if (code !== 0) return failed(new CountFailed(`counting ${job.style}: its process ${how}`));
      try {
        done(JSON.parse(out) as Counted);
      } catch {
        failed(new CountFailed(`counting ${job.style}: its process gave no answer`));
      }
    });
  });
}

/** Runs every job, `jobs` at a time, in the order given. */
async function all<T, R>(items: readonly T[], jobs: number, run: (item: T) => Promise<R>) {
  const results = new Array<R>(items.length);
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const at = next++;
      results[at] = await run(items[at]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, items.length) }, lane));
  return results;
}

const n = (value: number) => value.toLocaleString("en-US");

function table(rows: readonly (readonly string[])[]): string {
  const widths = rows[0]!.map((_, c) => Math.max(...rows.map((row) => row[c]!.length)));
  return rows
    .map((row) =>
      row
        .map((cell, c) => (c === 0 ? cell.padEnd(widths[c]!) : cell.padStart(widths[c]!)))
        .join("  ")
        .trimEnd(),
    )
    .join("\n");
}

export const countCommand: Command = {
  summary:
    "count what a query finds in every library chart, by style, with the takes named; beside another commit with --base",
  usage:
    "<query.ts> [--base REF] [--styles a,b] [--seeds 1-20] [--passes 4] [--tempo chart|style|both] [--energy 0..1] [--show N] [--jobs N]",
  async run(args) {
    const { positionals, values } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        base: { type: "string" },
        styles: { type: "string" },
        seeds: { type: "string", default: "1-20" },
        passes: { type: "string", short: "p", default: "4" },
        tempo: { type: "string", short: "t", default: "both" },
        energy: { type: "string", short: "e" },
        show: { type: "string", default: "3" },
        jobs: { type: "string", default: "4" },
      },
    });
    const [path] = positionals;
    if (path === undefined) throw new UsageError("which query? Give a file that exports one.");
    const query = resolve(path);
    if (!existsSync(query)) throw new UsageError(`cannot read ${path}`);
    const known = styleIds();
    const styles = values.styles ? values.styles.split(",").map((id) => id.trim()) : [...known];
    for (const id of styles)
      if (!known.includes(id)) throw new UsageError(`no style "${id}" (${known.join(", ")})`);
    const { tempo } = values;
    if (tempo !== "chart" && tempo !== "style" && tempo !== "both")
      throw new UsageError(`--tempo is chart, style or both, not "${tempo}"`);
    const energy = values.energy === undefined ? undefined : Number(values.energy);
    if (energy !== undefined && !(energy >= 0 && energy <= 1))
      throw new UsageError(`--energy is a level from 0 to 1, not "${values.energy}"`);
    const seeds = seedsOf(values.seeds);
    const passes = wholeNumber("passes", values.passes, 1);
    const show = wholeNumber("show", values.show, 0);
    const jobs = Math.min(wholeNumber("jobs", values.jobs, 1), availableParallelism());

    const started = Date.now();
    const scratch = values.base === undefined ? undefined : mkdtempSync(join(tmpdir(), "count-"));
    const stop = () => {
      for (const child of running) child.kill();
      if (scratch) rmSync(scratch, { recursive: true, force: true });
      process.exit(130);
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    try {
      const commit = scratch && values.base ? treeAt(values.base, scratch) : undefined;
      const sides = [
        ...(scratch ? [{ name: "base", tree: scratch }] : []),
        { name: "now", tree: ROOT },
      ];
      const asked = sides.flatMap((side) =>
        styles.map((style) => ({ side: side.name, style, tree: side.tree })),
      );
      const counted = await all(asked, jobs, async ({ side, style, tree }) => {
        const result = await work({
          tree,
          query,
          style,
          seeds,
          passes,
          tempo,
          ...(energy === undefined ? {} : { energy }),
        });
        const seconds = Math.round((Date.now() - started) / 1000);
        console.error(
          `  ${style}${scratch ? ` (${side})` : ""}: ${n(result.takes)} takes, ${seconds} s in`,
        );
        return { side, ...result };
      });
      const of = (side: string, style: string) =>
        counted.find((one) => one.side === side && one.style === style)!;

      const tempos = {
        chart: "the chart's tempo",
        style: "the style's usual tempo",
        both: "the chart's tempo and the style's usual one",
      }[tempo];
      const range =
        seeds.length === 1 ? `seed ${seeds[0]}` : `seeds ${seeds[0]} to ${seeds.at(-1)}`;
      console.log(
        `${path}: every library chart, a ${passes}-pass jam with the soloist, ${range}, at ${tempos}${energy === undefined ? "" : `, held at ${energy}`}`,
      );
      if (commit) console.log(`base ${commit.slice(0, 8)} beside the working tree`);
      console.log("");

      let unpaired = 0;
      const rows: string[][] = [
        commit
          ? ["style", "takes", "judged", "hits", "base: judged", "hits", "takes that differ"]
          : ["style", "takes", "judged", "hits"],
      ];
      for (const style of styles) {
        const now = of("now", style);
        const row = [style, n(now.takes), n(now.judged), n(now.hits.length)];
        if (commit) {
          const base = of("base", style);
          if (base.missing) row.push("no such style", "", "");
          else {
            const before = new Map(base.digests);
            const paired = now.digests.filter(([asked]) => before.has(asked));
            const differ = paired.filter(([asked, digest]) => before.get(asked) !== digest).length;
            unpaired += now.digests.length + base.digests.length - 2 * paired.length;
            row.push(n(base.judged), n(base.hits.length), n(differ));
          }
        }
        rows.push(row);
      }
      console.log(table(rows));
      if (unpaired > 0)
        console.log(
          `${n(unpaired)} takes are on one side only (a chart, or a style's usual tempo, the other does not have) and are not among the takes that differ`,
        );

      if (show > 0) {
        for (const side of sides) {
          for (const style of styles) {
            const { hits } = of(side.name, style);
            if (hits.length === 0) continue;
            const shown = hits.length > show ? `, the first ${show}` : "";
            console.log(`\n${style}${commit ? `, ${side.name}` : ""} (${n(hits.length)}${shown}):`);
            for (const hit of hits.slice(0, show)) console.log(`  ${hit}`);
          }
        }
      }
      const seconds = Math.round((Date.now() - started) / 1000);
      const peak = Math.max(...counted.map((one) => one.peakMb));
      console.log(
        `\n${seconds} s on the clock; a style's process held ${n(peak)} MB at most, ${Math.min(jobs, asked.length)} at a time`,
      );
      return 0;
    } catch (error) {
      // The other styles are stopped: one answer missing, the table would not be the count.
      for (const child of running) child.kill();
      if (!(error instanceof CountFailed)) throw error;
      console.error(`ensemble count: ${error.message}`);
      return 1;
    } finally {
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
      if (scratch) rmSync(scratch, { recursive: true, force: true });
    }
  },
};
