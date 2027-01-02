# Reviewing changes by transcription

Nobody working in the repository can hear. Because Ensemble emits notes, changes under `packages/engine/src/players/**` or `packages/styles/src/**` — or any change meant to be heard — can be reviewed by reading transcriptions with `pnpm -s ensemble read`. Never say anything sounds good or bad, and never pass or fail on taste.

## Selecting takes and comparing before/after

Pick takes covering what the change can reach:

- For each touched style: two of its own charts (`library/<style>-*.chart`; include a compound meter if the style has one), three seeds, with and without `--solo`, quiet (`--energy 0.3`) and loud (`--energy 0.85`).
- The worst takes reported by `pnpm -s ensemble score --style <id> --seeds 20`. Each `worst:` line names a take kind in parentheses: `jam 3 min` → `--minutes 3`, `jam 4 passes` → `--passes 4`, `quiet` → `--passes 3 --energy 0.3`, `loud` → `--passes 3 --energy 0.85`, `, solo` → `--solo`.

When comparing against a base ref, never check it out in the main tree. Use a detached worktree in a scratch directory and copy the workspace `node_modules` (relative symlinks):

```sh
git worktree add --detach <scratch>/base <base-ref>
cp -a packages/cli/node_modules <scratch>/base/packages/cli/
cp -a packages/styles/node_modules <scratch>/base/packages/styles/
(cd <scratch>/base && node packages/cli/src/main.ts read <chart> <flags> > <scratch>/before.txt)
```

Remove the worktree (`git worktree remove --force <scratch>/base`) when finished. Write transcriptions to a scratch directory and inspect targeted slices (`--bars 13-24`, `--seats solo,bass`) where the change applies: worst-take bars, turnarounds, endings, solo openings, and section changes.

## Check three sources before judging

Reading `docs/MUSIC_NOTES.md` alone produces false alarms. Always cross-check:

1. **Brandon's ear verdicts** (`scorecard/ear-cases.json`, summarized by `pnpm -s ears`). Read cases for the seats and styles under review first. Check every `"kind": "not-right"` fault by name (e.g., bass roots too high, busy piano under a hot solo, sparse soloist, dragging backbeat in compound time, bass repeating the same bar every chorus) and report counts showing whether it returned. Where a music note disagrees with a passed ear case, the pass wins — note the discrepancy as an observation, not a finding.
2. **The style's own data** (`packages/styles/src/<style>/{bass,chords,drums,solo}.ts`). Intentional figures documented with a comment citing a note or Brandon's word are observations (quote the comment), not findings. Numbers outside what the data or comments write are findings.
3. **Music notes** (`docs/MUSIC_NOTES.md` and `docs/music-notes/{a-rhythm-section,b-comping-soloist,c-styles,d-audit-history-sounds}.md`, including the `Q-` rules and `EAR-` verdicts). Read each seat alone first (range/register drift across choruses, section-level figure repetition, phrase starts/ends, chord-tone landing and stepwise lead-ins), then seats together (bass vs. kick, comp vs. soloist register and rhythm, hole filling, energy arc).

## Count before judging

Compute these per pass from the transcription (e.g., with `grep` or `node -e`) and compare against style data and ear cases:

- **Bass:** lowest, highest, and middle pitch; highest root.
- **Chords:** strikes per bar, and strikes per bar in `solo`-marked bars, by band energy.
- **Soloist:** notes per bar while leading, share of empty bars, longest rest, highest note per chorus.
- **Drums:** fills, crashes, and whether the pattern changes with energy.

## Habit vs. change and reporting

- With a before/after, a figure present in both is a standing habit (observation), not a finding about the diff. Without a base ref, state that habit vs. change cannot be distinguished.
- **Confidence:** report high only for a named `"not-right"` fault confirmed by counts, or numbers outside what the style's data writes. A numbered note broken with no before/after is medium at most ("standing or changed: unknown").
- **Each finding includes:** exact take (chart, style, seed, flags), bar numbers, quoted transcription tokens (or `file:line`), the exact rule ID verified by reading it (e.g., `BA-07`, `Q-21`, `ST-blues-22`), and the computable property or critic metric that could hold it (noting whether `pnpm score` already covers it).
- List clean takes and bars reviewed so coverage is explicit. Keep idiom doubts separate as observations for Brandon's ear.
- Do not edit repository files, commit, or trust a builder summary or decision note over printed notes and code.

## Limits of transcription

Timbre, levels, mix, and millisecond feel do not appear in a transcription. `--timing` adds tick offsets (tick length in ms is in the header) for pocket numbers, and `pnpm levels` measures loudness; anything turning on how those sound belongs to Brandon's ear.
