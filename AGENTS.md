# Ensemble

A browser-based generative backing band. `docs/BRIEF.md` says what it is for and what it must not become.

## Standing rules

`pnpm lint` enforces the machine-checkable rules (`biome.json`, `tools/no-ambient-inputs.grit`, `scripts/rules.ts`): engine purity, package boundaries, no style named in the engine, test layout and imports, and nothing private committed. Fix the code, not the check. These rules require judgment:

- **Styles are data.** Adding or tuning a style must not require engine changes. If it does, the engine is missing a concept: add the concept, then express the style as data.
- **You cannot hear.** Never claim something sounds good. Report what properties and the critic scorecard say, write audition files, and let Brandon judge.
- **Tests are rationed** (`docs/TESTING.md`, binding): a corpus row, a musical property, a golden take, or one of the six smoke journeys. No per-function unit tests.
- **Listening feedback becomes a property or critic metric first**, then a code change.
- **Decide and log.** When the docs do not settle something, make the call, record it in `docs/decisions/` (the area's file; see `docs/decisions/README.md`) with one line of rationale, and continue. Stop and ask only when a choice would be expensive to reverse and could reasonably go either way.
- **Stay in scope.** `docs/BRIEF.md` lists non-goals; do not build them.

## Read when the work touches it

- `docs/CHART_FORMAT.md`: the song text format spec.
- `docs/MUSIC_NOTES.md`: musical knowledge carried over from the previous version (index to four parts under `docs/music-notes/`).
- `docs/AUDIO_NOTES.md`: sample packs, mixing, and phones.
- `docs/EAR_REVIEW.md`: reviewing changes under `packages/engine/src/players/**` or `packages/styles/src/**` via `ensemble read` transcriptions.
- `docs/decisions/`: why things are as they are, one file per area. In-flight and shipped work lives in GitHub issues and PRs.

## Repository

- **Gates:** `pnpm check` and `pnpm score`.
- **Public repo; pushing to `main` releases.** Commit nothing private; do not release manually or touch the host without Brandon's word.
- **Old version (`legacy` branch):** do not read it, merge it, or copy from it.
- **Pages for Brandon's ear or eye** go under `out/` (uncommitted) with measurements beside each clip or image; nothing merges on a claim that it sounds or looks good.
