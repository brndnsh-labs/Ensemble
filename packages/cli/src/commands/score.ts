// ensemble score [chart...] --style S --seeds N: the critic's scorecard.
//
// Each measure is reported as a distribution over many takes, with the share
// inside the style's target band and the worst takes named so they can be
// rendered and listened to. With --check, a drop past the tolerance fails, and so
// does a measure that reads far fewer takes than its baseline was made of.
//
// A baseline says what `main` plays. --update writes every line that is no drop (a line
// whose share in target fell), and a drop inside tolerance where the change is sorted
// inside what he has passed; any other drop is held at the file's figures, marked with
// the issue it waits on (--issue), until --update --drops on his pass. --check fails on
// a line that differs from the live card and is not held: moved and not written.
//
// A run over a style's whole library also sorts the change in hand against what
// Brandon has passed by ear (`../passed.ts`): inside every measure's range, or
// the measures it took outside one, which is what sends a change to his ear.
// The change is what moved since the branch left main (or since --since).
//
// With --meter, the same takes are played in that meter (`ensemble render --meter`), on the
// style's 4/4 charts that read in it, and two measures more are set beside the same takes in
// 4/4: how often a seat's bar is the bar a pass earlier, and its strikes a pulse. That
// run is read, not kept: no baseline is compared or written in a meter asked for.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import type {
  Baseline,
  BaselineLine,
  Meter,
  ScoredTake,
  ScoreLine,
  TakeOptions,
} from "@ensemble/engine";
import {
  countOf,
  fits,
  MEASURES,
  METER_MEASURES,
  meterName,
  parse,
  parseMeter,
  readFewer,
  regressions,
  render,
  scorecard,
  toBaseline,
} from "@ensemble/engine";
import { STYLES, styleById, styleIds } from "@ensemble/styles";
import type { Command } from "../command.ts";
import { UsageError } from "../command.ts";
import type { EarCase, Sorted } from "../passed.ts";
import { baselineAt, CASES, git, hasHistory, readCases, sortChange } from "../passed.ts";

/**
 * The kinds of take a seed is played as, in rotation. A timed jam goes through
 * the arc; the held levels make sure the quiet and the loud vocabulary are
 * measured too, since a jam on a plain form never goes quiet.
 */
const KINDS: readonly { name: string; options: Omit<TakeOptions, "seed"> }[] = [
  { name: "jam 3 min", options: { mode: "jam", minutes: 3 } },
  { name: "jam 4 passes", options: { mode: "jam", passes: 4 } },
  { name: "quiet", options: { mode: "jam", passes: 3, energy: 0.3 } },
  { name: "loud", options: { mode: "jam", passes: 3, energy: 0.85 } },
  // The same two jams with the soloist asked for: a three-chorus solo, a chorus of rest and
  // a one-chorus solo into the ending; and a three-chorus solo that runs to the ending.
  { name: "jam 3 min, solo", options: { mode: "jam", minutes: 3, solo: true } },
  { name: "jam 4 passes, solo", options: { mode: "jam", passes: 4, solo: true } },
];

/** How far the share of takes in a target band may fall before --check fails. */
const TOLERANCE = 0.05;

/**
 * How large a share of what a measure read (its takes, or a measure of the run's cases) may
 * go before --check fails: a line read over far fewer takes can hold its figures and say less.
 */
const FEWER = 0.25;

/** The count of takes the accepted scorecards are made with: only a run of this many is set against them by ear. */
const SEEDS = 200;

/** What a change is sorted against: his verdicts, and the commit the change is measured from. */
type Passed =
  | { readonly cases: readonly EarCase[]; readonly base: string }
  | { readonly unread: string };

