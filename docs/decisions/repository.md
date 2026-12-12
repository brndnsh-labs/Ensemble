# Decisions: the repository

The repository and how work is done in it: the test suite and its time budgets, the tracker and the pipeline, hosting, CI and the release.

## 2026-11-15: three styles inside ten seconds

The property suite cost one style 8.9 s of its 10. With three it took 23 s on a quiet machine. Measured before changing anything: nearly all of it is rendering takes (a take is 13 to 28 ms and a style's run renders about 500); the engine's profile is flat (the random streams 15%, the soloist's likeness 11%, nothing else over 6%), so there is no quick doubling to be had there; and running fifteen test processes on this machine gives the parallelism of about three, because every file rendered the same takes again.

- **One process per style** (`scripts/test.ts`, `--test-isolation=none`): a style's property files run together and a take is rendered once. The styles run side by side.
- **A push plays two seeds; `pnpm test:full` plays six** (`ENSEMBLE_SEEDS`, 60 s budget). `docs/TESTING.md` allows exactly this ("a small seed count on every push and a larger one nightly"). The full run is for before a listening gate and after a merge that changes what a player chooses. A floor on how many cases a property met is written for six seeds and scaled (`enough`).
- **A push samples three things the full run plays whole**: the take played twice for "the same seed is the same take" (one in three of seed 1's); the chart corpus under "a chart with mistakes still plays" (each style a different third); the soloist's special takes (every other kind per chart, slow or medium tempo by turns for the horn).
- Result on a quiet machine: push 9.4 s with three styles (6.1 s with the blues alone), full 19 s. The limit was not raised. The margin is thin: the jazz piano has yet to land, and the next thing to give is the four-minute jams under "the piano stays in its part of the keyboard".
- Halving the seeds alone was tried first and saved little, because every file was still rendering its own copy and half the renders were not `takes()` at all.

## hosting: the app as a small image (stage 6)

Brandon: "i'm leaning toward hosting this on docker04 like the current version of ensemble", and "we can replace what we have at ensembletest.brndn.zip".

- **`hosting/`: a Dockerfile, an nginx config of about fifty lines, and a compose file with one service.** No API, no volume, no secret. `pnpm image` builds the site and then the image around it (`ensemble-app:<commit>`, 125 MB, of which the instruments are 18).
- **It keeps the container contract his test stack's web service already has**, read from the old repo's hosting notes: nginx as uid 101 on port 8080, a read-only root filesystem with `/tmp` as the only writable place, every capability dropped, a `wget` health check on `/index.html`. So only the image reference has to change there.
- **Cache rules**: `/sw.js` is `no-store`; `/assets/*` (named for their contents) are immutable; everything else, the instruments included, is `no-cache`, because pack files keep their names when a pack is cut again. No rewrite to the page for unknown paths: the app keeps its place after the `#`.
- **Checked on this machine**: the container runs locked down as above and reports healthy; each kind of file comes back with the type and cache rule intended; the three smoke journeys pass against it (`SMOKE_URL=... pnpm smoke`).
- **Not done, and Brandon's to decide**: how the image reaches docker04 (the repo is local-only, and his release path pulls from a registry), and what becomes of the test stack's API container and its `/api/*` route, which this app does not use. Nothing on docker04 or in his homelab repo has been touched.
- **Replacing the test site in place is safe for installed copies**: the new worker is at the same `/sw.js`, so a browser holding the old one updates to it, and on taking over it deletes every cache it does not own.

## the app is on the test site (stage 6)

Brandon: "for now, you can feel free to use ssh to get things working".

- **https://ensembletest.brndn.zip serves the new app** since 2026-11-15, commit `972eb20`. The three smoke journeys pass against the live site (offline after install included).
- **How** (`pnpm deploy:test`): the image is built here, loaded onto docker04 over SSH (`docker save | ssh docker04-admin docker load`), given the name the test stack's recipe expects (`ghcr.io/brndnsh-labs/ensemble-web:sha-<this repo's commit>`), and rolled in by the box's own `ensemble-release ensembletest web sha-…`, which waits for health and restores the previous tag if it fails. Nothing else on the box was changed: not the generated compose file, not Caddy, not production.
- **That image name is a local label, not a registry image.** No such tag exists on GHCR. A `docker compose pull` of the test stack (`bin/docker-update ensembletest`) will fail on it.
- **To go back**: `sudo ensemble-release ensembletest web sha-06c97d8ce0fdcd06779d54ecd6b7d42509674c23` on docker04 (the old app's image, still on the box).
- **It will be replaced by the old repo's next merge to main**, whose CI releases both of its images to the test stack. The durable change is in homelab-maintenance and the old repo's CI, and is Brandon's: a one-service recipe for the test stack, the API container and its `/api/*` route retired, and the old CI no longer releasing there.
- **The test site is on the public internet behind Cloudflare.** The instruments it serves are CC0 but for the piano (CC BY, credited on the credits page).
- **Found on the live site: Cloudflare gives the instrument files a four-hour browser cache** (`max-age=14400` in place of the image's `no-cache`), because it caches `.webm` by extension. A pack cut again under the same file names could then be kept stale by the service worker. To fix in the app, not at the edge: put a version in each instrument file's address.
- **Fixed: each instrument file is fetched from an address that carries a mark of its pack's `pack.json`** (`readPack` in the audio package; the offline saver asks for the same addresses). A pack cut again is a new set of addresses, so neither Cloudflare's four hours nor any other cache can hand back an old recording. The worker's instrument cache was renamed, so devices drop the files saved under the old addresses.
- Brandon, on the test site from his phone: "works great, nice job".

## rock, checked and merged; the suite is over its budget (stage 6, part 5)

The builder's diff was read in full: one engine change (`RhythmTier.restrike`, a chord held over a barline struck again more softly, which the plain rhythm already had), three properties reworded for things no style could do before (a bass the arrangement lays out owes no note; a comp that never leans in has no pushes to count; a final chord counts the soloist's note), no property added. The old three styles' goldens and scorecards have not moved.

- **`pnpm check` fails on time: 10.2 to 10.5 s against 10.** Nothing fails but the clock. Each style's properties run in a process of their own: alone they take 4.9 s (rock) to 7.5 s (jazz), and side by side they slow each other, so the suite takes as long as the slowest style plus the crowding. Three styles was 9.1 s. Eight will not fit by any trimming that keeps what is tested.
- **One consolidation made**: a style is now held to a dozen charts written for other styles, spread through the library and starting at a different chart for each style, where it was held to all of them. That stops a new style's charts making every other style's run longer. It saved 0.2 s today.
- **Not decided here**: what the budget is when there are eight styles. `docs/TESTING.md` says a budget is not raised without an entry here, and it is Brandon's rule, so it is his call. Until then the suite is over, and that is said wherever its result is reported.

## the push suite is over its time; material trimmed, not yet timed quiet (stage 6)

With one build still running the push suite read 22.2 s of 20 (load 1.6 at its start), where each style's own tests alone take 9 to 12 s. Six styles now write two more meters each, and every one added charts, takes held at three levels and properties. Trimmed on a push only, the full run unchanged: a held take is on one seed; only a style's own charts in a meter are held; a style's own chart in a meter other than 4/4 is played in every kind on the first seed only. Every property still passes with its floors. **Not yet timed on a quiet machine** (the reggae build took the load to 9 while this was measured): time it when that build is merged. If it is still over, the next cut is the same kind (push samples, the full run covers), and if the push suite cannot hold every written meter inside 20 s the budget's rule, written for eight styles in 4/4, is restated for the meters with a reason, not quietly passed.

## the engine's budget counts written meters as it counts styles (stage 6, 2026-11-17)

- **The rule is restated, with Brandon's word** ("i'm on board with your recommendations for the test suite ... we're packing a lot of functionality in here"). It was written for eight styles in 4/4; there are now 22 written style-meters, each held to every property. On a push: 10 s for three styles, 2 more for each style after the third, and 2 more for each meter beyond 4/4 that the style with the most of them has written. That is 24 s today (five styles have written two) and 26 when jazz has three. The six-seed suite is three times the push budget (72 s today) in place of a flat 60.
- **Why by the style with the most meters and not by the count of style-meters**: the styles are tested side by side, so the suite takes as long as its longest style, and a meter written by a style that has few costs the suite nothing.
- **Why not sample harder instead**: the push suite already plays the other meters on one seed; thinner than that and a fault in six or twelve is found at the gate and not at the push.
- **What is still rationed**: the rules. A new property, a new kind of take or more seeds still has to fit, by consolidating or deleting. The scorecard's and the smoke journeys' budgets are as they were.
## where the push suite's time goes (stage 6, 2026-11-17)

- **Measured, with pickups merged**: typecheck 0.1 s, lint 0.4 s, the suite 23 s. One style alone is 11.4 s (funk), four together 16 s, all nine processes 23.5 s on eight virtual cores. Running fewer at once is slower (26.8 to 28.5 s at four to seven); a larger young generation, single-threaded collection and lazy compilation change nothing. So the suite's time is the machine's whole work, not its slowest style's, and not memory.
- **In one style's run** (a profile of funk): rendering takes is 7.3 s of 11.4, the soloist the dearest seat (2.0 s), then the bass (1.5); the second render that checks a take is the same take again is 2.7 s of that.
- **Not acted on.** The four style-meters fit: jazz's third meter takes the budget to 26 s by the rule. If time is wanted later, the first place to look is the second render (every take twice), then the soloist's critic.

## replacing the old version: the repository and CI (stage 6, 2026-11-18)

Brandon: "i'm considering what it's going to take to replace the existing codebase with this rebuilt one ... there's a lot of plumbing in place with ci/cd already", "we can move quickly since i'm the only on who's going to experience any problems"; then leave to read the old repo's workflows and the homelab repo, "you can push to github", "you can change the homelab recipe".

What the old plumbing is (read, not copied): its CI builds two images (`ensemble-web`, `ensemble-api`) to the organisation's registry, joins the tailnet, and asks one scoped account on docker04 to `release <stack> <api|web> sha-<commit>`; the box waits for health and rolls back. Both stacks run a web container and an account API with its own database.

- **The old repository is kept and the code under it is swapped**: its `main` becomes `legacy`, this repo becomes `main`, with no merge between them. The repository keeps its secrets, its registry package and its release key, and the old code is never in this tree or its ancestry.
- **One workflow** (`.github/workflows/ci.yml`): a push to `main` runs `pnpm check` and `pnpm smoke`, builds the image with `pnpm image`, pushes it as `ensemble-web:sha-<commit>` (the name both stacks already pull), and releases it to the test site. Production is the same release, run by hand with "production" ticked: the version he practises on changes when he says so.
- **The release path is the homelab's own, unchanged**: the same account, key, gate and script. The new image already meets the web service's contract (port 8080, uid 101, the health check, `build.json`), as the test site has shown since 2026-11-15.
- **Budgets are reported on a runner, not judged** (`ENSEMBLE_BUDGET=report` in `scripts/budget.ts`): a budget is a rule about the suite on the machine the work is done on; a shared runner with half the cores would fail it for reasons that are not the suite's. The limits themselves are not moved.
- **Every commit's author and committer address was rewritten** to his GitHub no-reply address before the first push (the repository is public and his own address is private; the old repo's commits use the same no-reply address). The files are byte for byte the same; every commit's name changed, and the 14 references to commits in `DECISIONS.md`, `PLAN.md` and one prompt were moved to the new names. The history before the rewrite is in `.git/pre-rewrite-main.bundle`.
- **A licence and a front page**: `LICENSE` is the AGPL-3.0 the repository already carries; `README.md` is new.
- **The account API is left running and unreferenced** for now: the new app never calls it. Taking it out of the two recipes (and its Caddy route, its backups, its volume) is cleanup after production has held, and nothing of its data is deleted without his word.

## production is the new app (stage 6, 2026-11-18)

Brandon: "let's do prod". Released by the workflow run by hand with "production" ticked: `ensemble.brndn.zip` serves `f70774c`, and the five smoke journeys pass against it (11.7 s). The image it replaced is `ensemble-web:sha-06c97d8ce0fdcd06779d54ecd6b7d42509674c23`; going back is `ensemble-release ensemble web` with that tag on docker04.

- Not checked: a browser that had the old app installed. The journeys run in a clean browser; the old app's service worker is still on his devices until the new one takes over or the home-screen app is removed and added again.
- Left as it was: the account API in both stacks, its database, its Caddy route and its backups. Nothing calls it.

## after the swap: the account API retired, the side door closed (stage 6, 2026-11-18)

Brandon: "Everything looks good, go ahead with the cleanup".

- **The old app's account API is out of both stacks** (`~/code/homelab-maintenance`, commit `30f7314`, with its own tools): Caddy no longer routes `/api/*`; both recipes are the web container alone, now kept by hand there; both API containers are stopped and removed; the nightly dump and its cron job are gone. The web containers were not recreated. Both sites serve as before; smoke 5 of 5 against production afterwards.
- **Nothing of its data was deleted**: both database volumes, the dumps (a final one taken before the containers stopped) and the env files are on the box. Deleting them is his word.
- **Left for him**: the firewall still admits Caddy to ports 8092 and 8093 (changing it needs his grant on the host); the homelab commit is not pushed.
- **`pnpm deploy:test` is retired** (`scripts/deploy-test.sh`): it built here and loaded the image over SSH because there was no remote. A push to `main` is the release to the test site now.
- The commit that retired it (`9788b55`) went out with a comma left at the end of `package.json`'s scripts, which is not JSON; its CI run fails at install and releases nothing. Mended in the next commit.

## the account API's data deleted; his ear on the soloist (stage 6, 2026-11-19)

- **The old account API's data is deleted**, on Brandon's word: "old account data can be deleted, i was the only user". Looked at first, then removed from the Docker host: the volumes `ensemble-api-data` and `ensembletest-api-data`, the dumps (fifteen nightly files a stack, 3.9 MB, the last from 2026-11-18), both `api.env` files and the folders left empty by them. Nothing of the API is left there and there is nothing to restore from; the old code is still the `legacy` branch.
- **The firewall's two rules for the API's ports are removed** (his grant on the host was active): the Docker host admits the edge to the two web ports and to nothing of Ensemble's besides. Deployed with the homelab's own tool, which validated it and reported the rules live; the sites on that host answered afterwards, and both of Ensemble's served the commits they had before.
- **Recorded in the homelab's notes** (`~/code/homelab-maintenance`, commit `aeca33d`, his to push). Its tailnet policy still tests that CI cannot reach the two retired ports; that file mirrors a console only he edits, and a test that something is denied costs nothing, so it is left.
- **The icon on his phone**: "home screen icon looks good". The old home-screen app's handover to the new one was not asked about separately and nothing was reported wrong.
- **The soloist, by his ear**: "soloist changes are sounding awesome, great job!", of the pages for the alto's shakes, scoops and falls (`out/horn-moves/`) and the pickups (`out/solo-pickups/`). The chances stay as merged. The questions those pages were to answer (shakes on most phrase endings in the slower styles; the fall fading or not; half or double the chances) got no complaint and are closed until he raises one.

## where the push suite's time goes, looked at again (stage 6, 2026-11-19)

- **The second render is not the place any more.** "Where the push suite's time goes" named the play-it-again check first. Timed for funk today: the 16 takes it renders a second time cost 0.27 s, comparing their events 0.05 s and writing both MIDI files 0.15 s, of a process of 11.3 s. The 1.5 to 1.9 s the test reports is the first render of the takes it happens to ask for first, which every later property then reads.
- **No property is dear by itself** (jazz and funk, each property timed): after the first renders the slowest are the soloist's setting (0.8 to 1.1 s: it renders its own takes at five settings), the comp that listens (0.9 s, the same reason) and the style's eighths rule (0.8 to 0.9 s); everything else is under half a second. The time is the takes, as it was.
- **So room for the next property that needs its own takes is a choice, not a fix**: fewer takes on a push for the two properties that render their own, or a DECISIONS entry that raises the budget. Not decided here; decided with the build that needs it.

## the engine suite's budget, two seconds more (stage 6, 2026-11-19)

- **Brandon, told the push suite had under a second of room and no cheap saving**: "i'm okay with adding a little budget for tests within reason".
- **The rule's base goes from 10 seconds to 12**: 28 s on a push and 84 s for six seeds at eight styles and three written meters (they were 26 and 78; the last quiet timings were 25.3 and 69.4). Two seconds, not more: it is room for the soloist's next few properties at about a third of a second each, a push stays under half a minute, and the next raise needs its own entry here. The rule still grows only with what the band can play.
- **What it does not excuse**: a new property reads the takes the suite already makes wherever it can, and a build still times each style before and after.

## the old tracker closed; the folders swapped (2026-11-19)

Brandon, wrapping up: "any issues we need to file, clean up, reconcile? i'm okay with 'starting over' or 'wontfix'ing some issues based on what no longer fits", and he would "pick up in the original repo next time". Asked which of three things he wanted, he chose all three as recommended.

- **All 28 open issues are closed as not planned**, each with one comment saying it was written against the previous version (the `legacy` branch) and that what still fits is listed in `PLAN.md`. Every one described the old code: bugs in it, five things this band already does (a pickup into a chorus top, keeping a take, recordings with soft and loud layers, a mix by style, the band building with the soloist), five for a country style there is not, and ideas. The three open milestones are closed. Nothing new is filed: this repo's work is tracked in `PLAN.md` and here, and a tracker of one person's notes to himself was the old way.
- **Six ideas carried by title into `PLAN.md`** ("Resume here"), none started: the tempo breathing with the energy, a band leader's live gestures, recovery after a Bluetooth route change on an iPhone, intensity through who plays, the pianist catching the drummer, country as a style.
- **Four unfinished branches of the old code are deleted from GitHub** (`audition/2135-2167-2165-2017` at `75e1a0e`, `chore/1953-playwright-1.65` at `ad67178`, `wip/head-solo-top-cap` at `ec4b1b8`, `wip/2183-barline-push-predict` at `dd96668`); the old folder on his machine still has them. `legacy` and `main` remain.
- **The folders are swapped**: this repository is `~/code/ensemble` and the old code's folder is `~/code/ensemble-legacy`, renamed and otherwise untouched. `pnpm check` passes from the new path. The session notes kept for the old code are archived beside the new ones and are not read for this code.
- **Left as it is**: the old repository's labels and its project board (harmless, and the board is not reachable by the plain API); Dependabot's security updates, which GitHub runs by itself; the old folder's `main`, which still follows a remote `main` that is now this history (there it should follow `legacy`; it was not edited).

## issues are the tracker again; the pipeline installed (2026-11-20)

Brandon, of the day before: "i think yesterday's call was a bit unintentional. i wanted to clear out the legacy issues from github, but otherwise it's served us well for keeping things organized and staying on track". The 28 legacy issues stay closed; "nothing new is filed" is withdrawn.

- **GitHub issues are where work is tracked**, with the-cycle's pipeline rendered into `.claude/skills/` from `.cycle/config.jsonc` and `.cycle/overlays/` (`standard` profile: `/unblock` is the lane for what waits on his ear). `PLAN.md` is still the map and this file the record. The planned items in `PLAN.md` are to be filed as issues through `/intake`.
- **Issue work lands by pull request and merges itself on green**, his choice of three. The pipeline builds on a branch and the workflow ran only for `main`, so a pull request would have had no checks: `ci.yml` now runs its `build` job for pull requests too (nothing is pushed or released for one), `main` requires that check, and the repository allows auto-merge. Administrators are not held to the rule, so a minor docs edit still goes straight to `main`. A merge is the release to the test site, as a push was.
- **Six statuses**: the pipeline's five and `status:needs-ear`, for work that is merged and waits on his ear or eye; such an issue is not closed by its pull request. All six labels were already in the repository.
- **Six brakes**, each from something here: a production release or the Docker host; publishing anything private (the repository is public); the release path; a sample pack's source or licence; what the app keeps in the browser and the service worker; loosening a gate. Rewriting goldens with a line here stays ordinary work.
- **The gates are `pnpm check` and `pnpm score`**; the smoke journeys run on the pull request, as `docs/TESTING.md` has them.
- **Left**: the old code's labels (`area:*`, `track:*`, `lens:*`, `model/*`, `size/*` and the rest) are still in the repository and unused; no reviewer agents are written (`.cycle/overlays/review-routing.md` lists the domains that would want one). The pipeline asks for Conventional Commit titles (`feat(engine): ...`), which this history has not used; a squashed pull request will carry one.

## what is decided up front, so the pipeline runs without stopping (2026-11-20)

Brandon asked what could be decided ahead to make the work more autonomous, and whether a detour to listen better was worth it; he agreed with the read given ("i agree with your read, thanks"). Written into the pipeline's rules (`.cycle/overlays/doctrine-autonomy.md`, `doctrine-labels.md`):

- **A musical fork never waits on him**: decided, logged here, overruled by ear afterwards. **His ear never blocks the queue**: hearable work merges and waits as `status:needs-ear`. **No more than two unheard changes on one seat** (counted by `area:*` label), so a "not right" does not undo a stack. **Silence after a production release is a pass.** **Big work on an established pattern is pickable** (a style, a meter, a pack). **Still his**: production, the brakes, and a new kind of sound, which gets a study page of alternatives first.
- **Listening better, in this order**, each an issue ahead of the soloist's next work: his past verdicts collected as ear cases and the critic tested on whether it would have predicted them; a reviewer that reads a take as a transcription against the notes; then the ear asked only when a change leaves what he has passed. Not taken up: pictures of a take for the main thread to look at, an audio-analysis model, a corpus of real solos (later, with its licence read), a critic for timbre (later; the audio seldom changes now).
- This does not make anything heard. Feel and timbre stay his.

## state goes to GitHub, knowledge stays in the repo (2026-11-21)

Brandon's direction: what is in flight and what shipped is on the issues and pull requests; `PLAN.md`'s "Resume here" is no longer kept (two sessions at once had both been editing it). `docs/`, `PLAN.md` as the map and this file stay in the repo, versioned with the code and read for free. The pipeline's rules (`.cycle/overlays/doctrine-preamble.md`, `done.md`, `scout-lenses.md`) and `CLAUDE.md` say so (529f9d2b). This file is to be split up later.


## things learned, once kept in PLAN.md's Resume here (2026-11-21, #2259)

Lessons on how the work is done, moved here word for word when "Resume here" was retired. They were headed "Things learned that the next session should not relearn".

- Seats are delegated whole (style type, player, data, validation) with a written brief in `prompts/`; the main session owns the planner, feel, critic framework, tests, docs, and commits. Agents report "properties I believe always hold", which become the property tests, and each new property is checked by breaking the rule on purpose.
- A brief can over-specify. "Bars where the soloist lays out must be note for note what they were" was mine, and it produced a hand that jumped home when the solo ended. Ask for the musical property, not the byte identity, unless the identity is the point.
- A bug found on one kind of take usually lives outside the suite's kinds. The soloist's bugs were all outside four-pass jams at the stock tempo; `soloistTakes` in `test/takes.ts` is the wider set.
- Check `git status` after committing: a hidden error from `git add` once left a commit with the wrong contents.


## production follows every green merge (2026-11-21, #2266)

Brandon: "we should set up proper ci/cd so we don't have to think about deploying to prod". Asked when production should get a new build, he chose every green merge. Production had last been released by hand on 2026-11-18 and was 42 commits behind `main`.

- **Four jobs, in order** (`.github/workflows/release.yml`, called by `ci.yml`): `plan` says what is released; `test` releases the image to the test site and confirms the site serves the commit; `journeys` runs the smoke journeys against the test site as a visitor reaches it; `production` releases the same image to production and confirms it the same way. A job that fails stops the ones after it, the run is red, and production keeps what it had. A red run is the notice; there is no other alerting. A journey that failed for no reason of the commit's is run again from the failed job.
- **The journeys run where the release key is not.** The old release job ran none of the repository's code. The journeys need `pnpm install` and a browser, so they have a job of their own with no secret and no tailnet; the two jobs that release check out `.github/` only and run the release action (`.github/actions/release/`: join the tailnet, the scoped key, `release <stack> web sha-<commit>`, wait for `build.json`) and nothing else. A first draft ran all of it in one job; the review pointed out that a dependency's script would then run on a tailnet node that accepts the LAN's routes.
- **One release at a time, whole, none dropped**: the lock (`concurrency: release`, `queue: max`) is on the job in `ci.yml` that calls the release, so it covers all four jobs together; with the default queue of one, a release waiting its turn is cancelled by the next to arrive.
- **A merge never moves a site backwards.** Releases take their turn in the order their builds finished, not the order of the commits. So a merge releases only the tip of `main`: `plan` asks GitHub where `main` is when the run's turn comes, and a commit `main` has moved on from is not released (the run stays green and says so), since the newer commit's run does it, or has. The release action asks again just before it speaks to the host, because a failed job run again later keeps the plan its run was given (the second review's finding: a stale run's `journeys`, run again after a newer release, would have put the older commit back on production). The cost: if that newer commit's build fails, the older one is not released either, until the next green merge.
- **The run by hand puts production on a named commit** (`gh workflow run ci -f commit=<sha>`, the tip of `main` if none; `-f test=true` for the test site too). It builds nothing and runs no journeys: it is for putting production back, and a journey failing on the test site should not stand in the way of that. The commit is read from the environment and used only once it matches 40 hex characters. It must be a commit of `main` (asked of GitHub: the registry also holds the old version's images, so an image alone is not proof) and must have an image (asked of the registry without a login: the package is public, checked 2026-11-21), both before the host is touched. The job needs no permission beyond `contents: read`. **A restore lasts until the next merge**, which moves production forward again; that includes a merge whose release was already waiting when the restore was run, so it is run when nothing is releasing.
- **What follows from it.** A docs-only push releases too (skipping it needs path filters that interact with the required `build` check; left alone). Work he has not heard yet reaches production with its merge, so "silence after a production release is a pass" is withdrawn: it rested on a release being his own act, with the unheard issues named to him first. A `status:needs-ear` issue now closes on his word only. A page left open keeps its old code until reloaded (#2257).
- **The rules**: `CLAUDE.md`, the pipeline's deploy and autonomy overlays, and the first brake now say that nobody releases by hand, and that running the release by hand or touching the Docker host needs his word. `/deploy-prod` is how production is put on a named commit.
- **Not checked by a tool**: `actionlint` is not installed here and was not added. `shellcheck` passes on the script, the three files parse as YAML, and the pull request's own `build` run loads `ci.yml` and with it `release.yml`. The release jobs themselves first run on the merge: that run is watched to the end. What rests on GitHub's documentation and not on a run here: that the lock on the calling job holds for the whole called workflow, and `queue: max`.


## the budgets count CPU seconds; the engine's grows by the style (2026-11-21, #2273)

Brandon, asked about a test budget with no room left in it: "measuring cpu seconds sounds like a good idea"; of the rule by which the engine's budget grows, "existing growth rule still makes sense to me"; and of the first measurements, "good findings". The engine suite's limit was 28 seconds on the clock and the suite took 26.2 to 27.7 quiet; `main` itself went over (28.2) when run back to back, every session reran the gate "alone" before believing it, and two builders could not trust it while both worked.

- **Measured** (the engine suite on `main`, the clock and the CPU time of everything it started): alone and rested 26.0 to 26.3 s and 182.5 to 184.3 CPU seconds; back to back 26.4 to 26.8 and 182.6 to 187.8; beside a scorecard run 28.0 to 28.5 and 184.8 to 188.3; two suites at once 39.7 and 190.3. The clock ranged over 53%, the CPU time over 4%.
- **So a budget for work the machine does is CPU seconds** (`scripts/budget.ts`: the children's user and system time from `/proc/self/stat`, which holds the whole tree once the command has returned; the clock is printed beside it). The engine suite, its six-seed run and the scorecards are such work. The browser journeys wait on a browser and stay on the clock. Where the machine does not say (not Linux), the figure is said to be unjudged and the run passes on its tests.
- **The rule is restated from what things cost, and its shape changed, which is why this waited for him.** The suite is nine processes on eight cores using about 183 CPU seconds, so its time is the whole work and not its slowest style's, as the old rule supposed. Each style's tests alone: jazz 23.6, funk 22.6, disco 21.2, acoustic 19.9, rock 19.7, the blues 18.7, neo-soul 17.3, reggae 16.1; the files that read no style 2.8; beside each other a style comes to about 22.6. **A written meter costs nothing here**: jazz's tests are 24.3 with its four and 24.8 and 24.3 with one taken out of `WRITTEN`; funk's 22.5, 22.7 and 22.2 with two, one and none (the charts in a meter are played whether it is written or fitted). **Nor does a chart, much**: across the styles a chart is worth a third of a CPU second (jazz has twenty, the others six to eight). So the limit is **4 CPU seconds and 24 for each style**: 196 today against 183.5, the room the clock's budget had when it was set (28 against 26), and above every figure measured under load. The old rule's "2 more for each meter the busiest style has written" is gone: it paid for nothing, and its 6 seconds were where the styles' real cost (nearer 3 seconds each than the rule's 2) had been hiding.
- **Six seeds are three times the push budget** as before (588; measured 507 to 512). **The scorecards are 150 CPU seconds** (measured 83 to 88; the clock's 120 had the same room over its 67).
- **The growth rule applies by itself**: `budget.ts` works the limit out from the styles that ship, and the brake now says a budget growing by the rule is not a raised one. Changing a figure or the rule is still his.
- **The new gate, run** (this branch): alone 182.6 and 183.8 of 196; beside a scorecard run 186.0; two suites at once 192.3 (39.7 s on the clock, where the old gate failed at 28); with about 13% more work planted (the suite, and jazz's tests a second time) it fails at 210.2. Six seeds 512.0 of 588; the scorecards 83.9 of 150. Two suites at once is the nearest to the limit, 2% under: a machine doing twice the work spends about 5% more CPU time on the same suite, and the limit's room is 7%.
- **What the review found, and what was left as it is.** (1) A style is paid 24 whatever it costs, and reggae's costs 17: a cheap ninth style would leave about 7 CPU seconds (3.5%) that a later property could use unasked. The old rule had the same hole and it is left: the other way is a figure for each style, which is a budget raised by hand each time. (2) The room is thin under load: the reviewer's one run, with clips being rendered beside it, was 189.1 of 196. (3) Six seeds have a little more room than they had (15% over the measured, where the clock's 84 had 10%), since three times the push budget is the rule; the scorecards' room is the same as it was. (4) Only what the command waits for is counted; work left running behind it is not (nothing in the suite or the scorecards does this: `scripts/test.ts` waits for every process, `score` is one process). (5) Nothing holds the time on the clock any more: a suite that stopped running its styles side by side would take longer and pass. The clock is printed on every run.

## the trim pass (2026-11-21, #2274)

Brandon: "trim pass can't hurt if you see anything that isn't providing much value anymore". Profiled first, in CPU seconds (the clock moves with the machine): more of a push went to takes the test files render for themselves (about 69 CPU s across the eight styles) than to the library's shared takes (about 33). No kind of shared take is read by fewer than three clauses, so none was merged away. Each change below was measured as every style's process alone, before and after (summed, 137.3 to 122.3 CPU s); each clause touched still fails a fault planted for it.

- **Read once**: both properties of six and twelve in `drums.test.ts` read the dotted-pulse bars, and each rendered every compound chart held quiet and loud again; they share one reading now, through the takes' cache (`takeOf` in `test/takes.ts`). 3.2 s.
- **From the roadmap**: "a timed jam has a shape" and "a level the player sets is held" read only the plan, so they call `plan()` and play nothing (a take's plan is `plan()`'s for the same inputs: checked for every style on three charts and two seeds). 2.4 s.
- **From the library's takes**: "a different seed is a different take" compares the short jams every own chart already plays on each seed; a chart a push plays on one seed (a meter other than 4/4) is still rendered on each. 1.6 s.
- **Sampled on a push, whole on the full run** (`pnpm test:full` renders and checks these as before): the borrowed charts in six and twelve held quiet and loud (a push holds the style's own; every style keeps 46 bars or more at each level against the floor of 10), 2.9 s; the corpus under "a chart with mistakes still plays" dealt round the styles by a row's place, so each row is played on a push by exactly one style (it was a third each), 2.6 s; "every take is a valid MIDI file" on one take in three, the five kinds coming round in turn, 2.3 s.
- **Left whole, because sampling them broke a floor or a tolerance they hold**: the guitar's hand on one chart per instrument (blues 9 bent notes, disco 3, under `enough`); the listening comp on seed 1 (blues, rock and neo-soul under eight takes compared); the soloist's setting on two seeds (disco's share sounding fell past the hundredth it is allowed). No floor was changed to fit.
- **Not taken**: dropping the horn's own takes at 66 and 120 from "a horn breathes", which would leave its 120 checked on a push by nothing. Also left: the determinism replay, the open jam made one pass longer, the jam told to finish, the count-in, and the listening piano against a deaf one with nobody soloing, each of which needs its second take.
- Whole suite after: 169.0 CPU s on a push (183.5 measured at 0417d849 by the brief); the full run 520.4 (507 to 512 before, so unchanged within noise: the caching saves little there and the rest plays whole).

## the suite's processes stay all at once (2026-11-22, #2288)

At nine styles the suite starts ten processes on eight cores, and each style then costs more CPU than it does alone. Measured before changing anything: `pnpm test`'s work with the processes all at once, at most eight at a time, and at most seven, three runs each in turn, quiet and then with a second suite looping beside it (CPU seconds, and seconds on the clock):

| at once | quiet, CPU | quiet, clock | loaded, CPU | loaded, clock | CPU moved by the load |
| --- | --- | --- | --- | --- | --- |
| all ten | 206.8, 210.7, 212.1 (209.9) | 29.8 | 219.8, 229.7, 224.5 (224.7) | 46.3 | 7.0% |
| eight | 204.2, 208.0, 207.2 (206.5) | 33.4 | 217.8, 222.7, 224.0 (221.5) | 50.3 | 7.3% |
| seven | 200.5, 203.0, 202.9 (202.1) | 34.0 | 218.4, 224.6, 221.9 (221.6) | 54.1 | 9.6% |

- **No cap.** A cap at the core count saves 1.6% of the CPU quiet and one below it 3.7%, and each costs about four seconds on the clock (12% to 14%): nine processes of one size do not fit eight places, so the last starts when the first ends. The issue's own bar was a second or two.
- **A cap does not steady the figure under load.** The other suite's processes are what oversubscribe the machine, and ours waiting in a queue does not relieve that: the figure moved as much with a cap as without. The rule stays what `scripts/budget.ts` says: an overrun on a busy machine is run again alone before it is believed. The build check reports its budgets and does not judge them (a runner read 154.8 CPU seconds at nine styles), so only a local run can trip.
- **Room, for the owner to know**: quiet, the nine styles cost 22.9 CPU seconds each beside the others (country alone 21.6) against the rule's 24, and these runs read 207 to 212 of 220. Each style past the core count has raised every style's cost, so a tenth may read over 24 a style quiet. If it does, a cap at the core count is the first thing to try (it buys CPU with clock), before the rule's figures are his to change.

## room in the engine suite's budget, by consolidating (2026-11-22, #2306)

At nine styles `pnpm check` read 213 of 220 and `pnpm test:full` 628 to 649 of 660, with a branch waiting to add about five and ten. Profiled first, changing nothing (each style's process alone, CPU seconds): 151.0 on a push and 430.8 on six seeds, against about 215 and 640 with the ten processes at once, so side by side the machine charges about 1.4 times what each costs alone. Rendering is three quarters of the suite (jazz on six seeds: 33.2 of 44.4 seconds on the main thread inside `render` and `plan`), and a quarter of each process's CPU is V8's own threads. No kind of shared take has fewer than seven readers, no property reads only the chart yet runs once a seed, and the every-key endings are made in country's process alone, once each, for the three properties that read them.

Taken, each its own commit; the nine processes each alone, push and six seeds:

- **A timed jam's lengths planned once a chart.** The same plans, compared as before; about 0.4 across the nine.
- **An ending in three written twice in the home charts played once** (six of them, 219 charts to 213). The counts fall by exactly the duplicates and stay over their floors: walked home in three 644 to 620 on a push (floor 20) and 1932 to 1860 on six (60), stingers 460 to 436 (30) and 1358 to 1286 (90), final tonic chords 934 to 910 (800) and 2818 to 2746 (2400); the rest unchanged. Inside the noise, about 0.1 and 0.3.
- **A note's bar found by halves** (`barAt` in `test/reading.ts`) in eighteen places in fifteen properties that scanned every bar for every note. 147.6 to 145.7, 425.2 to 416.4.
- **The engine's `likeness` keys a note's place by a number, not a string** (`players/solo/critique.ts`): the hottest function in the profile, 8% of jazz's main thread on six seeds and 15% of country's on a push. Output identical: 16,632 takes (every style, every library chart, seeds 1 to 6, jam and song, with and without the soloist) hashed before and after, 0 differ; the goldens byte for byte; `pnpm score` the same to the last digit, its own budget 99.2 to 95.0. 145.7 to 138.0, 416.4 to 395.0.

Tried and not taken:

- **The horn's own breath takes without the drums and the chords** ("a horn breathes" reads only the solo and the tempo). Its 144 takes on the six-seed run were the same with the two seats out, but it saved 0.2 on a push and 2.2 on six seeds, inside the noise, and nothing holds that a solo is the same without its band (the guitar-hand takes below show it is not always). Built, then taken back: the property reads the band that plays.
- **The guitar-hand takes without the drums and the chords** (`handedTakes`: bends, slides, hammer-ons; on six seeds the dearest thing in the suite, 61 CPU seconds): of 1554, 17 in reggae differ in the solo's notes with the two seats out. They keep the band.
- **A take another test already rendered, shared** (a cache key that reads options in any order and a false flag as one left out, for the open jam made longer, the jam told to finish and the listening piano): the set of distinct takes was the same before and after by content hash (4611 on a push, 16388 on six) and 53 and 201 renders fewer, but it cost more than it saved, 98.9 against 100.3 and 100.7 for two styles on six seeds: a take kept for the rest of the process is paid for by the collector. For the same reason **a take's notes found once and kept** (`notesOf` cached) read 152.7 against 147.6 on a push. What a process holds costs CPU here as much as what it renders.

Left for Brandon, with their figures, for whoever next meets the budget (none was taken; each changes what is checked or how the suite runs):

- **The full run's breadth.** On six seeds the guitar hand plays every own chart on every seed (61 CPU seconds alone, about 45 saved if sampled as on a push); the mistakes corpus is played whole in every style (16.3, about 13 saved if dealt round the styles as on a push); the jam told to finish (28.5), the open jam made longer (15.8) and the replay (20.8) play every seed; who is in plans 24 seeds (7.7, about 6 saved at the push's four); the every-key endings are on every seed (10.9; they read the draw).
- **The blues cymbal property's held takes** are on seed 2 where the held takes the other properties read are on seed 1 (0.8 on a push, blues only); sharing them changes which takes it reads.
- **A cap on the processes at once** (decided against in #2288): alone the processes sum to 151 against 213 to 215 at once, so about 60 CPU seconds of a push is the machine's contention; a cap buys some of it back with time on the clock.
- **`--single-threaded` for each process**: jazz alone 19.8 to 17.9 CPU seconds and 12.5 to 17.7 on the clock; the whole suite read 215 to 206, on a reading another suite overlapped.
- **The six-seed run's memory.** Country's process peaks at 1.2 GB on six seeds, so the nine at once ask for more than this machine had free when its memory moved during these readings (swap full): two such runs read 706 and 739 at twice the clock time. It is the machine's to fix, or a cap's. **Corrected the same day (#2299, #2308):** most of the pressure was this machine's own `/tmp`, which is memory-backed and held 2.7 GB of scratch folders and Chrome profiles left by killed renders; with it cleared the same tree read 602 to 622. Measured then: the six-seed run peaks at 8.7 GB in use on the machine, 7.4 GB of it the nine test processes (the largest 1.4 GB), so it needs about 9 GB free of anything else. A reading at twice the usual 85 seconds on the clock is memory, not the suite: look at `/tmp` and `free` before believing it.

Where it stands: read alone, with the horn's takes still trimmed (0.2 and 2.2 less than the tip), `pnpm check` 199.3, 202.7, 203.3, 206.0, 206.7, 208.0 and 209.4; `pnpm test:full` 596.4, 611.8, 616.0, 606.9, 618.3 and 620.8 (and the two under memory pressure). Run side by side with `main` at 9d01de1c, alternately, on the same machine at the same hour: `pnpm test` 220.0 and 220.1 on `main`, 206.2 and 207.8 here, so about 13 CPU seconds (6%) less on a push. That was short of the targets of 200 and 600: about 205 and 610. Read again alone at the tip, later and on a quieter machine: `pnpm check` 196.2, 200.2 and 200.3; `pnpm test:full` 592.4, 604.2 and 609.4. The machine moves a reading by more than the last few seconds argued over here, so the gain is the side-by-side figure, about 13 on a push.

## room in the engine suite's budget again, by making the engine faster (2026-11-26, #2335)

At nine styles and 23 jazz charts `pnpm check` read 208 to 216 of 220 and `pnpm test:full` 622 to 637 of 660. Profiled first, changing nothing: each style's process alone on a push, 142.1 CPU seconds in all (country 20.4, jazz 19.5, funk 18.6, reggae the least at 10.5); every render timed and placed by the test that asked for it. Rendering is 96 of the 142, half of it in takes rendered outside the shared ones (the setting's takes, the guitar hands', the jam made longer, the take played again), and the analysis the properties do on their own is about 3 seconds a style. The standards cost what other charts do: jazz renders 474 takes on a push to funk's 464, the rotation holding the count steady. Duplicates between properties are few (the apparent ones were charts of one title in many keys), as #2306 found, so nothing was gained by sharing takes or trimming them. The suite's time is the engine's, and the engine was made faster without changing a note.

Taken, each its own commit, each proved by hashing 17,928 takes before and after (every style, every library and test chart, seeds 1 to 6; a jam, a song, a jam with the soloist, and the setting at 1 without the band): 0 differ. The goldens and every scorecard are untouched ("nothing moved" in all nine).

- **A guitar's grips of a chord found once and kept**, by the tones, root and floor asked for (`players/chords/guitar.ts`). Country alone 20.4 to about 17.2, acoustic 15.3 to about 14.2.
- **A phrase lined up once for the likeness it is matched by** (`players/solo/critique.ts`): `closest` lined each earlier phrase up again for every candidate after it. About 0.4 a style.
- **The feel draws each place and touch once a take** (`perform/feel.ts`): every note forked two streams by names that come round every bar and pass; each number is now drawn once, and kept without a name made for each note. Rendering about 9% faster.
- **A symbol's tones, a fitted scale, a pattern's cells and a meter's pulses worked out once** (`theory/chord.ts`, `theory/scale.ts`, `perform/grid.ts`, `perform/meter.ts`), handed out frozen; the one caller that changed its cells takes a copy. Each alone inside the noise; together rendering four styles' takes 19.4 to 18.5.

Tried and not taken: an rng stream as a class with shared methods (inside the noise, three readings each way); a larger young generation for the collector (`--max-semi-space-size`, nothing); building each note event once in the feel, a symbol's intervals as a set (nothing).

Re-planting: no test file changed and no property reads a different take (the hashes), so the ten dearest properties are the same code on the same takes and a fault planted for them fails as it did. What is new is the caches, so faults were planted there: a guitar's grips kept without the root (country: 11 fail, the goldens and ten properties, among them "a chord keeps its identity" and the open-shape chicks), the touch kept without the pitch (jazz: the goldens), a phrase's line-up found by its slot alone (jazz: 73 of 94 fail).

Where it stands, each read alone: `pnpm check` 198.6, 195.6 and 199.5 (and 193.9, 197.0 and 197.9 beside `main`); `pnpm test:full` 558.0, 565.1, 562.0 and 567.6. Run side by side with `main` at 7e7e411b, alternately, on the same machine at the same hour: `pnpm test` 219.1 and 222.1 on `main` (over its 220) against 193.9 to 197.9 here, about 24 CPU seconds (11%) less on a push; `pnpm test:full` 652.2 against 567.6, about 85 (13%) less. `pnpm score`'s own budget 89.1 of 150. The push gains less than the full run since some of each process's cost is fixed (about a third of its CPU is off the main thread, the compiler's mostly, whatever the seeds).

## fallow for a sweep, not a gate (2026-12-03)

[fallow](https://fallow.tools) reads the whole repository as one import graph in under two seconds: what nothing imports, import cycles, and which package may import which. It is not a dependency and not in CI; `pnpm dlx fallow dead-code` runs it, and `.fallowrc.jsonc` is what it needs to read this repository right (every file in `scripts/` is a root; the packages' boundaries as zones, which adds `styles`, `cli` and `app` to what Biome already holds for `engine` and `audio`).

- **Not a gate**, because its complexity and duplication counts fail on what is meant to be here: long property tests, and styles that are data and share it.
- **`fallow fix` is not run as it stands.** It removes an unused `export` rightly, but it also answers a name used in two files by writing `ignoreExports: ["*"]` for both into the config, which hides every later finding in them. Run it, then take that block out; the rule it answers is off here, since the compiler refuses a real clash.
- **It does not see a method called through a typed parameter**: it calls `Scheduler.append` unused, and `test/audio.test.ts` calls it. A class member it names is checked by hand.
- **It says nothing about the suite's budget**, which is CPU seconds. `--production --include-entry-exports` does list what only tests and scripts use.

The first sweep: 34 exports nothing imported lost the word (two were dead outright and went: `gainToDb`, and `blues` in `test/reading.ts`). No take can differ: no line that runs changed.

## The rules a machine can hold are lints, and the prose that said them is gone (2026-12-06)

Every sentence written for an agent (`CLAUDE.md`, the pipeline's overlays, `docs/`, `prompts/`) was sorted three ways: it repeats the code, a machine could hold it, or it is a judgment. Only the third stays as prose.

- **`scripts/rules.ts`, run by `pnpm lint`**, holds what was only written before: no style named in the engine, no word of music in the audio package, tests only under `test/` with no mock and none switched off, the one Playwright spec and its six journeys, each bar line of an example in `docs/CHART_FORMAT.md` in the corpus, every file and `pnpm` script the docs and the code's comments name being there, no email or private address in what is committed, the no-reply address on commits, rendered skills unedited, and a moved golden having its line here. Each was made to fail once, to see that it can.
- **`biome.json` gained three zones**: a style imports only the engine, the CLI nothing of the app or the audio, and a test a package by its name and never its internals (`docs/TESTING.md`, rule 1). `.fallowrc.jsonc` said the first two and no gate ran it.
- **Gone, because the code says it now**: `PLAN.md` and `docs/MILESTONES.md` (the kickoff's map and stages, all built), the brief's sections that described the design before it existed (kept: what it is, the use cases, the concepts, what the players and the app must do, the non-goals), the commands and budget figures copied into `CLAUDE.md` (`package.json`, each script's own header and `ensemble --help` say them, and the copies had drifted: the doctrine said five journeys, `CLAUDE.md` that audio may import the engine), and the briefs under `prompts/` that have been run (four stay: two that code cites, and the last brief of a style and of a meter, as the pattern). All of it is in git's history.
- **A lint, not a test**: `docs/TESTING.md` rations tests of the band; this checks the repository and costs under a second, outside the suite's budget.

## What the remaining prose earns, measured: the pipeline's build text and `CLAUDE.md`'s commands go (2026-12-06)

Two shipped fixes (#2415, #2394) were reverted in a scratch tree and built again 24 times by fresh agents under three sets of text (a minimal `CLAUDE.md`; that plus `docs/`; that plus the pipeline), graded by hidden probes (the shipped property, a stub of the worker, the gates) and a blind judge on another model. The rule was written first: larger text beats smaller by 2 points of 20 or it goes. The protocol, every transcript and the report are under `out/ablation/`.

- **Minimal 14.5, with `docs/` 19.5, with the pipeline 19.0, the pipeline run through `/cycle` 17.0.** The shipped fixes scored 19.
- **Kept, because it beat minimal by 5**: `docs/` and `CLAUDE.md`'s full rules and reading list. Without them two of three runs on the bass stopped and asked instead of making the engine's call.
- **Gone, because it did not beat the smaller set by 2**: `CLAUDE.md`'s "Commands" section and the pipeline lines of "The repository" (`package.json`, the scripts' headers, the skills' own descriptions and branch protection say them), and the overlays `implement.md`, `review-routing.md`, `doctrine-gates.md` and `doctrine-preamble.md`.
- **Not judged, so kept**: what neither task could reach (the ear rules, `done.md`, the tracker skills, the audio notes, the music notes' style parts, `ear-reviewer`, which no run called even where the routing table asked for it). Three runs a cell on two small fixes: the next ablation wants a task that moves a scorecard.

## The second ablation, on a change that moves a scorecard: nothing more goes (2026-12-09)

#2450 was built again from its parent commit by fresh agents under four sets of text (minimal; `CLAUDE.md` and `docs/`; the pipeline as pruned, through `/cycle`; the pipeline with the four deleted overlays back), ten runs finished of twelve. The rules were written first; the protocol and the report are `out/ablation/PROTOCOL-2.md` and `REPORT-2.md`.

- **The four overlays stay deleted**: the pruned pipeline scored 20, 20 and 19 of 20; with the overlays back, 17 and 19.
- **`ear-reviewer` stays**: all five finished pipeline runs called it, as the issue asked. It ran after the builder had found the one thing that separated the runs (the drafted fix leaves a figure in threes hanging a leading note), so it moved no score here.
- **The music notes' "read when" line holds**: the part X-B-11 lives in was opened in six of the seven runs that had it. The first round's "never opened" was its tasks.
- **Through `/cycle` all three runs found the figure in threes; two of five plain runs did**, at about 2.7 times the cost. Three runs a side: a lean.
- **Not clean**: a memory cap killed two runs, and the three minimal runs read the removed docs out of git history. None was made again, since no outcome could change a rule.

## `ensemble count`: the count a player's change is measured by, made once (2026-12-09, #2462)

#2449 and #2450 each asked how often a thing happens, by style, over every library chart, before and after. Nothing made that count, so each builder wrote a script for it: in the second ablation ten of ten did, most ran theirs eight or nine processes wide at over 1 GB each (they kept every take), and the runs that counted at fewer tempos missed the figure in threes.

- **A query is a file the caller writes**, not a set of built-in questions: X-B-11's rule (which chords, which notes, what "only passes" means) is forty lines no flag could say. It is a function of one take that returns its hits as lines and how many places it judged. It lives anywhere, under `out/` for a count nobody keeps, and asks for the engine by name.
- **A command of the CLI**, `pnpm ensemble count <query.ts>`, beside `read` and `score`: `ensemble --help` lists it, and a script under `scripts/` is found by nobody.
- **The takes**: every style on every library chart, a 4-pass jam with the soloist, seeds 1 to 20, at the chart's own tempo and again at the style's usual one where the two differ (the suite's pinned takes are at the first, the app plays a borrowed chart at the second). `--tempo chart` is #2450's count as its record has it. `--energy` holds the level.
- **`--base <ref>` counts that commit beside the working tree** with the same query: the commit's `packages/engine`, `packages/styles` and `library` are unpacked to a scratch directory, and a resolve hook (`module.registerHooks`) gives each worker its own tree's engine and styles under their package names, whoever imports them. So no worktree, and no `node_modules` to link. It also says how many takes differ, by a digest of each take's events.
- **Memory**: a style is a process, four at a time unless told, and a take is dropped once counted.
- **Measured** on #2450's own count (`--tempo chart --base b30d92f1`, nine styles, 28,440 takes): 249 s on the clock, 356 MB the largest process, four at a time. The parent commit breaks the rule 155 times in the blues, 134 in reggae, 6 in funk, 5 in acoustic, 2 in rock, 1 in country and nowhere else, `main` nowhere: #2450's table, line for line. Set against f5359895 itself, 104 blues takes differ, as that record says (against `main`, 107: #2424 came after).
- **No test**: it is a tool, and `docs/TESTING.md` rations tests of the band.

## A mutation tool on this suite: tried, not usable (2026-12-03, written down 2026-12-12)

`fallow mutation` (3.52.0) was run on `packages/engine/src/neck/` as an experiment. It is not a routine check here, and another general mutation tool will not give a different answer.

- **The cost**: a 105-line file, 42 mutants, 3,043 CPU seconds with `ENSEMBLE_STYLES=blues` (the push suite's whole budget was 220 then). Without it, the run hit ten minutes with one mutant done.
- **Why**: the suite renders its takes once a process at module load and every test reads them, so per-test coverage says every test covers every mutant, and each survivor runs the whole suite twice. The tool also runs the test files itself, not `scripts/test.ts`, and takes `smoke/app.spec.ts` for a `node:test` file, so every run is "partial" and its list of redundant tests is never computed.
- **The unit is wrong too**: a test file here holds three or four large properties. What can be trimmed is a clause, a seed or a rendered take, not a test.
- **What the run did find** is #2389 (`chords.md`, "The neck: what its properties now hold, and a grip loses its shape's name").
- **Not tried**, for the budget: coverage of `test/*.ts` itself, to find clauses that never run, and a log of which test reads which take and what it cost to render.
