# Build: the neck's seventh chords leave the root to the bass (#2381)

You are working on Ensemble, a backing band in a browser: a chord chart goes in, and a generated band plays it. The owner, Brandon, is a bassist and guitarist who plays along with it daily and uses it to learn songs. Nobody on this side can see or hear: you look with `scripts/look.ts`, you report what was measured, and you never write that something looks or sounds good.

Read the issue first: `gh api repos/brndnsh-labs/Ensemble/issues/2381 --jq .body`. In his words, after playing blues with the neck showing: "i'm regretting slightly the idea that the root needs to stay on bottom. that's not how the pros play it, and that's not how we should teach it. my mistake. perhaps illustrating the roots on the lower strings somehow?"

## What exists (read it before anything)

- `packages/engine/src/neck/shapes.ts` and `grips.ts`: `neckGrips(chords, window)` turns a chart's chords into grips on the top four strings. Triads are closed triads in three inversions; a seventh or sixth chord is a rooted shell (`SHELLS`: R-3-7, R-7-3) or, half-diminished and diminished, a four-string grip (`FLAT_FIVES`). `FINGERINGS` is the taught fingering for each shape. The chooser (one grip per chord sound per song, the window and its tiers, the cost of a change, the multi-start settle) is in `grips.ts`.
- `test/neck.test.ts`: four properties. The second says a seventh chord plays "its 3rd and 7th over a root on the D or G string".
- `docs/decisions/chords.md`, the last two sections: why the grips are what they are, and his word on them. Read them.
- `scripts/neck-page.ts`: the page he passed (`out/neck/index.html`): how a grip is drawn.
- `packages/app/src/play/NeckView.tsx`, `neck.ts`, `style.css` (`neck-*`), and the last section of `docs/decisions/app.md`: the board on the play screen (this branch is cut from that work's branch; its pull request, #2380, is open).

## What to build

**1. A seventh or sixth chord plays the triad that sits on its 3rd.** Its 3rd, 5th and 7th (a 6th sits in the 7th's seat and a suspension in the 3rd's, as `Seat` already has it), closed, on D-G-B or G-B-E, in three inversions: 3-5-7, 5-7-3, 7-3-5. No root. C△7 is an E minor triad, C7 an E diminished, Cm7 an E♭ major, Cm7♭5 an E♭ minor: the shapes a learner already has from the triads, and a ♭5 is heard without a fourth string. Kind stays `"shell"`.

- The rooted shells and the four-string grips go: `SHELLS` becomes the three inversions on the two string sets, `FLAT_FIVES` goes, and every row of `FINGERINGS` that nothing reaches any more goes with them (measure which, over every quality on twelve roots in every window tier; do not guess). No option keeps the old ones.
- A shape these produce that has no row (an altered 5th, a 6th, a 7sus4) needs one, or the fallback (`fingerToAFret`) must be right for it: list every relative-fret pattern the new shells produce over every quality and root, and say for each whether it has a row. A row is the fingering a guitar teacher gives that triad shape; where you are not sure of one, say so in the report and do not invent with confidence.
- Triads and power chords do not change: for a chart of only triads, `neckGrips` returns what it returns now. Show that (the same output before and after, over the library's triad-only charts or the triad grips of all of them where the chooser allows the comparison; say exactly what you compared).
- The chooser, the window, the tiers, the hand's span and "one grip per chord sound per song" do not change. If a quality on some root has no grip inside any tier with the new shapes, that is a finding: report it; do not widen the hand.

**2. Every grip says where its root is on the low strings.** A new field on `Grip` (name it plainly; `bass` or `root`, your call): the string (the 6th or 5th, as a place in `OPEN_STRINGS`), the fret and the pitch of the chord's root nearest the hand. The root is on the 6th string at some fret r and on the 5th at r+7 or r−5, so the nearest is never more than three frets from the hand's frets; say how you measure "nearest" (to the grip's position, or to its span), break ties one way and say which, keep it inside frets 1 to 15, no open string. It is the chord's root even under a slash bass. It is not a note of the grip: not in `notes`, not in `tab`, not fingered, not strummed, no part of the span or of a change's cost. Every grip has it, triads and power chords too.

**3. The second property is rewritten to the new rule**, and only the second: a seventh chord's grip sounds its 3rd, its 5th and its 7th (or what sits in those seats) and not its root, three notes; every grip's root mark is the chord's root, on the 6th or 5th string, within three frets of the hand, inside the neck. Its name says the rule. The counts at its end stay honest. The other three properties are not touched unless one reads a field you removed; if so, the smallest change, and say so. Then break the code on purpose and show each break fails the property: a root left in a shell, a mark on the wrong pitch, a mark four frets off. Restore after each. `docs/TESTING.md` is binding: no new test file, no unit tests.

**4. Drawn.** On `scripts/neck-page.ts`'s boards and on the app's board (`NeckView.tsx`): the root as a hollow mark on its grey string, in the root's colour, with no finger number in it (a diamond, or a ring unlike the "kept" ring: your call, and it must not be mistaken for a dot to finger or for a ghost of the next grip). On the app's board, zoomed to the window on a phone, the frets shown widen to take the mark in if it is outside them. With the dots saying degrees or notes, the mark may say "R" or the note's name if it stays readable; with fingers, nothing. A screen reader's words for the grip say where the root is ("root on the 5th string, fret 3"). A tap still strums only the grip's notes. The ghost preview of the next grip may show the next root's mark as a ghost if it does not crowd; your call, logged.

**5. The page for his eye**: `out/neck-rootless/index.html` (not committed), from a script (`scripts/neck-page.ts` taught to write it, or beside it): the same three charts and two windows as `out/neck/`, each change's grip before (from `origin/main`'s engine: run that page's script from the main tree at `/home/brandon/code/ensemble`, read only, or keep the old shapes reachable inside the script alone) and after, with the root marked; then what was measured over the whole library, before and after: how far the hand moves over a song, how many shells leave the window by one fret and by more, how many distinct shapes a song asks for. Then at most six pictures of the app's board (393x852 and 1280x800, light and dark; a blues with the mark showing, a preview, the dots saying degrees). At most two questions for him at the top; one of them: should a triad's grip carry the root mark too, or only a seventh chord's? Nothing on the page says it looks right.

Left out, on purpose: a 9th or 13th on top where the chart writes one, two-note tritone grips, the root on top (3-7-R), a slash chord's bass marked instead of the root, any option.

## What holds it

- **The engine is pure** and imports nothing from `app` or `audio`. `biome` enforces the boundary.
- `pnpm check` (budget 220 CPU seconds, about 183 now), `pnpm score` (150; it must say nothing moved: nothing the band plays is touched), `pnpm smoke` (60 s, needs Google Chrome; six journeys, no new one). Run timed things alone, one at a time.
- **Look at it**: `node scripts/look.ts <out.png> <width>x<height> <address> [dark] [steps...]` against `pnpm app --port 8771` (a chart's screen is `#/chart/<library file name without .chart>`, the neck comes on with `click:Neck`). Read your own pictures and fix what is wrong in them.
- **Decisions**: a new `## ` section at the end of `docs/decisions/chords.md` (see `docs/decisions/README.md`) with his words above, the rule, what went, how "nearest" is measured, and what was measured before and after; a line or two at the end of the neck's section in `docs/decisions/app.md` for how the mark is drawn. Do not rewrite the earlier sections: they are the record of what was decided then.
- What the app keeps in the browser is not touched: no change to `settings.ts`, `stored.ts`, the service worker or `offline.ts`.

## Where you are

The worktree is made and installed: `/home/brandon/code/ensemble/.work/2381`, branch `neck-rootless`, cut from the neck view's branch. Work only inside it. Do not touch `/home/brandon/code/ensemble` or `.work/2378` except to read. Do not read the `legacy` branch or `~/code/ensemble-legacy`. The repository is public: nothing private in anything committed (no addresses, no names of machines). Do not push, do not open a pull request, do not file or edit issues, and do not run anything that releases.

Commit as you go, staging by path (never `git add -A`, never `--no-verify`, never amend, never reset a commit away, never `git stash`): this brief (`prompts/neck-rootless.md`) with the first commit; the property rewritten in its own commit before the code that satisfies it. Each message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

Never `pkill -f`. Never `pgrep -f` in a wait loop. Never wrap node in `timeout`. Stop a server by its port (`fuser -k 8771/tcp`); ports 8765 and 8766 are the owner's and in use now: leave them alone. Foreground `sleep` is blocked. `/tmp` is memory on this machine: clear any Chrome profile or scratch you leave there. Leave no shell, server or browser running when you finish.

## The report

Under 500 words, read by the engineer who will check it and open the pull request. First, what you left undone or were unsure of (fingerings above all). Then: the new shapes and what went; every relative-fret pattern without a taught row; how the root mark is chosen; the property's new name and what each deliberate break did; the triads-unchanged comparison; before and after in numbers (hand movement, shells leaving the window, shapes per song); how the mark is drawn and what your pictures showed; the gates in numbers (`pnpm check` CPU seconds, `pnpm score`'s last line, `pnpm smoke`).