export const scoreCommand: Command = {
  summary: "the critic's scorecard across many seeds",
  usage:
    "[chart...] [--style S] [--seeds N] [--meter 7/8] [--baseline file.json] [--since ref] [--check | --update [--issue N] [--drops]] [--json]",
  run(args) {
    const { positionals, values } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        style: { type: "string", short: "s" },
        seeds: { type: "string", short: "n", default: String(SEEDS) },
        meter: { type: "string" },
        baseline: { type: "string", short: "b" },
        since: { type: "string" },
        check: { type: "boolean", default: false },
        update: { type: "boolean", default: false },
        issue: { type: "string" },
        drops: { type: "boolean", default: false },
        json: { type: "boolean", default: false },
      },
    });
    if ((values.issue !== undefined || values.drops) && !values.update)
      throw new UsageError("--issue and --drops go with --update");
    const issue = values.issue === undefined ? undefined : Number(values.issue);
    if (issue !== undefined && !(Number.isInteger(issue) && issue > 0))
      throw new UsageError("--issue is an issue's number");
    const seeds = Number(values.seeds);
    if (!Number.isInteger(seeds) || seeds < 1) throw new UsageError("--seeds is a whole number");
    if (values.style && !styleById(values.style)) {
      throw new UsageError(`no style "${values.style}" (styles: ${styleIds().join(", ")})`);
    }
    if (values.update && (positionals.length > 0 || seeds !== SEEDS))
      throw new UsageError(
        `--update writes a baseline, which is made from the library's charts on ${SEEDS} seeds: name no charts and no other --seeds`,
      );
    if (values.since?.startsWith("-")) throw new UsageError(`--since: no commit "${values.since}"`);
    const meter = values.meter === undefined ? undefined : parseMeter(values.meter);
    if (meter === null) throw new UsageError(`--meter: "${values.meter}" is not a meter`);
    if (meter && (values.check || values.update || values.baseline))
      throw new UsageError(
        "--meter is read, not kept: it takes no --check, --update or --baseline",
      );
    // No style named: every style that ships, each on its own charts and against its own
    // baseline. Charts named without a style are scored as the first style plays them.
    const ids = values.style
      ? [values.style]
      : positionals.length > 0 || values.baseline
        ? [STYLES[0]!.id]
        : STYLES.map((style) => style.id);
    // Only the run the accepted scorecards are made from can be set against them. The sort
    // reads the scorecard in git, not the file the run is checked against, so a baseline
    // named with --baseline does not keep it from running.
    const whole = positionals.length === 0 && seeds === SEEDS && !values.json && !meter;
    const passed = whole ? passedFrom(values.since) : null;
    let worst = 0;
    const sorted: Sorted[] = [];
    const held: Held[] = [];
    for (const id of ids) {
      if (id !== ids[0]) console.log("");
      const scored = scoreStyle(id, positionals, seeds, { ...values, issue }, passed, meter);
      worst = Math.max(worst, scored.code);
      if (scored.sorted) sorted.push(scored.sorted);
      held.push(...scored.held);
    }
    if (passed && "unread" in passed) {
      console.log(`\nagainst what he has passed by ear: not read (${passed.unread})`);
    } else if (sorted.length > 1) {
      const out = sorted.filter((s) => s.outside.length > 0).map((s) => s.style);
      console.log(
        out.length === 0
          ? "\nby ear: every style inside what he has passed"
          : `\nby ear: outside what he has passed in ${out.join(", ")} (the measures are named above)`,
      );
    }
    if (!meter) console.log(`\n${heldBlock(held)}`);
    return worst;
  },
};

/** His verdicts and the commit to measure from: where the branch left main, or the one named. */
function passedFrom(since: string | undefined): Passed {
  if (!existsSync(CASES)) return { unread: `no ${CASES} here` };
  if (!hasHistory()) return { unread: "git's history is not here to read" };
  const base = since
    ? git(["rev-parse", "--verify", "--quiet", "--end-of-options", `${since}^{commit}`])
    : git(["merge-base", "HEAD", "origin/main"]);
  if (!base) {
    if (since) throw new UsageError(`--since: no commit "${since}"`);
    return { unread: "no origin/main to measure from; name a commit with --since" };
  }
  return { cases: readCases(), base: base.trim() };
}

