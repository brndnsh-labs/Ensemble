// The standing rules a machine can hold, beside the ones biome holds (`pnpm lint` runs both).
// Each was a sentence in CLAUDE.md, docs/TESTING.md or the pipeline's doctrine. Here it fails
// instead of being read. A rule that needs judgment is not here: it is still a sentence.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { STYLES } from "../packages/styles/src/index.ts";
import { corpus } from "../test/corpus.ts";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const here = (path: string) => existsSync(new URL(path, root));

function git(...args: string[]): string | null {
  try {
    return execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

/** Every file git knows or would add: what a commit could publish. */
const files = (git("ls-files", "--cached", "--others", "--exclude-standard") ?? "")
  .split("\n")
  .filter((path) => path !== "" && here(path));
const under = (prefix: string, ...ends: string[]) =>
  files.filter(
    (path) =>
      path.startsWith(prefix) && (ends.length === 0 || ends.some((end) => path.endsWith(end))),
  );

const broken: string[] = [];
/** Every line of a file a pattern matches, reported under one rule. */
function lines(path: string, pattern: RegExp, rule: string, skip?: (line: string) => boolean) {
  read(path)
    .split("\n")
    .forEach((line, i) => {
      const hit = pattern.exec(line);
      if (hit && !skip?.(line)) broken.push(`${path}:${i + 1}: ${rule} (${hit[0].trim()})`);
    });
}

const ids = STYLES.map((style) => style.id).join("|");

// ── Styles are data: the engine names no style. ──
for (const path of under("packages/engine/src/", ".ts"))
  lines(
    path,
    new RegExp(`(["'\`])(${ids})\\1`),
    "the engine names a style: a style is data, so this is a concept the engine is missing",
  );

// ── The audio package knows nothing about music. ──
for (const path of under("packages/audio/src/", ".ts"))
  lines(
    path,
    new RegExp(`\\b(chord|voicing|swing|${ids})\\b`, "i"),
    "the audio package speaks of music: it plays sounds at times and knows no theory",
  );

// ── Tests are rationed (docs/TESTING.md): where they live, and what they may not use. ──
const JOURNEYS = 6;
const specs = files.filter((path) => /\.spec\.[jt]sx?$/.test(path));
for (const path of specs)
  if (path !== "smoke/app.spec.ts")
    broken.push(`${path}: a Playwright spec outside smoke/app.spec.ts (docs/TESTING.md, kind 4)`);
if (here("smoke/app.spec.ts")) {
  const journeys = read("smoke/app.spec.ts").match(/^test\(/gm)?.length ?? 0;
  if (journeys > JOURNEYS)
    broken.push(
      `smoke/app.spec.ts: ${journeys} journeys; the list in docs/TESTING.md is fixed at ${JOURNEYS}`,
    );
}
for (const path of files.filter((path) => /\.test\.[jt]sx?$/.test(path))) {
  if (!/^test\/[^/]+$/.test(path))
    broken.push(`${path}: a test outside test/: the whole suite is there (docs/TESTING.md)`);
  lines(path, /import\s*\{[^}]*\bmock\b[^}]*\}\s*from\s*"node:test"/, "a mock (rule 2)");
  lines(path, /\b(test|it|describe)\.(only|skip|todo)\(/, "a test switched off or run alone");
}

// ── docs/CHART_FORMAT.md is a spec: each bar line in an example is in the corpus. ──
const squeeze = (text: string) => text.replace(/\s+/g, " ").trim();
const rows = corpus.map((row) => squeeze(row.text));
if (here("docs/CHART_FORMAT.md")) {
  let fenced = false;
  read("docs/CHART_FORMAT.md")
    .split("\n")
    .forEach((line, i) => {
      if (line.startsWith("```")) fenced = !fenced;
      else if (fenced && line.startsWith("|") && line.lastIndexOf("|") > 0) {
        const bars = squeeze(line.slice(0, line.lastIndexOf("|") + 1));
        if (!rows.some((row) => row.includes(bars)))
          broken.push(`docs/CHART_FORMAT.md:${i + 1}: an example no corpus row has (${bars})`);
      }
    });
}

// ── What is written about the repository names things that are there. ──
const PROSE = [
  ...["CLAUDE.md", "README.md", "docs/decisions/README.md"].filter(here),
  ...files.filter((path) => /^docs\/[^/]+\.md$/.test(path)),
  ...under(".cycle/"),
  ...under(".claude/agents/"),
];
const CODE = [
  ...["packages/", "test/", "scripts/", "smoke/", "tools/", ".github/"].flatMap((prefix) =>
    under(prefix, ".ts", ".tsx", ".js", ".sh", ".grit", ".yml"),
  ),
];
const NAMED =
  /(?<![\w./-])(docs|prompts|scripts|tools|test|smoke|library|scorecard|hosting|packages|\.claude|\.cycle|\.github)\/[\w./@-]*\.(md|tsx?|js|jsonc?|sh|grit|yml|chart)\b/g;
for (const path of [...PROSE, ...CODE]) {
  // Code is held to the documents it cites; prose to every file it names.
  const cited = CODE.includes(path) ? /^(docs|prompts)\// : /./;
  read(path)
    .split("\n")
    .forEach((line, i) => {
      for (const [name] of line.matchAll(NAMED))
        if (cited.test(name) && !here(name))
          broken.push(`${path}:${i + 1}: names ${name}, which is not there`);
    });
}
const scripts = Object.keys(JSON.parse(read("package.json")).scripts as Record<string, string>);
const PNPM = ["install", "run", "exec", "outdated", "audit", "update", "add", "remove", "dlx"];
for (const path of PROSE)
  read(path)
    .split("\n")
    .forEach((line, i) => {
      for (const [, name] of line.matchAll(/\bpnpm (?:-s |--silent )?([a-z][\w:-]*)/g))
        if (!scripts.includes(name!) && !PNPM.includes(name!))
          broken.push(`${path}:${i + 1}: names \`pnpm ${name}\`, which package.json does not have`);
    });

// ── The repository is public: nothing private is in it. ──
const KNOWN = [
  /@users\.noreply\.github\.com$/,
  /^noreply@anthropic\.com$/,
  /^git@github\.com$/,
  // A sample library's author, as its licence credits them.
  /^roberto@zenvoid\.org$/,
];
const TEXT = /\.(md|tsx?|jsx?|jsonc?|ya?ml|sh|html|css|conf|chart|grit|txt|svg)$/;
for (const path of files.filter(
  (path) => TEXT.test(path) && path !== "pnpm-lock.yaml" && path !== "scripts/rules.ts",
)) {
  lines(
    path,
    /[\w.%+-]+@[\w-]+(\.[\w-]+)*\.[a-z]{2,}\b/i,
    "an email address in a public repository",
    (line) =>
      [...line.matchAll(/[\w.%+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/gi)].every(([address]) =>
        KNOWN.some((known) => known.test(address)),
      ),
  );
  lines(
    path,
    /(?<![\d.])(10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+)(?![\d.])|[\w-]+\.ts\.net\b/,
    "a private address in a public repository",
  );
}
const email = git("config", "user.email");
if (email && !KNOWN[0]!.test(email))
  broken.push(`git config user.email is ${email}: commits here carry the GitHub no-reply address`);

// ── A rendered skill is not edited: `.cycle/` is, and `cycle update` renders it. ──
if (here(".cycle/state.json")) {
  const state = JSON.parse(read(".cycle/state.json")) as { files: Record<string, string> };
  for (const [path, hash] of Object.entries(state.files)) {
    if (!here(path)) {
      broken.push(`${path}: a rendered skill is gone; \`cycle update\` writes it`);
      continue;
    }
    const body = read(path)
      .split("\n")
      .filter((line) => !line.includes("cycle:rendered"))
      .join("\n");
    if (createHash("sha256").update(body).digest("hex").slice(0, hash.length) !== hash)
      broken.push(`${path}: edited by hand; change .cycle/ and run \`cycle update\``);
  }
}

// ── A golden that moved has its line in docs/decisions/ (docs/TESTING.md, kind 3). ──
const base = git("merge-base", "HEAD", "origin/main");
if (base) {
  const moved = [
    ...(git("diff", "--name-only", base) ?? "").split("\n"),
    ...(git("ls-files", "--others", "--exclude-standard") ?? "").split("\n"),
  ];
  if (
    moved.some((path) => path.startsWith("test/goldens/")) &&
    !moved.some((path) => path.startsWith("docs/decisions/"))
  )
    broken.push("test/goldens/: a golden moved and docs/decisions/ has no line saying why");
}

if (broken.length > 0) {
  console.error(`${broken.length} of the standing rules broken:\n${broken.join("\n")}`);
  process.exit(1);
}
console.log("the standing rules hold");
