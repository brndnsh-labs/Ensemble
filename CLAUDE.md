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

- **The gates are `pnpm check` and `pnpm score`.**
- **The repository is public and a push to `main` is a release.** Commit nothing private; do not release or touch the host without Brandon's word.
- **The old version is the `legacy` branch.** Do not read it, merge it or copy from it.
- **Something for Brandon's ear or eye is a page**, written under `out/` (not committed) with what was measured beside each clip or picture, and nothing merged on a claim that it sounds or looks good.