function scoreStyle(
  styleId: string,
  positionals: readonly string[],
  seeds: number,
  values: {
    baseline?: string;
    check: boolean;
    update: boolean;
    drops: boolean;
    issue?: number | undefined;
    json: boolean;
  },
  passed: Passed | null,
  meter?: Meter,
): { code: number; sorted?: Sorted; held: Held[] } {
  const style = styleById(styleId)!;
  {
    // No charts named: every library chart written for this style.
    const named = positionals.length > 0 ? positionals : libraryChartsFor(styleId);
    if (named.length === 0) throw new UsageError(`no charts for style "${styleId}"`);
    const texts = named
      .map((path) => ({ path, text: readFileSync(path, "utf8") }))
      // In a meter asked for: the charts written in 4/4 that read in it, so the meter is set
      // beside four and nothing else.
      .filter(({ text }) => {
        if (!meter) return true;
        const chart = parse(text).chart;
        return meterName(chart.meter) === "4/4" && fits(chart, meter).ok;
      });
    const charts = texts.map(({ path }) => path);
    if (meter) {
      if (texts.length === 0)
        throw new UsageError(`no 4/4 chart for style "${styleId}" reads in ${meterName(meter)}`);
      return { code: inMeter(style, texts, seeds, meter, values.json), held: [] };
    }

    // Seeds are spread across the charts, so the count is the number of takes.
    const takes: ScoredTake[] = [];
    for (let seed = 1; seed <= seeds; seed++) {
      const chart = texts[(seed - 1) % texts.length]!;
      const kind = KINDS[Math.floor((seed - 1) / texts.length) % KINDS.length]!;
      takes.push({
        label: `${chart.path} seed ${seed} (${kind.name})`,
        take: render(chart.text, style, { ...kind.options, seed }),
      });
    }
    const lines = scorecard(takes, MEASURES, style);

    if (values.json) console.log(JSON.stringify(lines, null, 2));
    else console.log(report(style.name, takes.length, charts.length, lines));

    const baselinePath = values.baseline ?? `scorecard/${styleId}.json`;
    // What a measure read is set against the baseline's count only on the run the baselines
    // are made from: on fewer seeds or other charts every count differs by the run's size.
    const counted = positionals.length === 0 && seeds === SEEDS;
    const live = toBaseline(lines);
    // Measured from the scorecard in git, not the one on disk: accepting a new
    // baseline must not make the change it accepts look like no change.
    const sorted =
      passed && !("unread" in passed)
        ? sortChange(styleId, passed.cases, baselineAt(passed.base, styleId) ?? {}, live)
        : undefined;
    const file = existsSync(baselinePath)
      ? (JSON.parse(readFileSync(baselinePath, "utf8")) as Baseline)
      : null;
    let code = 0;
    let kept: Baseline | null = file;
    if (values.update) {
      // The sort decides whether a small drop goes with the change; with no sort, it is held.
      const inside: Inside = sorted
        ? sorted.outside.length === 0
          ? { inside: true }
          : { inside: false, why: "a change sorted outside what he has passed" }
        : {
            inside: false,
            why: `not sorted against what he has passed (${
              passed && "unread" in passed ? passed.unread : "not the whole run of the library"
            })`,
          };
      const written = update(lines, live, file ?? {}, inside, values);
      kept = written.baseline;
      writeFileSync(baselinePath, `${JSON.stringify(written.baseline, null, 2)}\n`);
      console.log(`\nbaseline written: ${baselinePath}`);
      for (const said of written.said) console.log(said);
    } else if (file) {
      console.log(`\n${movement(lines, file, baselinePath, counted)}`);
      const problems = [
        ...regressions(lines, file, TOLERANCE),
        ...(counted
          ? readFewer(lines, file, FEWER).map((f) => `${f.id}: read ${f.now} ${f.of}, was ${f.was}`)
          : []),
      ];
      if (values.check && problems.length > 0) {
        console.error(`\nworse than the accepted baseline (${baselinePath}):`);
        for (const problem of problems) console.error(`  ${problem}`);
        code = 1;
      }
      // Only on the run the baselines are made from: on any other every figure differs.
      const unwritten = counted ? notWritten(live, file) : [];
      if (values.check && unwritten.length > 0) {
        console.error(`\nmoved and not written: run score --update (${baselinePath}):`);
        for (const line of unwritten) console.error(`  ${line}`);
        code = 1;
      }
    } else if (values.check) {
      throw new UsageError(`no baseline at ${baselinePath}; write one with --update`);
    }
    const held = heldIn(styleId, kept ?? {}, live);
    if (!sorted || !passed || "unread" in passed) return { code, held };
    console.log(`\n${byEar(sorted, lines, passed.base)}`);
    return { code, sorted, held };
  }
}

