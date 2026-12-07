# Ensemble

A browser-based generative backing band. `docs/BRIEF.md` says what it is for and what it must not become.

## Standing rules

`pnpm lint` holds the rules a machine can (`biome.json`, `tools/no-ambient-inputs.grit`, `scripts/rules.ts`): the engine's purity and every package boundary, no style named in the engine, where tests live and what they import, nothing private committed. A failure there is the rule speaking: fix the code, not the check. These it cannot hold:

- **Styles are data.** Adding or tuning a style must not require engine changes. If it does, the engine is missing a concept: add the concept, then express the style as data.
- **You cannot hear.** Never claim something sounds good. Report what the properties and the critic scorecard say, write audition files, and let Brandon judge.
- **Tests are rationed** (`docs/TESTING.md`, binding): a corpus row, a musical property, a golden take, or one of the six smoke journeys. No per-function unit tests.
- **Feedback from a listening gate becomes a property or a critic metric first**, then a code change.
- **Decide and log.** When the docs do not settle something, make the call, record it in `docs/decisions/` (its area's file; the README there says which) with one line of rationale, and continue. Stop and ask only when a choice would be expensive to reverse and could reasonably go either way.
- **Stay in scope.** `docs/BRIEF.md` lists non-goals. Do not build them.
- **Check current versions.** Do not assume library versions or APIs from memory. Look them up when adding a dependency, and prefer few dependencies.

## Read when the work touches it

- `docs/CHART_FORMAT.md`: the song text format, a spec.
- `docs/MUSIC_NOTES.md`: musical knowledge carried over from the previous version, an index to four parts under `docs/music-notes/`.
- `docs/AUDIO_NOTES.md`: sample packs, mixing them, and phones.
- `docs/decisions/`: why things are as they are, a file for each area. What is in flight and what shipped is in the GitHub issues and pull requests, not in a file.

## The repository

- **It is public** (github.com/brndnsh-labs/Ensemble, AGPL-3.0). Everything committed is published: no secrets, and nothing about the network the sites run on beyond what is already here.
- **Work is tracked in GitHub issues and built through the pipeline** (`.claude/skills/`; its rules are `.claude/skills/DOCTRINE.md`). The skills are rendered from `.cycle/` by `cycle update`: change that, never a rendered skill.
- **Issue work lands through a pull request**, on a branch from `origin/main`, and merges itself when the `build` check is green (`gh pr merge --auto --squash`). A minor docs or tooling edit may go straight to `main`.
- **A merge or push to `main` is a release: to the test site, then to production.** Nobody releases by hand. Do not run the workflow by hand (`gh workflow run ci`), and do nothing on the Docker host, without Brandon's word.
- **The old version is the `legacy` branch.** Do not read it, merge it or copy from it.
- **Something for Brandon's ear or eye is a page**, written under `out/` (not committed) with what was measured beside each clip or picture, and nothing merged on a claim that it sounds or looks good.

## Commands

`package.json` lists the scripts, each script under `scripts/` says what it does and takes at its top, and `pnpm -s ensemble --help` is the CLI. The gates are `pnpm check` (typecheck, lint, the engine suite under a budget in CPU seconds) and `pnpm score` (every style's scorecard against its baseline). What the names do not say:

- `pnpm test:full`: the suite on six seeds; run before a gate.
- `pnpm ensemble read <chart>`: a take as a transcription, for reading what the band plays.
- `pnpm ensemble score --update`: writes the baselines (`scorecard/<style>.json`) to what the branch plays, every line but a drop it holds; never edit one by hand.
- `pnpm ears`: Brandon's verdicts by ear beside the scorecards as they stood.
- `pnpm goldens`: rewrites the golden takes; then say why in `docs/decisions/`.
- `node scripts/look.ts`: a picture of the app in headless Chrome, for checking work.
- `pnpm levels`, `pnpm render:audio`, `pnpm audition`: loudness measured, a take rendered to a file, the audition page served.

A take is its chart, style, options, and seed: the same four always give the same MIDI file.
