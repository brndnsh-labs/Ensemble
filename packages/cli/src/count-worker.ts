// One style's takes for `ensemble count` (`commands/count.ts`), in a process of its own:
// node count-worker.ts '<job as JSON>'. Its answer, a `Counted` as one line of JSON, goes to
// file descriptor 3, so a query may print what it likes.
//
// The engine and the styles are the ones under the job's tree, whoever asks for them by
// name: this file, the styles, and the query. That is how one query counts two commits.
// A take is dropped as soon as it is counted, so a style's 3,000 takes cost the memory of one.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { StylePack, Take, TakeOptions } from "@ensemble/engine";

/** What the command asks of a worker. */
export interface Job {
  /** The root of the tree whose band plays: `packages/engine`, `packages/styles`, `library`. */
  readonly tree: string;
  /** The query's file, an absolute path. */
  readonly query: string;
  readonly style: string;
  readonly seeds: readonly number[];
  readonly passes: number;
  /** The chart's own tempo, the style's usual one (as the app plays a borrowed chart), or each. */
  readonly tempo: "chart" | "style" | "both";
  readonly energy?: number;
}

/** What a query is handed: one take, and what it was made from. */
export interface Jam {
  readonly style: StylePack;
  readonly chart: { readonly file: string; readonly text: string };
  readonly options: TakeOptions;
  readonly take: Take;
}

/**
 * A query's answer for one take: each thing it found, as a line that says where ("bar 97: E5
 * over G7, on to D5"), and how many places it looked, if that means something.
 */
export interface Found {
  readonly hits: readonly string[];
  readonly judged?: number;
}

/** A worker's answer. `missing`: the tree has no such style. */
export interface Counted {
  readonly style: string;
  readonly missing?: true;
  readonly takes: number;
  readonly judged: number;
  /** Every hit, its take named first: style, chart, seed, tempo. */
  readonly hits: readonly string[];
  /** What each take was asked for (chart and options) and a digest of its events, to tell which takes differ between two trees. */
  readonly digests: readonly (readonly [string, string])[];
  /** The most memory the process held, in megabytes. */
  readonly peakMb: number;
}

const job = JSON.parse(process.argv[2] ?? "") as Job;

const packages = new Map(
  ["engine", "styles"].map((name) => [
    `@ensemble/${name}`,
    pathToFileURL(join(job.tree, "packages", name, "src", "index.ts")).href,
  ]),
);
registerHooks({
  resolve(specifier, context, next) {
    const url = packages.get(specifier);
    return url ? { url, shortCircuit: true } : next(specifier, context);
  },
});

const { parse, render, tempoRange } = await import("@ensemble/engine");
const { styleById } = await import("@ensemble/styles");
const loaded = (await import(pathToFileURL(job.query).href)) as { default?: unknown };
if (typeof loaded.default !== "function")
  throw new Error(`${job.query}: a query's default export is a function of a take`);
const query = loaded.default as (jam: Jam) => Found;

const style = styleById(job.style);
const hits: string[] = [];
const digests: [string, string][] = [];
let [takes, judged] = [0, 0];

function count(file: string, text: string, options: TakeOptions): number {
  const take = render(text, style!, options);
  const energy = job.energy === undefined ? "" : ` energy ${job.energy}`;
  const name = `${job.style} ${file} seed ${options.seed} tempo ${take.plan.tempo}${energy}`;
  const found = query({ style: style!, chart: { file, text }, options, take });
  if (!Array.isArray(found?.hits))
    throw new Error(`${job.query}: a query returns { hits: string[], judged?: number }`);
  takes++;
  judged += found.judged ?? 0;
  for (const hit of found.hits) hits.push(`${name}: ${hit}`);
  const digest = createHash("sha1").update(JSON.stringify(take.events)).digest("hex").slice(0, 16);
  digests.push([`${file} ${JSON.stringify(options)}`, digest]);
  return take.plan.tempo;
}

if (style) {
  const dir = join(job.tree, "library");
  const charts = readdirSync(dir)
    .filter((file) => file.endsWith(".chart"))
    .sort();
  for (const file of charts) {
    const text = readFileSync(join(dir, file), "utf8");
    const usual = tempoRange(style, parse(text).chart.meter).default;
    for (const seed of job.seeds) {
      const options: TakeOptions = {
        mode: "jam",
        passes: job.passes,
        solo: true,
        seed,
        ...(job.energy === undefined ? {} : { energy: job.energy }),
      };
      const own = job.tempo === "style" ? undefined : count(file, text, options);
      // The same tempo is the same take: it is counted once.
      if (job.tempo !== "chart" && own !== usual) count(file, text, { ...options, tempo: usual });
    }
  }
}

const counted: Counted = {
  style: job.style,
  ...(style ? {} : { missing: true as const }),
  takes,
  judged,
  hits,
  digests,
  peakMb: Math.round(process.resourceUsage().maxRSS / 1024),
};
writeSync(3, `${JSON.stringify(counted)}\n`);