/** Whether the change in hand may carry its small drops: sorted inside, or why not. */
type Inside = { readonly inside: true } | { readonly inside: false; readonly why: string };

/** A line kept at the file's figures, waiting on his pass. */
interface Held {
  readonly style: string;
  readonly id: string;
  readonly issue: number | true;
  /** In target, as the file keeps it and as the live card has it now (null: not measured). */
  readonly kept: number | null;
  readonly now: number | null;
}

/** The figures a baseline line keeps, in the order the file writes them, without its held mark. */
function figures(line: BaselineLine): BaselineLine {
  const { held: _, ...rest } = line;
  return rest;
}

/** Whether a baseline line and the live card's say the same, figure by figure as the file stores them. */
const same = (a: BaselineLine, b: BaselineLine): boolean =>
  JSON.stringify(figures(a)) === JSON.stringify(figures(b));

/** A drop: the share in target fell, read as the file stores both. */
const isDrop = (was: BaselineLine, now: BaselineLine): boolean =>
  was.inTarget !== null && now.inTarget !== null && now.inTarget < was.inTarget;

const pct = (n: number | null) => (n === null ? "not measured" : `${(n * 100).toFixed(1)}%`);

/** Each stored figure of a line, in the order the file writes them. */
const FIGURES = ["takes", "cases", "mean", "p10", "p90", "inTarget"] as const;

/** A stored figure as the file has it; a share in target as a percentage. */
const shown = (key: (typeof FIGURES)[number], value: number | null | undefined): string =>
  value === undefined ? "none" : key === "inTarget" ? pct(value) : String(value);

/**
 * How a line moved, figure by figure as the file stores them: the figures that differ, or with
 * `always`, the mean and the share in target whether they moved or not, then any other that did.
 */
function moved(was: BaselineLine, now: BaselineLine, always = false): string {
  const out: string[] = [];
  for (const key of FIGURES) {
    const keep = always && (key === "mean" || (key === "inTarget" && was.inTarget !== null));
    if (!keep && was[key] === now[key]) continue;
    const name = key === "inTarget" ? "in target" : key;
    out.push(`${name} ${shown(key, was[key])} -> ${shown(key, now[key])}`);
  }
  return out.join(", ");
}

/**
 * The baseline `--update` writes. Every line that is no drop gets the live card's figures, and so
 * does a drop inside tolerance that goes with a change sorted inside what he has passed. Any other
 * drop, and a line reading far fewer takes, is held at the file's figures; a line already held
 * stays held while it is still a drop, whatever the sort says. A measure the file lacks is written;
 * one the card no longer has is kept (and fails `--check`). `--drops` writes the held lines and
 * takes out the gone measures; `--drops --issue <n>` writes only the lines held under #n.
 */
