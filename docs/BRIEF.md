# Ensemble: project brief

This is what the project is for and what it must not become. The sections that described the design before it was built (the pipeline, the critic, styles, export, audio, the stack) are gone: the code and `docs/decisions/` say those now. The section numbers are the original ones.

## 1. What this is

Ensemble is a backing band in a browser. You give it chord changes and a style, and a rhythm section plays them: drums, bass, a chord instrument, and optionally a soloist. It is a personal tool for one musician (Brandon, who plays bass and guitar) to practice, improvise, and sketch songs.

This is a ground-up rewrite. A previous version exists and works, but it grew out of experiments and its structure reflects that history. There are no users to migrate and nothing in the old design is binding. The old code is deliberately absent from this folder. What carries over is musical knowledge, in `docs/MUSIC_NOTES.md`.

## 2. The three use cases

In priority order:

1. **Jam.** Pick up an instrument, choose a progression and a style, and play over a looping band. This is most sessions. It must take seconds to start. A jam can have a loose time limit, and the band lands a real ending when the time is up.
2. **Write.** Enter a song quickly by typing chords, then shape it: which instruments play in which sections, and how intense each section is.
3. **Export.** Send the band's performance to Logic Pro as editable MIDI tracks, to get past the blank-project problem. Drums, bass, and chords are required. The soloist comes along because it is produced the same way.

## 3. Core concepts

| Concept | Meaning |
|---|---|
| **Chart** | A song's harmony and form: sections, bars, chords, key, meter. Stored as plain text (`docs/CHART_FORMAT.md`). Layer one. |
| **Arrangement** | Who plays in each section and how hard. A grid of sections by players. Layer two. Optional. |
| **Style pack** | Data describing how a band plays a genre: grooves, voicing rules, bass behavior, anticipation habits, endings, default arrangement arc, mix preset. |
| **Plan** | The complete roadmap of one performance: an ordered list of section passes, each with arrangement values, from count-in to final chord. |
| **Player** | A generator for one seat in the band. Reads the plan and what other players have written, emits events. |
| **Event** | A note or marker with a musical time. The only thing players produce. |
| **Critic** | Scoring functions that judge musical material. Used to choose among candidates and to report quality over many seeds. |
| **Take** | One performance, fully determined by chart, style, plan options, and a seed. |

## 5. The players

`docs/MUSIC_NOTES.md` holds the detailed musical rules from the previous version. This section says what each seat must achieve and where the previous version fell short.

### 5.1 Drums and bass

These were the strongest parts before. Preserve that quality. Bass benefits from knowing each chord's function in the key (a V going to a I invites different approach notes than a static vamp), which the chart model provides.

### 5.2 Chords (comping)

Previously acceptable but rhythmically weak, with voicings and register left partly to chance. Requirements:

- **A real voicing engine.** Smooth voice leading from chord to chord. A register floor so nothing muddy sits near the bass. A ceiling that stays under the soloist. Style-appropriate shapes: rootless voicings in jazz, triads and smaller shapes elsewhere.
- **Rhythm as conversation.** Comping reads the soloist's phrases and the drum part, and places itself accordingly.
- **Instrument idioms.** The chord seat is an instrument, not a generic part: keys, electric guitar, acoustic guitar. A strummed acoustic guitar has strum direction, string order, and open voicings. The seat's interface must allow different idioms to produce very different note patterns from the same harmony.

### 5.3 Soloist

The weakest part before, with high variance: sometimes excellent, sometimes aimless wandering or phrases that feel out of place. Brandon uses it as a practice partner that plays interesting melodies over the changes and occasionally throws him off. Requirements:

- **Generate in phrases, not notes.** A motif, a repetition, a variation, an answer, space. Phrases must know about earlier phrases. A solo has an arc of register and density across a pass and across the jam.
- **Target notes.** Phrases aim at strong chord tones on the changes.
- **Candidates and selection.** For each phrase slot, generate several candidates and let the critic choose. The good output already exists in the distribution; selection moves the average toward it.
- **Instrument idiom.** Phrasing fits the instrument. A horn-like voice breathes. A keyboard voice need not.
- **Instrument choice is the user's.** Default to instruments that sample convincingly (piano, electric piano, organ, vibraphone). Do not auto-pick by genre.

### 5.4 Anticipation belongs to the style

Charts notate harmony on the beat. Pushing a chord early is something a rhythm section does because of the style (a swing pianist anticipating by an eighth, a salsa bassist arriving a beat ahead, a funk band pushing the "and" of four). Players apply anticipation according to the style pack. This is what lets one chart play correctly in every style. The chart format can still express unusual composed syncopation explicitly; see the format spec.

## 11. The app

A static, installable PWA that works offline. No server. The one exception: from production only, the app posts a few anonymous counts of its use (a chart opened, a play started, a style changed) to the owner's own Umami, and nothing when do-not-track is set (`packages/app/src/counts.ts`).

**Views:**

- **Library.** Built-in and user charts. Starting a jam from here takes one or two taps.
- **Editor.** Text on one side, the rendered chart on the other, updating as you type, with diagnostics shown in place. On touch devices, a key row above the keyboard supplies the format's special characters (`|`, `.`, `%`, `#`, `b`, `/`, `:`, `[`, `]`).
- **Play.** The chart, plus transport, style, tempo, key, and jam length. Requirements for the chart display:
  - The whole form fits on one screen at any size. No scrolling during play.
  - Four bars per line by default, so phrase structure is visible.
  - Compact chord typography: large root, smaller quality and extensions, one consistent symbol set.
  - A playhead that highlights the current bar and gives the next change slight emphasis.
  - Chord display as names, numerals, or both stacked.
  - A thin status strip: pass N of M, time remaining, a clear "last pass" cue, the energy arc of the plan, and whether the soloist is playing or laying out.
  - On phones, a focus mode showing only the current and next line, large.
- **Arrangement grid** (later stage). Sections as columns, players as rows, each cell off or an intensity level, with a per-section energy value that sets defaults. This is the editor for layer two.
- **Takes.** Save a seed, replay it, export it.

The chart display follows the long-standing lead-sheet grid convention. Give the app its own visual identity; do not imitate another product's look. Motion is short and eased out, says where a thing came from, never delays a press, and is off where the device asks for less.

**Storage:** charts are stored as text in the browser, with import and export as plain files.

**Input:** laptop first, but everything must work well on a phone, which is the device that sits next to the instrument.

## 13. Non-goals

- Listening to the user's playing (audio or MIDI input) and reacting to it.
- Any server, accounts, sync, or sharing. The counts of use sent to the owner's own Umami from production are the exception, and they never carry an identifier, a cookie, a referrer, the address, or a chart of the player's own beyond the word "own".
- Convincing wind or lead-guitar sounds in the browser.
- Melody or lyric entry.
- Live MIDI output to a DAW. File export only for now.
- Feature parity with the previous version. Thirteen genres existed; eight are planned, three first.
- Notation of hits, stops, and kicks. The format reserves syntax; nothing implements it yet.
