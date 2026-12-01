# Build: the neck on the play screen (#2378)

You are working on Ensemble, a backing band in a browser: a chord chart goes in, and a generated band plays it. The owner, Brandon, is a bassist and guitarist who plays along with it daily and uses it to learn songs. Nobody on this side can see or hear: you look with `scripts/look.ts`, you report what was measured, and you never write that something looks or sounds good.

Read the issue: `gh api repos/brndnsh-labs/Ensemble/issues/2378 --jq .body`. In short: the engine can already turn a chart's chords into grips on the top four strings of a guitar (`neckGrips`, #2377, merged, passed by his eye). This issue puts those grips on the play screen, on a fretboard that follows the band, so a song can be learned with the band playing.

## What exists (read it before anything)

- `packages/engine/src/neck/grips.ts` and `shapes.ts`: `neckGrips(chords, window)` gives a `Grip` for each chord (each note: string, fret, pitch, role, interval, finger, `held`), `degreeName(note)`, `NECK_WINDOW` (`[2, 7]`), `FretWindow`. Pure. **Do not change what it returns for the same input**: its four properties (`test/neck.test.ts`) and his verdict are on it. If the view needs something the engine does not give, add it beside, small, and say so.
- `scripts/neck-page.ts`: the page he passed. Its `board()` is how a grip is drawn: the high E string on top, the two low strings grey, the window shaded, a dot coloured by the note's job (root, 3rd or its suspension, 5th, 7th or 6th) with the finger's number in it, a ring on a note kept from the grip before, an × on a silent string inside the grip. **Draw the grip the same way** unless something here says otherwise. His word on the grips is in `docs/decisions/chords.md`, the last two sections: read them.
- `packages/app/src/play/`: `PlayView.tsx` (the screen), `ChartView.tsx` (the chart, its `Playhead`, focus mode), `page.ts`, `useJam.ts` (`Jam.follow()` says where the band is), `Stage.tsx`, `rig.ts` and `jam.ts` (how a take becomes sound), `settings.ts` (what is remembered between visits).

## What to build