function update(
  lines: readonly ScoreLine[],
  live: Baseline,
  file: Baseline,
  inside: Inside,
  values: { drops: boolean; issue?: number | undefined },
): { baseline: Baseline; said: string[] } {
  const raw = new Map(lines.map((line) => [line.id, line]));
  const fewer = new Map(readFewer(lines, file, FEWER).map((f) => [f.id, f]));
  const out: Record<string, BaselineLine> = {};
  const written: string[] = [];
  const accepted: string[] = [];
  const held: string[] = [];
  const thinner: string[] = [];
  const still: string[] = [];
  const passed: string[] = [];
  const cleared: string[] = [];
  // --drops alone releases every hold; with --issue, only the holds under that issue.
  const releases = (was: BaselineLine) =>
    values.drops && (values.issue === undefined || was.held === values.issue);
  // A plain --update marks what it newly holds with --issue; --drops --issue names what it releases.
  const mark = values.drops ? true : (values.issue ?? true);
  const issueOf = (held: number | true | undefined) =>
    held === undefined || held === true ? "no issue named" : `#${held}`;
  for (const [id, now] of Object.entries(live)) {
    const was = file[id];
    if (!was) {
      out[id] = now;
      written.push(`  ${id}: new, mean ${now.mean}, in target ${pct(now.inTarget)}`);
      continue;
    }
    const few = fewer.get(id);
    const drop = isDrop(was, now);
    if (!drop && !few) {
      out[id] = now;
      if (was.held !== undefined) cleared.push(`  ${id}: ${moved(was, now, true)}`);
      else if (!same(was, now)) written.push(`  ${id}: ${moved(was, now, true)}`);
      continue;
    }
    const move = moved(was, now, true);
    // Past tolerance as `--check` reads it: the live share against the file's.
    const line = raw.get(id)!;
    const past = drop && line.inTarget !== null && line.inTarget < was.inTarget! - TOLERANCE;
    const hold = () => {
      out[id] = { ...figures(was), held: was.held ?? mark };
    };
    if (releases(was)) {
      out[id] = now;
      passed.push(`  ${id}: ${move}`);
    } else if (was.held !== undefined) {
      hold();
      still.push(`  ${id}: ${move} (${issueOf(was.held)})`);
    } else if (few) {
      hold();
      thinner.push(`  ${id}: read ${few.now} ${few.of}, was ${few.was}`);
    } else if (inside.inside && !past) {
      out[id] = now;
      accepted.push(`  ${id}: ${move}`);
    } else {
      hold();
      held.push(`  ${id}: ${move}${past ? " (past tolerance: --check fails on it)" : ""}`);
    }
  }
  const gone: string[] = [];
  for (const [id, was] of Object.entries(file)) {
    if (live[id]) continue;
    if (values.drops && values.issue === undefined)
      gone.push(`  ${id}: no longer measured, taken out`);
    else {
      out[id] = was;
      gone.push(`  ${id}: no longer measured, kept (--check fails on it; --drops takes it out)`);
    }
  }
  const said: string[] = [];
  const block = (title: string, items: readonly string[]) => {
    if (items.length > 0) said.push(title, ...items);
  };
  const on = mark === true ? "" : `, waiting on #${mark}`;
  block("written:", written);
  block(
    "accepted with the change (a drop inside tolerance, sorted inside what he has passed):",
    accepted,
  );
  block(
    `held at the file's figures (${inside.inside ? "past tolerance" : inside.why}${on}):`,
    held,
  );
  block(
    `held at the file's figures, reading far fewer (--check fails on it; --drops writes it${on}):`,
    thinner,
  );
  block(
    `written on his pass (--drops${values.issue === undefined ? "" : ` --issue ${values.issue}`}):`,
    passed,
  );
  block("still held, and still a drop (--drops writes it):", still);
  block("held no more (no longer a drop), written:", cleared);
  block("measures gone:", gone);
  return { baseline: out, said };
}

/** The lines of the live card the file does not say and does not hold: moved and not written. */
function notWritten(live: Baseline, file: Baseline): string[] {
  const out: string[] = [];
  for (const [id, now] of Object.entries(live)) {
    const was = file[id];
    if (!was) out.push(`${id}: not in the baseline`);
    else if (was.held === undefined && !same(was, now)) out.push(`${id}: ${moved(was, now)}`);
  }
  return out;
}

function heldIn(style: string, file: Baseline, live: Baseline): Held[] {
  return Object.entries(file)
    .filter(([, was]) => was.held !== undefined)
    .map(([id, was]) => ({
      style,
      id,
      issue: was.held!,
      kept: was.inTarget,
      now: live[id]?.inTarget ?? null,
    }));
}