- **A switch on the play screen: chart or neck.** Neck: the board on top, the line of the chart being played under it (the chart's own focus mode is the likely way to get that line; say what you used).
- **The board shows the grip for the chord sounding now.** The grips are voiced once for the chart as it is played (its chords in order, each change once, as `scripts/neck-page.ts`'s `changes()` does over `expand(chart).song`), in the key and meter it is played in, and again when the window moves. A bar the band will not play as written (the page's `landing`) shows what the band plays there.
- **The next grip previews on the last beat before a change of chord**: the next grip's notes as ghost dots, the notes that stay ringed. A chord repeated, a chord held over a barline, or no chord is not a change and shows no preview. Read where the band is from the same source the chart's playhead uses; do not start a second clock.
- **Stopped: step through the changes** with two buttons and with ← and → (not when a field has focus), and **tap the board to hear the grip**: its pitches through the chord seat's pack, low string first, as a strum. The app turns pitches into sound; `packages/audio` learns nothing about chords. If a tap before the band has ever played cannot sound because the packs are not loaded, say what you did about it.
- **The window is drawn on the board and can be moved**: dragged along the neck, and by keys on a focused handle. It stays six frets wide, inside frets 1 to 15. The grips are voiced again when it comes to rest.
- **One control turns the numbers in the dots** from fingers to degrees (`degreeName`) or note names. Colour always means the note's job.
- **On a phone, and on any portrait screen, the board shows the window's frets** (a fret either side, more where a grip is past it), not the whole neck, so the frets are wide enough to read.
- **Remembered between visits** (`settings.ts`): whether the neck is showing, the window, what the dots say. One instrument only: no instrument setting.
- **Words for a screen reader** on the board: the chord and its grip as a guitarist says it (the `tab`, and the fingers).

Left out, on purpose: a second instrument, rootless shells, sentences about which finger moves, open strings, anything on the 6th or 5th string, a new smoke journey.

## Your calls, each logged with a line of why

Where the switch sits and what it is called; how the preview is timed in a meter of three, six or twelve (a "beat" there is the felt pulse: the engine has the words for it, `pulseStarts` and the like); the whole-neck drawing on a wide screen (which frets, where the numbers and inlays go); the sizes on a phone; what stepping shows as "next"; light and dark colours (the page's are a start, not a rule: check their contrast). Do not invent design where this brief runs out: say what you left.

## What holds it

- `docs/TESTING.md` is binding: **UI components get no tests and no new Playwright spec is added.** The six smoke journeys must still pass (`pnpm smoke`, 60 s; needs Google Chrome). If the grips-for-a-chart step grows logic worth holding (which grip is "now", when a change is "soon"), put it in the engine as a pure function with a property that names its rule; otherwise leave it untested and say so.
- `pnpm check` (budget 220 CPU seconds, about 185 now) and `pnpm score` (150, about 70; it must say nothing moved: nothing the band plays is touched) green. Run timed things alone.
- **Look at it** before calling it built: `node scripts/look.ts <out.png> <width>x<height> <address> [dark] [steps...]` against `pnpm app --port 8771` (stop it by its port when done). Desktop (1280x800), a phone the size of an iPhone 17 (393x852), each light and dark: a grip while playing, a preview, stopped mid-step, the window moved. Read your own pictures and fix what is wrong in them (clipped dots, numbers that collide, a board too small to read on the phone).
- **The boundary**: `app` may import `engine` and `audio`; `engine` imports nothing; `audio` knows no theory. `biome` enforces it.
- **Decisions** go in `docs/decisions/app.md` as a new `## ` section appended at the end (see `docs/decisions/README.md`): every call above, a line each.

## The brake (read this twice)

What the app keeps in the browser is a brake in this repository: a change to it is built and reviewed, and **its pull request is not merged without Brandon**. You add fields to what `settings.ts` remembers. Keep that change as small as it can be, make a stored value from before this change load cleanly (no neck fields: the defaults), reject a stored window that is not a window, and list in your report exactly which keys and shapes you added. Do not touch `stored.ts`, the service worker or `offline.ts`.

## For his eye

Make `out/neck-view/index.html` in your worktree (not committed): your pictures, each with a line saying what it shows and what was measured (the board's width in pixels and the width of a fret, on the phone and on the desktop; the smallest text on the board in pixels; the contrast ratio of each dot colour against its number, light and dark). At most twelve pictures and two questions for him at the top. Nothing on it says it looks right.

## Where you are

The worktree is made: `/home/brandon/code/ensemble/.work/2378`, branch `neck-view` from `origin/main`, installed. Work only inside it. Do not touch the main tree at `/home/brandon/code/ensemble` except to read. Do not read the `legacy` branch or `~/code/ensemble-legacy`: what is carried from the old neck is in the issue, as ideas. The repository is public: nothing private in anything committed (no addresses, no names of machines). Do not push, do not open a pull request, do not file or edit issues, and do not run anything that releases.

Commit as you go, staging by path (never `git add -A`, never `--no-verify`, never amend, never reset a commit away, never `git stash`): this brief (`prompts/neck-view.md`) with the first commit. Each message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

Never `pkill -f`. Never `pgrep -f` in a wait loop. Never wrap node in `timeout`. Stop a server by its port (`fuser -k 8771/tcp`); ports 8765 and 8766 are the owner's: leave them alone. Foreground `sleep` is blocked. `/tmp` is memory on this machine: clear any Chrome profile or scratch you leave there. Leave no shell, server or browser running when you finish.

## The report

Under 500 words, read by the engineer who will check it and open the pull request: what you built and where; each call in a line; exactly what `settings.ts` now remembers (keys, shapes, how an old value loads); how a tap sounds and what happens before the packs are loaded; how "now" and "soon" are worked out, and whether anything went into the engine; the gates in numbers (`pnpm check` CPU seconds, `pnpm score`'s last line, `pnpm smoke`); what your pictures showed and what you fixed after reading them; what you left undone or were unsure of, first.