/** Every run names the lines held and the issue each waits on. */
function heldBlock(held: readonly Held[]): string {
  if (held.length === 0) return "held: none";
  return [
    "held at the file's figures, waiting on his pass:",
    ...held.map(
      (h) =>
        `  ${h.style} ${h.id}: in target ${pct(h.kept)} kept, ${pct(h.now)} now (${
          h.issue === true ? "no issue named" : `#${h.issue}`
        })`,
    ),
  ].join("\n");
}

/**
 * A style's scorecard on its 4/4 charts played in a meter, with the measures of a seat in a
 * meter beside the same takes in 4/4. Read, not kept.
 */
function inMeter(
  style: NonNullable<ReturnType<typeof styleById>>,
  texts: readonly { readonly path: string; readonly text: string }[],
  seeds: number,
  meter: Meter,
  json: boolean,
): number {
  const played: ScoredTake[] = [];
  const own: ScoredTake[] = [];
  for (let seed = 1; seed <= seeds; seed++) {
    const chart = texts[(seed - 1) % texts.length]!;
    const kind = KINDS[Math.floor((seed - 1) / texts.length) % KINDS.length]!;
    const label = `${chart.path} seed ${seed} (${kind.name})`;
    played.push({ label, take: render(chart.text, style, { ...kind.options, seed, meter }) });
    own.push({ label, take: render(chart.text, style, { ...kind.options, seed }) });
  }
  const lines = scorecard(played, [...MEASURES, ...METER_MEASURES], style);
  const beside = scorecard(own, METER_MEASURES, style);
  if (json) {
    console.log(JSON.stringify({ meter: meterName(meter), lines, own: beside }, null, 2));
    return 0;
  }
  console.log(report(`${style.name} in ${meterName(meter)}`, played.length, texts.length, lines));
  const there = new Map(lines.map((line) => [line.id, line]));
  console.log(`\nin ${meterName(meter)}, beside the same takes in 4/4:`);
  for (const line of beside) {
    const now = there.get(line.id);
    const f = (value: number | undefined) =>
      value === undefined ? "not measured" : format(value, line.unit);
    console.log(`  ${line.id}: ${f(now?.mean)}, and ${f(line.mean)} in 4/4`);
  }
  console.log("\nnot set against a baseline: nothing is accepted in a meter asked for");
  return 0;
}

function libraryChartsFor(styleId: string): string[] {
  const dir = "library";
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith(".chart"))
    .sort()
    .map((file) => `${dir}/${file}`)
    .filter((path) =>
      new RegExp(`^style:\\s*${styleId}\\s*$`, "m").test(readFileSync(path, "utf8")),
    );
}

function format(value: number, unit: ScoreLine["unit"]): string {
  return unit === "share" ? `${(value * 100).toFixed(0)}%` : value.toFixed(2);
}

function band(line: ScoreLine): string {
  const target = line.target;
  if (!target) return "(reported only)";
  const low = target.min === undefined ? "" : format(target.min, line.unit);
  const high = target.max === undefined ? "" : format(target.max, line.unit);
  const range = low && high ? `${low} to ${high}` : low ? `at least ${low}` : `at most ${high}`;
  return `${range} (${target.kind})`;
}

function report(style: string, takes: number, charts: number, lines: readonly ScoreLine[]): string {
  const out = [`${style}: ${takes} takes over ${charts} ${charts === 1 ? "chart" : "charts"}`, ""];
  for (const line of lines) {
    const f = (value: number) => format(value, line.unit);
    const inBand =
      line.inTarget === null
        ? ""
        : `   in target: ${(line.inTarget * 100).toFixed(0)}% of ${line.takes} takes`;
    out.push(`${line.id}`);
    out.push(`  ${line.says}`);
    out.push(`  target ${band(line)}${inBand}`);
    out.push(
      `  mean ${f(line.mean)}   lowest ${f(line.min)}   1 in 10 below ${f(line.p10)}   middle ${f(line.median)}   1 in 10 above ${f(line.p90)}   highest ${f(line.max)}`,
    );
    if (line.pooled !== null) out.push(`  all cases together: ${f(line.pooled)}`);
    // Worth naming: takes outside the band, or with no band the costliest takes.
    if (line.inTarget === null ? line.lowerIsBetter : line.inTarget < 1) {
      for (const worst of line.worst) out.push(`  worst: ${f(worst.value)}  ${worst.label}`);
    }
    out.push("");
  }
  return out.join("\n").trimEnd();
}

function movement(
  lines: readonly ScoreLine[],
  baseline: Baseline,
  path: string,
  counted: boolean,
): string {
  const out = [`against the accepted baseline (${path}):`];
  const fewer = new Set(readFewer(lines, baseline, FEWER).map((f) => f.id));
  const uncounted: string[] = [];
  for (const line of lines) {
    const was = baseline[line.id];
    if (!was) {
      out.push(`  ${line.id}: new`);
      continue;
    }
    const count = countOf(was);
    if (!count) uncounted.push(line.id);
    const moved = Math.abs(line.mean - was.mean) > 0.005;
    const share =
      was.inTarget !== null &&
      line.inTarget !== null &&
      Math.abs(line.inTarget - was.inTarget) > 0.005;
    const thinner = counted && fewer.has(line.id);
    if (!moved && !share && !thinner) continue;
    const f = (value: number) => format(value, line.unit);
    const target =
      was.inTarget === null || line.inTarget === null
        ? ""
        : `, in target ${(was.inTarget * 100).toFixed(0)}% -> ${(line.inTarget * 100).toFixed(0)}%`;
    const now = count && (count.of === "cases" ? line.cases : line.takes);
    const read =
      counted && count && now !== count.n
        ? `, ${count.of} read ${count.n} -> ${now}${thinner ? " (far fewer)" : ""}`
        : "";
    const held =
      was.held === undefined
        ? ""
        : ` (held, ${was.held === true ? "no issue named" : `waiting on #${was.held}`})`;
    out.push(`  ${line.id}: mean ${f(was.mean)} -> ${f(line.mean)}${target}${read}${held}`);
  }
  // On a smaller run a measure can have no take to read only because the run is small.
  const measured = new Set(lines.map((line) => line.id));
  for (const id of Object.keys(baseline)) {
    if (counted && !measured.has(id))
      out.push(`  ${id}: no longer measured (no take has it to read)`);
  }
  if (out.length === 1) out.push("  no movement");
  if (!counted) {
    out.push(
      `  what each measure read, and the measures no take had, not set against the baseline: it is made from the library on ${SEEDS} seeds`,
    );
  } else if (uncounted.length > 0) {
    out.push(
      `  no count of what was read in the baseline for ${uncounted.join(", ")}: not compared`,
    );
  }
  return out.join("\n");
}

/** The change in hand, sorted against what he has passed: inside, or the measures it took outside. */
function byEar(sorted: Sorted, lines: readonly ScoreLine[], base: string): string {
  const units = new Map(lines.map((line) => [line.id, line.unit]));
  const f = (id: string, value: number) => {
    const unit = units.get(id) ?? "ratio";
    // A share's range is widened past nought or the whole only on paper.
    return format(unit === "share" ? Math.min(1, Math.max(0, value)) : value, unit);
  };
  const out = [
    `against what he has passed by ear (${CASES}; the change is what moved since ${base.slice(0, 8)}):`,
  ];
  if (sorted.passes === 0) out.push("  no verdict of passed is recorded for this style");
  if (sorted.outside.length === 0) {
    out.push(
      sorted.moved === 0
        ? "  inside what was passed: nothing moved"
        : `  inside what was passed: ${sorted.moved} ${sorted.moved === 1 ? "measure" : "measures"} moved, none out of its range`,
    );
  } else {
    out.push("  outside what was passed, for his ear:");
    for (const o of sorted.outside) {
      const now = o.now === null ? "" : f(o.id, o.now);
      const passes = o.range ? `${o.range.passes} ${o.range.passes === 1 ? "pass" : "passes"}` : "";
      const range = o.range
        ? `${f(o.id, o.range.low)} to ${f(o.id, o.range.high)} (${passes})`
        : "";
      const was = o.was === null ? "" : f(o.id, o.was);
      const says = {
        toward: o.fence
          ? `${now}, back toward the ${f(o.id, o.fence.refused)} he refused (${o.fence.case}); the nearest he has passed is ${f(o.id, o.fence.nearest)}; was ${was}`
          : "",
        left: `${now}, passed from ${range}; was ${was}`,
        further: `${now}, further outside ${range}; was ${was}`,
        unvouched: `${now}, was ${was}; no pass of his covers this measure`,
        new: `${now}, new with this change: no band he has passed had it`,
        gone: `no longer measured (no take has it to read); was ${was}`,
      }[o.why];
      out.push(`    ${o.id}: ${says}`);
    }
  }
  if (sorted.already.length > 0) {
    out.push(`  outside before this change, and no further for it: ${sorted.already.join(", ")}`);
  }
  return out.join("\n");
}
