// Musical properties of the soloist, and of the piano around the soloist. See
// docs/TESTING.md, kind 2. Each test names its rule; none of them knows how the engine is built.

import assert from "node:assert/strict";
import { test } from "node:test";
import type {
  NoteEvent,
  Plan,
  PlanBar,
  Seat,
  SoloChoice,
  Take,
  TakeOptions,
  WrittenNote,
} from "@ensemble/engine";
import {
  burstPhrases,
  chordFamily,
  chordScale,
  chordTones,
  contextOf,
  createRng,
  displacedPhrases,
  isCompound,
  MEASURES,
  middlePulses,
  onPulse,
  PPQ,
  parse,
  parseMeter,
  pitchClass,
  plan,
  pulseTicks,
  render,
  SOLO_INSTRUMENTS,
  soloPart,
  soloRoles,
  swing,
  threesPhrases,
  tierOf,
  timedNotes,
  toMidi,
  tripletPhrases,
} from "@ensemble/engine";
import { barAt, chordsUnder, harmonyOf, POCKET, strikesOf } from "./reading.ts";
import {
  enough,
  FULL,
  type Jam,
  type JamSpec,
  LIBRARY,
  made,
  notesOf,
  only,
  ownCharts,
  readSmf,
  SEEDS,
  SOLO_SECTION,
  STYLES,
  soloistTakes,
  stressTakes,
  TWO_SOLOS,
  takeOf,
  takes,
  written,
} from "./takes.ts";

// ── the soloist ─────────────────────────────────────────────────────────────

/** A section of eight bars and a twelve-bar blues: the blues is a chorus's second eight-bar span. */
const EIGHT_AND_A_BLUES = parse(
  "title: Eight and a Blues\nkey: F\n\n[A]\n| F | Bb | F | C7 |\n| F | Bb | C7 | F |\n\n[B]\n| F7 | % | % | % |\n| Bb7 | % | F7 | % |\n| C7 | Bb7 | F7 | C7 |\n",
).chart;

/** Where a take's solo phrases start, as the soloist reads them from the plan: their first bars. */
const phraseStarts = (roadmap: Plan, style: Jam["style"]): number[] =>
  [...soloRoles(roadmap, style, 1).keys()].sort((a, b) => a - b);

/**
 * Checks that a plan's solo phrases tile the bars the soloist leads and are the form's phrases
 * but where the style's phrasing regroups an eight-bar span: two whole four-bar phrases of one
 * section, the first an odd one of the section, in a section of a multiple of eight bars, the
 * soloist's throughout; taken in turn by the spans counted on from the solo's second chorus,
 * its first keeping the form's fours, and in its last chorus the climb and the wind-down too.
 * Returns the phrases regrouped.
 */
function phrasedAsAsked(roadmap: Plan, style: Jam["style"], where: string): number {
  const phrasing = style.solo.phrasing ?? [];
  const leads = (bar: PlanBar | undefined) => bar?.kind === "music" && bar.solo !== null;
  const asked = new Set<number>();
  /** Where a span regrouped moves its second phrase's first bar to. */
  const moves = new Map<number, number>();
  let chorus: PlanBar | undefined;
  /** Each solo counted from 1, and the chorus each phrase the form starts belongs to. */
  let solo = 0;
  const choruses = new Map<number, number>();
  const candidates: { bar: PlanBar; chorus: number; solo: number }[] = [];
  let regrouped = 0;
  roadmap.bars.forEach((bar, i) => {
    if (!leads(bar)) return;
    const before = roadmap.bars[i - 1];
    const fresh =
      !leads(before) ||
      before!.section.occurrence !== bar.section.occurrence ||
      before!.solo!.chorus !== bar.solo!.chorus ||
      before!.pass !== bar.pass;
    if (!leads(before) || before!.solo!.chorus !== bar.solo!.chorus) {
      chorus = bar;
      if (bar.solo!.chorus === 0) solo++;
    }
    if (fresh || bar.phrase.bar === 0) {
      asked.add(bar.index);
      choruses.set(bar.index, chorus!.index);
    }
    // An eight-bar span the style may regroup starts here.
    const eight = roadmap.bars.slice(i, i + 8);
    const spans =
      phrasing.length > 0 &&
      bar.phrase.bar === 0 &&
      bar.phrase.index % 2 === 0 &&
      bar.section.bars % 8 === 0 &&
      eight.length === 8 &&
      eight.every(
        (one, k) =>
          leads(one) &&
          one.solo!.chorus === chorus!.solo!.chorus &&
          one.section.occurrence === bar.section.occurrence &&
          one.phrase.length === 4 &&
          one.phrase.bar === k % 4,
      );
    // The solo's first chorus keeps the form's fours.
    if (spans && bar.solo!.chorus > 0) candidates.push({ bar, chorus: chorus!.index, solo });
  });
  // The spans are counted on through a solo from its second chorus.
  let span = 0;
  let counting = 0;
  // In the solo's last chorus its climb and its wind-down keep the form's phrases (SO-05): the
  // phrase `fromEnd` from the chorus's end, and its last.
  const { fromEnd } = style.solo.arc.peak;
  for (const { bar, chorus: key, solo: one } of candidates) {
    if (one !== counting) [counting, span] = [one, 0];
    const own = [...asked].filter((start) => choruses.get(start) === key).sort((a, b) => a - b);
    const [index, count] = [own.indexOf(bar.index), own.length];
    const climbs = (k: number) => k === Math.max(0, count - 1 - fromEnd) || k === count - 1;
    if (bar.solo!.chorus === bar.solo!.of - 1 && (climbs(index) || climbs(index + 1))) continue;
    const first = Number(phrasing[span++ % phrasing.length]!.split("+")[0]);
    if (first !== 4) {
      moves.set(bar.index + 4, bar.index + first);
      regrouped += 2;
    }
  }
  for (const [from, to] of moves) {
    asked.delete(from);
    asked.add(to);
  }
  const starts = phraseStarts(roadmap, style);
  for (const start of starts) {
    assert.ok(
      leads(roadmap.bars[start]),
      `${where}: a phrase in bar ${start}, which it does not lead`,
    );
  }
  assert.deepEqual(
    starts,
    [...asked].sort((a, b) => a - b),
    `${where}: the phrases are not the form's, regrouped as ${style.id}'s phrasing says (a phrase across a section, a chorus or a pass, or one regrouped where it is not asked)`,
  );
  return regrouped;
}

test("the soloist is off unless asked for; asked for, it rests through the intro and a written ending, lays out and returns, and never solos more than three choruses in a row; its phrases tile the bars it leads, none across a section, a chorus or a pass, each the form's own but where the style phrases off the four-bar grid (two four-bar phrases of a section regrouped 3+5 or 5+3, as its phrasing says in turn over the eight-bar spans counted on from the solo's second chorus, its first on the grid, and in its last the span of the climb and the wind-down left as the form has it), and made longer an open jam phrases what it played as it did; and on a chart with a section labelled Solo, asked for, the soloist has the lead in exactly those sections, every time round from the first pass, and in no other bar; each time round is the next chorus of an arc of at most three, which knows its length", () => {
  for (const style of STYLES) {
    let regrouped = 0;
    for (const chart of ownCharts(style)) {
      const written = parse(chart.text).chart;
      for (const passes of [1, 2, 3, 4, 6, 9]) {
        const without = plan(written, style, { mode: "jam", passes });
        assert.ok(
          without.bars.every((bar) => bar.solo === null && bar.seats.solo === null),
          `${chart.file}: a soloist nobody asked for`,
        );

        const roadmap = plan(written, style, { mode: "jam", passes, solo: true });
        const where = `${chart.file}, ${passes} passes`;
        const byPass = new Map<number, PlanBar[]>();
        for (const bar of roadmap.bars) {
          assert.equal(bar.solo !== null, bar.seats.solo !== null, `${where}: bar ${bar.index}`);
          if (bar.kind !== "music" || bar.section.role !== "body") {
            assert.equal(bar.solo, null, `${where}: a solo outside the form, bar ${bar.index}`);
          } else {
            byPass.set(bar.pass, [...(byPass.get(bar.pass) ?? []), bar]);
          }
        }
        // A pass is all solo or all rest, and one chorus of the solo throughout.
        const turns = [...byPass.values()].map((bars) => {
          const marks = new Set(bars.map((bar) => JSON.stringify(bar.solo)));
          assert.equal(marks.size, 1, `${where}: a pass that changes its mind`);
          return bars[0]!.solo;
        });
        assert.ok(
          turns.some((turn) => turn !== null),
          `${where}: the soloist never plays`,
        );
        if (passes >= 2) assert.equal(turns[0], null, `${where}: the band states the form first`);
        let run = 0;
        turns.forEach((turn, pass) => {
          run = turn ? run + 1 : 0;
          assert.ok(run <= 3, `${where}: more than three choruses in a row`);
          if (!turn) return;
          // The solo counts its choruses in order and knows how many it has.
          assert.equal(turn.chorus, run - 1, `${where}: pass ${pass} is chorus ${turn.chorus}`);
          const left = turns.slice(pass).indexOf(null);
          const remaining = left < 0 ? turns.length - pass : left;
          assert.equal(turn.of, turn.chorus + remaining, `${where}: pass ${pass} of ${turn.of}`);
        });
        if (passes >= 6) {
          assert.ok(turns.slice(1).includes(null), `${where}: the soloist never lays out`);
        }
        regrouped += phrasedAsAsked(roadmap, style, where);

        // An open jam's solo does not depend on how long the jam turns out to be, nor how it is phrased.
        const open = (n: number) =>
          plan(written, style, { mode: "jam", open: true, passes: n, solo: true });
        const shorter = open(passes);
        const longer = open(passes + 1);
        assert.deepEqual(
          longer.bars.slice(0, shorter.bars.length).map((bar) => bar.solo),
          shorter.bars.map((bar) => bar.solo),
          `${where}: an open jam's solos moved when it grew`,
        );
        assert.deepEqual(
          phraseStarts(longer, style).filter((bar) => bar < shorter.bars.length),
          phraseStarts(shorter, style),
          `${where}: an open jam's phrases moved when it grew`,
        );
      }
    }

    // Never a twelve-bar blues, whose IV wants its fifth bar, in any style: here one that is a
    // chorus's second eight bars, after a section of eight.
    for (const passes of [2, 4]) {
      const where = `${style.id}, eight bars and a blues, ${passes} passes`;
      phrasedAsAsked(
        plan(EIGHT_AND_A_BLUES, style, { mode: "jam", passes, solo: true }),
        style,
        where,
      );
    }
    // A style that phrases off the grid does, on its own charts; one that does not, never.
    const offGrid = (style.solo.phrasing ?? []).some((one) => one !== "4+4");
    assert.equal(regrouped > 0, offGrid, `${style.id}: ${regrouped} phrases regrouped`);

    // A chart with a section labelled Solo has said where the solo goes.
    const sectioned = parse(SOLO_SECTION.text).chart;
    for (const passes of [1, 2, 3, 4, 5, 6, 9]) {
      const where = `${SOLO_SECTION.file}, ${passes} passes`;
      assert.ok(
        plan(sectioned, style, { mode: "jam", passes }).bars.every(
          (bar) => bar.solo === null && bar.seats.solo === null,
        ),
        `${where}: a soloist nobody asked for`,
      );
      const roadmap = plan(sectioned, style, { mode: "jam", passes, solo: true });
      phrasedAsAsked(roadmap, style, where);
      const times = new Map<number, PlanBar[]>();
      for (const bar of roadmap.bars) {
        assert.equal(bar.solo !== null, bar.seats.solo !== null, `${where}: bar ${bar.index}`);
        const named =
          bar.kind === "music" &&
          bar.section.role === "body" &&
          bar.section.identity.startsWith("solo");
        assert.equal(bar.solo !== null, named, `${where}: bar ${bar.index} (${bar.section.label})`);
        if (named)
          times.set(bar.section.occurrence, [...(times.get(bar.section.occurrence) ?? []), bar]);
      }
      const turns = [...times.values()];
      assert.deepEqual(
        turns.map((bars) => bars[0]!.pass),
        Array.from({ length: passes }, (_, pass) => pass),
        `${where}: the passes the Solo section is the soloist's`,
      );
      turns.forEach((bars, n) => {
        const marks = new Set(bars.map((bar) => JSON.stringify(bar.solo)));
        assert.equal(marks.size, 1, `${where}: a time round that changes its mind`);
        const turn = bars[0]!.solo!;
        assert.equal(turn.chorus, n % 3, `${where}: time ${n} is chorus ${turn.chorus}`);
        const of = Math.min(3, turns.length - (n - turn.chorus));
        assert.equal(turn.of, of, `${where}: time ${n} of ${turn.of}`);
      });
      // Here too an open jam's solo does not depend on how long the jam turns out to be.
      const open = (n: number) =>
        plan(sectioned, style, { mode: "jam", open: true, passes: n, solo: true }).bars;
      const shorter = open(passes);
      assert.deepEqual(
        open(passes + 1)
          .slice(0, shorter.length)
          .map((bar) => bar.solo),
        shorter.map((bar) => bar.solo),
        `${where}: an open jam's solos moved when it grew`,
      );
    }
  }
});

test("the soloist from the top: asked for in a jam, it has the lead from the first pass in every style on a chart with no section labelled Solo, and its solos are those of a jam a pass longer, moved up past the band's pass (an open jam made longer keeps them); a song, and a chart with a section written for the solo, are played as they are without it", () => {
  const turns = (bars: readonly PlanBar[]) => {
    const byPass = new Map<number, string>();
    for (const bar of bars) {
      if (bar.kind === "music" && bar.section.role === "body") {
        byPass.set(bar.pass, JSON.stringify(bar.solo));
      }
    }
    return [...byPass.values()];
  };
  const soloSection =
    "title: Solo\nkey: C\n\n[A]\n| C | F | G | C |\n\n[Solo]\n| C | F | G | C |\n";
  for (const style of STYLES) {
    for (const chart of ownCharts(style)) {
      const written = parse(chart.text).chart;
      for (const passes of [1, 2, 3, 4, 6, 9]) {
        const where = `${style.id}, ${chart.file}, ${passes} passes`;
        const top = plan(written, style, { mode: "jam", passes, solo: true, soloFromTop: true });
        const first = top.bars.filter((bar) => bar.kind === "music" && bar.pass === 0);
        const named = top.bars.some((bar) => bar.section.identity.startsWith("solo"));
        assert.ok(
          named ||
            first.filter((bar) => bar.section.role === "body").every((bar) => bar.solo !== null),
          `${where}: the first pass is not the soloist's`,
        );
        const longer = plan(written, style, { mode: "jam", passes: passes + 1, solo: true });
        assert.deepEqual(turns(top.bars), turns(longer.bars).slice(1), `${where}: the solos`);
        const open = (n: number) =>
          turns(
            plan(written, style, {
              mode: "jam",
              open: true,
              passes: n,
              solo: true,
              soloFromTop: true,
            }).bars,
          );
        assert.deepEqual(open(passes + 1).slice(0, passes), open(passes), `${where}: open`);
      }
      const song = { mode: "song", solo: true } as const;
      assert.deepEqual(
        plan(written, style, { ...song, soloFromTop: true }),
        plan(written, style, song),
        `${style.id}, ${chart.file}: as a song`,
      );
    }
    const sectioned = parse(soloSection).chart;
    const jam = { mode: "jam", passes: 4, solo: true } as const;
    assert.deepEqual(
      plan(sectioned, style, { ...jam, soloFromTop: true }),
      plan(sectioned, style, jam),
      `${style.id}: a chart with a Solo section`,
    );
  }
});

test("the band builds with the solo: it never comes down from one chorus of a solo to the next, and under the last of three it is louder than under the first, wherever in the time round a solo's last chorus falls", () => {
  for (const style of STYLES) {
    // A chart with a Solo section too: the band builds with the solo wherever the chart puts it.
    for (const chart of [...ownCharts(style), SOLO_SECTION]) {
      const written = parse(chart.text).chart;
      for (const passes of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20]) {
        const roadmap = plan(written, style, { mode: "jam", passes, solo: true });
        const level = new Map<number, number[]>();
        const mark = new Map<number, NonNullable<PlanBar["solo"]>>();
        for (const bar of roadmap.bars) {
          if (!bar.solo) continue;
          level.set(bar.pass, [...(level.get(bar.pass) ?? []), bar.energy]);
          mark.set(bar.pass, bar.solo);
        }
        const mean = (pass: number) => {
          const values = level.get(pass)!;
          return values.reduce((sum, value) => sum + value, 0) / values.length;
        };
        for (const [pass, solo] of mark) {
          // A band that takes its breath under the middle of a solo is pulling against it.
          if (solo.chorus > 0) {
            assert.ok(
              mean(pass) >= mean(pass - 1) - 1e-9,
              `${chart.file}, ${passes} passes: the band comes down under the solo at pass ${pass}`,
            );
          }
          if (solo.chorus !== 0 || solo.of === 1) continue;
          const last = pass + solo.of - 1;
          const where = `${chart.file}, ${passes} passes, the solo from pass ${pass}`;
          assert.ok(mean(last) >= mean(pass) - 1e-9, `${where}: ${mean(pass)} then ${mean(last)}`);
          // Louder by a fiftieth of the range at least, less for a style that plays its arc
          // shallower: reggae's builds are heard in dynamics only, at half depth (ST-reggae-34).
          if (solo.of === 3) {
            assert.ok(
              mean(last) > mean(pass) + 0.02 * style.arc.depth,
              `${where}: no build under the solo`,
            );
          }
        }
      }
    }
    // Two Solo sections a time round: a solo's last chorus may fall in either. Where the pass
    // the band would peak on by itself holds a solo's last chorus, the band peaks there with the
    // soloist too; and after the peak, under each later solo that ends before the last pass, the
    // band is louder on the pass with its last chorus than on the pass with its first.
    const twice = parse(TWO_SOLOS).chart;
    for (let passes = 3; passes <= 12; passes++) {
      const where = `${style.id}, two Solo sections, ${passes} passes`;
      const means = (bars: readonly PlanBar[]) => {
        const sums = Array.from({ length: passes }, () => [0, 0]);
        for (const bar of bars) {
          if (bar.kind !== "music" || bar.section.role !== "body") continue;
          sums[bar.pass]![0]! += bar.energy;
          sums[bar.pass]![1]! += 1;
        }
        return sums.map(([sum, n]) => sum! / n!);
      };
      const peakOf = (levels: readonly number[]) => levels.indexOf(Math.max(...levels));
      const alone = peakOf(means(plan(twice, style, { mode: "jam", passes }).bars));
      const roadmap = plan(twice, style, { mode: "jam", passes, solo: true });
      const level = means(roadmap.bars);
      const peak = peakOf(level);
      const sections = roadmap.bars
        .filter((bar) => bar.solo && bar.barInSection === 0)
        .map((bar) => ({ pass: bar.pass, ...bar.solo! }));
      const ends = (mark: { chorus: number; of: number }) =>
        mark.of > 1 && mark.chorus === mark.of - 1;
      if (sections.some((mark) => mark.pass === alone && ends(mark))) {
        assert.equal(peak, alone, `${where}: the band peaks off the solo's last chorus`);
      }
      for (const [i, first] of sections.entries()) {
        if (first.chorus !== 0 || first.of === 1 || first.pass <= peak) continue;
        const last = sections[i + first.of - 1]!;
        if (last.pass >= passes - 1 || last.pass === first.pass) continue;
        assert.ok(
          level[last.pass]! > level[first.pass]! + 1e-9,
          `${where}, the solo from pass ${first.pass}: ${level[first.pass]} then ${level[last.pass]}`,
        );
      }
    }
  }
});

/**
 * A take's solos: each one's notes, and the plan bars it has the lead in. A solo runs from its
 * first chorus to its last, across any rest the form puts between them (a chart's Solo section
 * comes round once a pass).
 */
function solosOf(take: Take): { bars: PlanBar[]; notes: ReturnType<typeof notesOf> }[] {
  const solos: { bars: PlanBar[]; notes: ReturnType<typeof notesOf> }[] = [];
  let current: PlanBar[] | null = null;
  let before: PlanBar | undefined;
  for (const bar of take.plan.bars) {
    const prev = before;
    before = bar;
    if (!bar.solo) continue;
    // A chorus starts at the top of a pass, or where the soloist takes the lead again.
    const top = !prev?.solo || bar.barInPass === 0;
    if (!current || (top && bar.solo.chorus === 0)) {
      current = [];
      solos.push({ bars: current, notes: [] });
    }
    current.push(bar);
  }
  const all = notesOf(take, "solo");
  for (const solo of solos) {
    const from = solo.bars[0]!.start;
    const last = solo.bars.at(-1)!;
    // A pickup into the solo's first phrase may start in the later half of the bar before it.
    const before = take.plan.bars[solo.bars[0]!.index - 1];
    const reach = before ? before.ticks / 2 : 0;
    solo.notes = all.filter(
      (note) => note.tick >= from - reach && note.tick < last.start + last.ticks,
    );
  }
  return solos;
}

/** Takes with the soloist asked for. */
const solo = (jam: JamSpec) => jam.options.solo === true;

const soloTakes = () => [...takes(solo), ...stressTakes(solo), ...soloistTakes()];

test("the soloist plays only where it has the lead (a pickup may lead in from half the bar before, where the band plays it), stays on its instrument, and is one voice", () => {
  let notes = 0;
  for (const { chart, options, take } of soloTakes()) {
    const solo = notesOf(take, "solo");
    const where = `${chart.file} seed ${options.seed}`;
    solo.forEach((note, i) => {
      notes++;
      const bar = barAt(take.plan.bars, note.tick)!;
      const next = take.plan.bars[bar.index + 1];
      const leadsIn =
        next?.solo && bar.kind === "music" && (next.start - note.tick) * 2 <= bar.ticks;
      assert.ok(
        bar.solo || leadsIn,
        `${where}: a solo note in bar ${bar.index}, where it lays out`,
      );
      const instrument = SOLO_INSTRUMENTS[note.voice ?? ""];
      assert.ok(instrument, `${where}: played on "${note.voice}"`);
      assert.ok(
        note.pitch >= instrument.range[0] && note.pitch <= instrument.range[1],
        `${where}: ${note.pitch} is off the ${instrument.name}`,
      );
      const after = solo[i + 1];
      if (after) {
        const overlap = note.tick + note.offset + note.duration - (after.tick + after.offset);
        assert.ok(overlap <= POCKET, `${where} at tick ${after.tick}: two solo notes at once`);
      }
    });
  }
  assert.ok(notes > enough(5000), `only ${notes} solo notes`);
});

test("the soloist lands the changes: a note struck where a chord arrives is a tone of that chord, and a note held across a change on a beat is a tone of the new chord", () => {
  let landings = 0;
  for (const { style, chart, options, take } of soloTakes()) {
    const solo = notesOf(take, "solo");
    // A soloist the style lays back is late everywhere, the change included, and the comp with
    // it: a note is held across a change by what it has left once that lay-back is set aside.
    const laidBack = (Math.max(0, style.feel.lean.solo) / 1000) * (take.plan.quarters / 60) * PPQ;
    for (const arrival of harmonyOf(take)) {
      const chord = arrival.chord;
      if (!chord || !arrival.changed) continue;
      const tones = new Set(
        chordTones(chord.quality).map((tone) => (pitchClass(chord.root) + tone.interval) % 12),
      );
      const where = `${chart.file} seed ${options.seed} into ${chord.text} at tick ${arrival.tick}`;
      for (const note of solo) {
        if (note.tick > arrival.tick) break;
        const struck = note.tick === arrival.tick;
        const held =
          arrival.tick % PPQ === 0 &&
          note.tick < arrival.tick &&
          note.tick + note.offset - laidBack + note.duration > arrival.tick + POCKET;
        if (!struck && !held) continue;
        landings++;
        assert.ok(
          tones.has(note.pitch % 12),
          `${where}: ${note.pitch} ${struck ? "struck" : "held"}`,
        );
      }
    }
  }
  // A reggae line enters after the One and rests on the drop (ST-reggae-25), so few of its
  // notes are struck where a chord arrives: about 300 on the full run, where funk's and
  // disco's are about 2,000 each. The floor is well under that, for a library that grows.
  assert.ok(landings > enough(200), `only ${landings} landings`);
});

test("a solo breathes and keeps going: no silence inside it reaches three bars (in six-eight, where a bar is two pulses, three bars of four pulses: the same stretch of time); a note tied over the barline inside a line, sounding past it, does not stop short with silence after: it sounds an eighth past the barline at least, or up to the next note; and it has one top note, in its last chorus", () => {
  let solos = 0;
  let ties = 0;
  const eighth = PPQ / 2;
  for (const { chart, options, take } of soloTakes()) {
    for (const { bars, notes } of solosOf(take)) {
      const where = `${chart.file} seed ${options.seed}, the solo from bar ${bars[0]!.index}`;
      assert.ok(notes.length > 0, `${where}: a solo with no notes`);
      solos++;
      // A bar of dotted pulses shorter than four of them (6/8) is counted as a bar of four: at
      // disco's tempo a bar of six is a second long, and three of them are no silence at all.
      const barTicks = isCompound(bars[0]!.meter)
        ? Math.max(bars[0]!.ticks, 4 * 1.5 * PPQ)
        : bars[0]!.ticks;
      // The bars the form gives the band between two choruses are the soloist's rest, not a
      // silence inside its solo.
      const rests = take.plan.bars.filter(
        (bar) => !bar.solo && bar.index > bars[0]!.index && bar.index < bars.at(-1)!.index,
      );
      for (let i = 1; i < notes.length; i++) {
        const [from, to] = [notes[i - 1]!.tick + notes[i - 1]!.duration, notes[i]!.tick];
        const rested = rests.reduce(
          (sum, bar) =>
            sum + Math.max(0, Math.min(to, bar.start + bar.ticks) - Math.max(from, bar.start)),
          0,
        );
        const gap = to - from - rested;
        assert.ok(gap < barTicks * 3, `${where}: ${(gap / barTicks).toFixed(1)} bars of silence`);
      }
      // Tied over the barline (SO-38): struck on a bar's last eighth and sounding on past the
      // barline (its place on the grid: a style's lay-back carries a plain eighth over it too),
      // the downbeat not struck. Held into the downbeat, it is heard there as a note on it would
      // be: an eighth past the barline at least, or up to the next note, with less than an
      // eighth's silence before it. A note of an idea said a beat away is the idea's, as long as
      // it was where it was said, and is not asked. A tie cut back to the barline itself is not
      // seen: by its notes it is an eighth written before a rest. The golden holds that (#2452).
      const moved = new Set(
        take.moved
          .filter((idea) => idea.played)
          .flatMap((idea) => idea.notes.map((one) => one.tick)),
      );
      notes.forEach((note, i) => {
        if (moved.has(note.tick)) return;
        const next = notes[i + 1];
        const bar = barAt(take.plan.bars, note.tick)!;
        const barline = bar.start + bar.ticks;
        const ends = note.tick + note.duration;
        if (note.tick !== barline - eighth || ends <= barline || !next || next.tick <= barline)
          return;
        ties++;
        const silence = next.tick - ends;
        assert.ok(
          ends - barline >= eighth || silence < eighth,
          `${where} ${JSON.stringify(options)}: the note tied over the barline at tick ${barline} sounds ${ends - barline} ticks past it, then ${silence} of silence`,
        );
      });
      const of = bars[0]!.solo!.of;
      if (of < 2 || bars.at(-1)!.solo!.chorus !== of - 1) continue;
      const top = Math.max(...notes.map((note) => note.pitch));
      const tops = notes.filter((note) => note.pitch === top);
      const lastChorus = bars.find((bar) => bar.solo!.chorus === of - 1)!;
      assert.ok(
        tops.every((note) => note.tick >= lastChorus.start),
        `${where}: the top note comes before the last chorus`,
      );
    }
  }
  assert.ok(solos > enough(40), `only ${solos} solos`);
  // A style that ties over the barline (SO-38) is asked of enough ties that the clause is not
  // empty: jazz has about 570 on the full run, 160 on a push. The floor is well under that on
  // purpose: each style runs alone, and one that ties over fewer barlines must clear it too.
  if (STYLES.some((style) => style.solo.habits.tie > 0))
    assert.ok(ties > enough(150), `only ${ties} notes tied over the barline`);
});

/**
 * How much of its lead a take's soloist plays: the seconds it has the lead, the notes it
 * strikes in them, and the seconds some note of it is sounding.
 */
function leadOf(take: Take): { lead: number; notes: number; sounding: number } {
  const seconds = (ticks: number) => (ticks / PPQ) * (60 / take.plan.quarters);
  const solo = notesOf(take, "solo");
  let [lead, notes, sounding] = [0, 0, 0];
  for (const bar of take.plan.bars) {
    if (bar.kind !== "music" || !bar.solo) continue;
    const [from, to] = [bar.start, bar.start + bar.ticks];
    lead += seconds(bar.ticks);
    let reach = from;
    for (const note of solo) {
      if (note.tick >= to) break;
      if (note.tick >= from) notes++;
      const [a, b] = [Math.max(reach, note.tick), Math.min(to, note.tick + note.duration)];
      if (b > a) sounding += seconds(b - a);
      reach = Math.max(reach, Math.min(to, note.tick + note.duration));
    }
  }
  return { lead, notes, sounding };
}

/**
 * The least a style's soloist plays of its lead, over its own charts at their own tempo
 * with the band's own arc (a jam of four passes: the band, then a solo of three choruses):
 * notes a second, and the share of its lead some note of it sounds, each in the middle take
 * of them. By take, so a floor does not move with how many slow charts a style has: pooled
 * over all the seconds of lead, a second ballad lowered jazz's by arithmetic (#2319). Each
 * keeps the margin its pooled floor had under what the style plays (`docs/decisions/soloist.md`).
 */
const PLAYS: Readonly<Record<string, { readonly perSecond: number; readonly sounding: number }>> = {
  blues: { perSecond: 1.65, sounding: 0.663 },
  funk: { perSecond: 1.71, sounding: 0.356 },
  jazz: { perSecond: 2.44, sounding: 0.625 },
  rock: { perSecond: 1.81, sounding: 0.692 },
  disco: { perSecond: 2.18, sounding: 0.656 },
  neosoul: { perSecond: 1.03, sounding: 0.576 },
  reggae: { perSecond: 0.89, sounding: 0.553 },
  acoustic: { perSecond: 1.32, sounding: 0.609 },
  country: { perSecond: 1.95, sounding: 0.692 },
};

/** The middle of a list of numbers: of an even count, halfway between its middle two. */
function middle(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2;
}

test("the soloist is not sparse: over a style's own charts at their own tempo, with the band's own arc, the middle take of them has at least the style's notes a second while the soloist has the lead, and the middle take some note of it sounding through at least the style's share of the lead", () => {
  for (const style of STYLES) {
    const floor = PLAYS[style.id];
    if (!floor) continue;
    const own = takes(
      (jam) =>
        jam.style === style &&
        jam.options.solo === true &&
        jam.options.passes === 4 &&
        jam.options.tempo === undefined &&
        jam.options.energy === undefined,
    );
    assert.ok(own.length >= 6, `${style.id}: only ${own.length} takes`);
    const played = own.map(({ take }) => leadOf(take));
    const perSecond = middle(played.map((one) => one.notes / one.lead));
    const sounding = middle(played.map((one) => one.sounding / one.lead));
    assert.ok(
      perSecond >= floor.perSecond,
      `${style.id}: ${perSecond.toFixed(2)} notes a second in the middle take, under ${floor.perSecond}`,
    );
    assert.ok(
      sounding >= floor.sounding,
      `${style.id}: sounding through ${sounding.toFixed(3)} of the lead in the middle take, under ${floor.sounding}`,
    );
  }
});

// ── how busy, as the player sets it ─────────────────────────────────────────

/**
 * The player's setting for how busy the soloist is, at each quarter of its travel; on a
 * push, at its ends and its middle, which is where the suite's time goes (each setting is
 * fifteen takes a style).
 */
const SETTINGS: readonly number[] = FULL ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.5, 1];

/**
 * A style's own charts (five at most) as one solo of three choruses from the top, on three
 * seeds, at each setting: the bass and the soloist only, since the soloist hears the bass and nothing else
 * (what it plays is the same note for note with the band all there), which is a third of
 * what a whole take costs.
 */
const settled = new Map<string, Take[][]>();
function atSettings(style: Jam["style"]): Take[][] {
  let found = settled.get(style.id);
  if (!found) {
    found = ownCharts(style)
      .slice(0, 5)
      .flatMap((chart) =>
        [1, 2, 3].map((seed) =>
          SETTINGS.map((setting) =>
            render(chart.text, style, {
              mode: "jam",
              passes: 3,
              solo: true,
              soloFromTop: true,
              seed,
              without: ["drums", "chords"],
              ...(setting === 0.5 ? {} : { soloDensity: setting }),
            }),
          ),
        ),
      );
    settled.set(style.id, found);
  }
  return found;
}

test("the player's setting moves the soloist all the way along: over a style's own charts, notes a second and the share of the lead it sounds never go down from 0 to a quarter, a half, three quarters and 1 by more than a hundredth, and at 1 it plays a tenth more notes a second than at 0 or more", () => {
  for (const style of STYLES) {
    const sums = SETTINGS.map(() => ({ lead: 0, notes: 0, sounding: 0 }));
    for (const takes of atSettings(style)) {
      takes.forEach((take, i) => {
        const played = leadOf(take);
        sums[i]!.lead += played.lead;
        sums[i]!.notes += played.notes;
        sums[i]!.sounding += played.sounding;
      });
    }
    const perSecond = sums.map((sum) => sum.notes / sum.lead);
    const sounding = sums.map((sum) => sum.sounding / sum.lead);
    const said = `${style.id}: ${perSecond.map((n) => n.toFixed(2)).join(", ")} notes a second; sounding ${sounding.map((n) => n.toFixed(3)).join(", ")}`;
    for (let i = 1; i < SETTINGS.length; i++) {
      // A pickup lives in the room a phrase leaves, so a setting that gives up room gives up
      // some of the pickups in it: notes a second may fall by a hundredth of themselves at
      // most, and the share sounding by a hundredth of the lead.
      assert.ok(
        perSecond[i]! >= perSecond[i - 1]! * 0.99,
        `${said}: fewer notes at ${SETTINGS[i]}`,
      );
      assert.ok(
        sounding[i]! >= sounding[i - 1]! - 0.01,
        `${said}: less sounding at ${SETTINGS[i]}`,
      );
    }
    assert.ok(perSecond.at(-1)! >= perSecond[0]! * 1.1, `${said}: the ends are too close`);
  }
});

/** The first of a style's own charts and its first in another meter, the whole band, at the ends of the setting, in the middle, and with it left out. */
const banded = new Map<string, { chart: string; takes: Take[] }[]>();
function bandAt(style: Jam["style"]): { chart: string; takes: Take[] }[] {
  let found = banded.get(style.id);
  if (!found) {
    const own = ownCharts(style);
    const charts = [own.find((chart) => chart.meter === "4/4"), own.find((c) => c.meter !== "4/4")];
    found = charts
      .filter((chart) => chart !== undefined)
      .map((chart, c) => {
        const options = {
          mode: "jam",
          passes: 3,
          solo: true,
          soloFromTop: true,
          seed: 1 + c,
        } as const;
        return {
          chart: chart.file,
          takes: [undefined, 0, 0.5, 1].map((setting) =>
            render(
              chart.text,
              style,
              setting === undefined ? options : { ...options, soloDensity: setting },
            ),
          ),
        };
      });
    banded.set(style.id, found);
  }
  return found;
}

test("the setting at its middle is the style's own: a take with it at 0.5 is the take with it left out, note for note", () => {
  for (const style of STYLES) {
    for (const { chart, takes } of bandAt(style)) {
      assert.deepEqual(takes[2]!.events, takes[0]!.events, `${style.id}, ${chart}`);
    }
  }
});

test("the setting is the soloist's alone: at every setting the drums and the bass play the same notes, and so does a comp that does not listen to the soloist", () => {
  for (const style of STYLES) {
    const seats: Seat[] = [
      "drums",
      "bass",
      ...(style.chords.listening === null ? (["chords"] as const) : []),
    ];
    for (const { chart, takes } of bandAt(style)) {
      for (const seat of seats) {
        const band = takes.map((take) => notesOf(take, seat));
        for (let i = 1; i < band.length; i++) {
          assert.deepEqual(band[i], band[0], `${style.id}, ${chart}: the ${seat}`);
        }
      }
    }
  }
});

test("tempo is felt in the pulse: at the same pulse the soloist plays as many notes a pulse in six-eight, in three and in 6/4 as in four, nine tenths as many at least, at each style's working level", () => {
  const chart = (meter: string) =>
    `title: Pulse\nkey: C\ntempo: 70\nmeter: ${meter}\n\n[A]\n| C7 | F7 | C7 | C7 |\n| F7 | F7 | C7 | C7 |\n| G7 | F7 | C7 | G7 |\n`;
  for (const style of STYLES) {
    const perPulse = (meter: string) => {
      let [notes, pulses] = [0, 0];
      for (const seed of [1, 2]) {
        const take = render(chart(meter), style, {
          mode: "jam",
          passes: 3,
          solo: true,
          soloFromTop: true,
          energy: 0.55,
          seed,
          // The soloist hears the bass and nothing else: the rest of the band is not needed here.
          without: ["drums", "chords"],
        });
        const lead = take.plan.bars.filter((bar) => bar.kind === "music" && bar.solo);
        pulses += lead.reduce((sum, bar) => sum + pulseTicks(bar.meter).length, 0);
        const end = lead.at(-1)!.start + lead.at(-1)!.ticks;
        notes += notesOf(take, "solo").filter(
          (note) => note.tick >= lead[0]!.start && note.tick < end,
        ).length;
      }
      return notes / pulses;
    };
    const four = perPulse("4/4");
    // A bar of six beats is played from the style's own rhythms only where it has written them:
    // a rhythm of four in a bar of six leaves two beats of it empty, whatever the tempo.
    const meters = ["6/8", "3/4", ...(style.solo.meters?.["6/4"] ? ["6/4"] : [])];
    for (const meter of meters) {
      const here = perPulse(meter);
      assert.ok(
        here >= four * 0.9,
        `${style.id}: ${here.toFixed(2)} notes a pulse in ${meter}, ${four.toFixed(2)} in 4/4`,
      );
    }
  }
});

test("a three-chorus solo builds: its last chorus has more notes than its first, in nine solos in ten", () => {
  let built = 0;
  let solos = 0;
  for (const { style, take } of takes(solo)) {
    // A pickup is counted with the chorus it leads into.
    const leads = new Map<unknown, number>();
    for (const start of startsOf(take, style)) {
      for (const note of start.lead) leads.set(note, start.into.start);
    }
    for (const { bars, notes } of solosOf(take)) {
      if (bars[0]!.solo!.of !== 3) continue;
      const inChorus = (chorus: number) => {
        const own = bars.filter((bar) => bar.solo!.chorus === chorus);
        const from = own[0]!.start;
        const to = own.at(-1)!.start + own.at(-1)!.ticks;
        return notes.filter((note) => {
          const at = leads.get(note) ?? note.tick;
          return at >= from && at < to;
        }).length;
      };
      solos++;
      if (inChorus(2) > inChorus(0)) built++;
    }
  }
  assert.ok(solos > enough(30), `only ${solos} three-chorus solos`);
  assert.ok(built >= solos * 0.9, `${built} of ${solos} solos built`);
});

test("a solo that runs into the ending ends with the band: its last note is struck where the final chord lands (and once more with the band's button), on that chord's root, third or fifth", () => {
  let endings = 0;
  for (const { chart, options, take } of soloTakes()) {
    const last = take.plan.bars.findLast((bar) => bar.kind === "music")!;
    if (!last.ending || !last.solo) continue;
    const final = last.spans.findLast((span) => span.chord !== null)?.chord;
    const landing = last.start + last.ending.at;
    const landed = notesOf(take, "solo").filter((other) => other.tick >= landing);
    const note = landed.at(-1);
    const where = `${chart.file} seed ${options.seed}`;
    assert.ok(final && note, `${where}: no last note`);
    endings++;
    assert.equal(landed[0]!.tick, landing, `${where}: the last note is not on the final chord`);
    const allowed = last.ending.gesture.kind === "button" ? 2 : 1;
    assert.ok(landed.length <= allowed, `${where}: ${landed.length} notes on the final chord`);
    assert.equal(note.pitch, landed[0]!.pitch, `${where}: the button is not the last note again`);
    const resting = chordTones(final.quality)
      .filter((tone) => ["root", "third", "fifth"].includes(tone.role))
      .map((tone) => (pitchClass(final.root) + tone.interval) % 12);
    assert.ok(
      resting.includes(note.pitch % 12),
      `${where}: ends on ${note.pitch} over ${final.text}`,
    );
    // The top of a solo is the phrase before its last, not the note it goes home on (SO-05).
    const solo = solosOf(take).at(-1)!.notes;
    if (solo.length >= 12) {
      const highest = Math.max(...solo.map((other) => other.pitch));
      assert.ok(note.pitch < highest, `${where}: the solo ends on its top note`);
    }
  }
  // At least: on the full run funk meets exactly 80, since a sixth style's charts took its
  // borrowed charts from eleven to nine (`otherCharts` in takes.ts).
  assert.ok(endings >= enough(80), `only ${endings} endings with the soloist`);
});

test("the soloist plays no wrong note on a beat or held: nothing a half step over a chord tone unless the chord's scale has it, and no major seventh on a chord without one", () => {
  let judged = 0;
  for (const { chart, options, take } of soloTakes()) {
    const harmony = harmonyOf(take);
    const bars = take.plan.bars;
    let at = 0;
    let bar = 0;
    for (const note of notesOf(take, "solo")) {
      while (harmony[at + 1] && harmony[at + 1]!.tick <= note.tick) at++;
      while (bars[bar + 1] && bars[bar + 1]!.start <= note.tick) bar++;
      const measure = bars[bar]!;
      // A beat is the bar's pulse: a quarter note, or in six-eight and twelve-eight a dotted one.
      const onBeat = onPulse(measure.meter, note.tick - measure.start);
      if (!onBeat && note.duration < PPQ * 0.75) continue;
      // A note struck in the eighth before a change and held over it is the new chord's
      // (X-B-07); one struck where its own chord arrives is that chord's, however soon the
      // next one comes.
      const next = harmony[at + 1];
      const leans =
        next?.changed &&
        harmony[at]!.tick !== note.tick &&
        next.tick - note.tick <= PPQ / 2 &&
        // By more than swing lengthens an eighth on the beat: the change swings with it. A bar
        // of dotted pulses is not swung, so there any of it held over is held over: an A struck
        // an eighth before an F9 in six and held into it is the F9's third, not a B-flat nine's
        // major seventh.
        note.tick + note.duration > next.tick + (measure.meter.unit === 4 ? PPQ / 4 : 0);
      const arrival = leans ? next : harmony[at]!;
      const chord = arrival.chord;
      if (!chord) continue;
      judged++;
      const root = pitchClass(chord.root);
      const tones = chordTones(chord.quality).map((tone) => (root + tone.interval) % 12);
      const pc = note.pitch % 12;
      if (tones.includes(pc)) continue;
      const scale = chordScale(chord, contextOf(harmony, arrival));
      if (scale.intervals.some((interval) => (root + interval) % 12 === pc)) continue;
      const where = `${chart.file} seed ${options.seed} ${JSON.stringify(options)} bar ${measure.index}: ${note.pitch} over ${chord.text}`;
      assert.ok(!tones.includes((pc + 11) % 12), `${where}: a half step over a chord tone`);
      assert.notEqual(pc, (root + 11) % 12, `${where}: the major seventh`);
    }
  }
  assert.ok(judged > enough(5000), `only ${judged} notes judged`);
});

test("where a style hears a note held across a beat as on it, the beat is the chord's: a note begun off the pulse and held past the next is a tone of the chord at that pulse, or its natural 9th, nearly as often as a note struck on a pulse is of its own chord, three in a hundred fewer at most", () => {
  // SO-25 gives the beat to a chord tone, wherever the note began; the pentatonic's 9th is a
  // colour held there, not a rub (X-B-08). A style that weighs it (`line.offChordHeldOverBeat`)
  // is held to it. The slack is the draws': with the weight on, the held share was the struck
  // one's or up to a point and a half over it (#2420); with it off, eight points short and more.
  const SLACK = 0.03;
  const asks = (style: (typeof STYLES)[number]) => style.solo.line.offChordHeldOverBeat > 0;
  for (const style of STYLES.filter(asks)) {
    let held = 0;
    let heldOn = 0;
    let struck = 0;
    let struckOn = 0;
    for (const { take } of soloTakes().filter((jam) => jam.style === style)) {
      const harmony = harmonyOf(take).map((arrival) => ({ start: arrival.tick, arrival }));
      // A tone of the chord sounding at a tick, or its natural 9th; null under N.C.
      const onChord = (tick: number, pitch: number): boolean | null => {
        const chord = barAt(harmony, tick)?.arrival.chord;
        if (!chord) return null;
        const root = pitchClass(chord.root);
        const pc = pitch % 12;
        return (
          pc === (root + 2) % 12 ||
          chordTones(chord.quality).some((tone) => (root + tone.interval) % 12 === pc)
        );
      };
      for (const note of notesOf(take, "solo")) {
        const measure = barAt(take.plan.bars, note.tick)!;
        const inBar = note.tick - measure.start;
        if (onPulse(measure.meter, inBar)) {
          const on = onChord(note.tick, note.pitch);
          if (on === null) continue;
          struck++;
          if (on) struckOn++;
          continue;
        }
        // Held half a sixteenth past the next pulse (the next bar's downbeat, for the last).
        let next = 0;
        for (const size of pulseTicks(measure.meter)) {
          next += size;
          if (next > inBar) break;
        }
        const pulse = measure.start + Math.min(next, measure.ticks);
        if (note.tick + note.duration < pulse + PPQ / 8) continue;
        const on = onChord(pulse, note.pitch);
        if (on === null) continue;
        held++;
        if (on) heldOn++;
      }
    }
    assert.ok(held > enough(600), `${style.id}: only ${held} notes held across a beat`);
    const heldShare = heldOn / held;
    const struckShare = struckOn / struck;
    assert.ok(
      heldShare >= struckShare - SLACK,
      `${style.id}: ${(heldShare * 100).toFixed(1)}% of ${held} notes held across a beat are on the chord there, against ${(struckShare * 100).toFixed(1)}% of ${struck} struck on one`,
    );
  }
});

test("a phrase is followed by a breath: the soloist leaves the style's breath of air before the next phrase, a pickup into it included, at any tempo", () => {
  const breathes = MEASURES.find((measure) => measure.id === "solo.phrases-breathe")!;
  let joins = 0;
  for (const { style, chart, options, take } of soloTakes()) {
    const measured = breathes.of(take, style);
    if (!measured) continue;
    joins += measured.cases;
    assert.equal(
      measured.value,
      1,
      `${chart.file} ${JSON.stringify(options)}: ${Math.round((1 - measured.value) * measured.cases)} of ${measured.cases} phrases run into the next`,
    );
  }
  assert.ok(joins > enough(600), `only ${joins} phrase joins`);
});

// ── how a phrase starts ─────────────────────────────────────────────────────

/**
 * How a take's phrases start, read from its notes: a phrase is what the soloist plays after a
 * breath (the style's, less a tenth for the player's own timing, or a horn's own). It starts
 * before its barline (led in: struck in the later half of a bar and running on without a
 * breath into a note on the next downbeat, SO-36), on the barline, or after it. `into` is the
 * bar the phrase's line is in; `lead` the notes before its barline.
 */
interface Start {
  readonly kind: "before" | "on" | "after";
  readonly into: PlanBar;
  readonly lead: ReturnType<typeof notesOf>;
}
const startsRead = new WeakMap<Take, Start[]>();
function startsOf(take: Take, style: Jam["style"]): Start[] {
  const known = startsRead.get(take);
  if (known) return known;
  const notes = notesOf(take, "solo");
  const bars = take.plan.bars;
  const instrument = SOLO_INSTRUMENTS[notes[0]?.voice ?? ""];
  const perTick = 60 / take.plan.quarters / PPQ;
  const owed = (Math.max(style.solo.space.breath, instrument?.breath?.takes ?? 0) * 0.9) / perTick;
  const ends = (i: number) => notes[i]!.tick + notes[i]!.duration;
  const starts: Start[] = [];
  let b = 0;
  notes.forEach((note, i) => {
    while (bars[b + 1] && bars[b + 1]!.start <= note.tick) b++;
    if (i > 0 && note.tick - ends(i - 1) < owed) return;
    const bar = bars[b]!;
    const next = bars[b + 1];
    const inBar = note.tick - bar.start;
    if (inBar > 0 && inBar * 2 >= bar.ticks && next) {
      let j = i;
      while (notes[j + 1] && notes[j + 1]!.tick < next.start && notes[j + 1]!.tick - ends(j) < owed)
        j++;
      const onto = notes[j + 1];
      if (onto?.tick === next.start && onto.tick - ends(j) < owed) {
        starts.push({ kind: "before", into: next, lead: notes.slice(i, j + 1) });
        return;
      }
    }
    starts.push({ kind: inBar === 0 ? "on" : "after", into: bar, lead: [] });
  });
  const inLead = starts.filter((start) => start.into.solo !== null);
  startsRead.set(take, inLead);
  return inLead;
}

/**
 * The least share of a style's phrases started after a breath that are led in from before the
 * barline, over every take with the soloist (SO-39: jazz 20 to 30 percent, the blues 25 to 50;
 * a style where it is seldom still does it).
 */
const LED_IN: Readonly<Record<string, number>> = {
  jazz: 0.18,
  blues: 0.13,
  rock: 0.1,
  funk: 0.05,
  disco: 0.05,
  neosoul: 0.015,
  // A reggae line starts after the One (ST-reggae-25): it leads in, but seldom.
  reggae: 0,
  acoustic: 0.08,
  // 14.8% of its phrases on the full run, 13.0% on a push: rock's guitarist's pickups.
  country: 0.1,
};

test("the soloist leads phrases in: of the phrases it starts after a breath, at least the style's share start before their barline, from the end of the bar before", () => {
  for (const style of STYLES) {
    const floor = LED_IN[style.id];
    if (floor === undefined) continue;
    let [phrases, before] = [0, 0];
    for (const { take } of soloTakes().filter((jam) => jam.style === style)) {
      for (const start of startsOf(take, style)) {
        phrases++;
        if (start.kind === "before") before++;
      }
    }
    assert.ok(phrases > enough(300), `${style.id}: only ${phrases} phrases`);
    assert.ok(
      before >= Math.max(1, phrases * floor),
      `${style.id}: ${before} of ${phrases} phrases led in (${((100 * before) / phrases).toFixed(1)}%), under ${100 * floor}%`,
    );
  }
});

test("the top of a chorus, and of the solo, is led into some of the time: from the band's last bar, the soloist's chorus before or the turnaround, wherever the band plays that bar; never from a count-in, and never by more than half a bar", () => {
  for (const style of STYLES) {
    let [allowed, tops, led, firsts, firstsLed] = [0, 0, 0, 0, 0];
    for (const { take } of soloTakes().filter((jam) => jam.style === style)) {
      const into = new Map(startsOf(take, style).map((start) => [start.into.index, start]));
      for (const bar of take.plan.bars) {
        const before = take.plan.bars[bar.index - 1];
        if (!bar.solo || (before?.solo && before.solo.chorus === bar.solo.chorus)) continue;
        if (before?.kind !== "music" || before.ending) continue;
        allowed++;
        const start = into.get(bar.index);
        if (start?.kind !== "before" && start?.kind !== "on") continue;
        tops++;
        if (start.kind === "before") led++;
        if (!before.solo) {
          firsts++;
          if (start.kind === "before") firstsLed++;
        }
      }
      for (const start of startsOf(take, style)) {
        if (start.kind !== "before") continue;
        const from = start.into.start - start.lead[0]!.tick;
        assert.ok(
          from * 2 <= take.plan.bars[start.into.index - 1]!.ticks,
          `${style.id}: a pickup of ${from / PPQ} beats`,
        );
      }
    }
    // A pickup into a phrase is drawn as often as the style leads in at all; at a chorus's top
    // it needs only the air the bar before has, which is most of the time. A reggae line
    // starts after the One (ST-reggae-25), so few of its tops are entered on the bar or before.
    const floor = (LED_IN[style.id] ?? 0) / 2;
    assert.ok(
      led >= Math.floor(tops * floor),
      `${style.id}: ${led} of ${tops} chorus tops led into`,
    );
    // Asked of a style that leads in as a habit: reggae's floor is none, here as above.
    if (floor > 0 && firsts >= enough(12)) {
      assert.ok(firstsLed > 0, `${style.id}: none of ${firsts} solos led into`);
    }
    assert.ok(allowed > enough(60), `${style.id}: only ${allowed} chorus tops`);
  }
  // From the top of a jam the bar before the solo is the count-in: nothing is played there.
  for (const style of STYLES) {
    for (const takes of atSettings(style)) {
      for (const take of takes) {
        const counted = take.plan.bars.filter((bar) => bar.kind === "count-in");
        for (const bar of counted) {
          const inIt = notesOf(take, "solo").filter(
            (note) => note.tick >= bar.start && note.tick < bar.start + bar.ticks,
          );
          assert.equal(inIt.length, 0, `${style.id}: ${inIt.length} solo notes in the count-in`);
        }
      }
    }
  }
});

test("a pickup spells the chord it is played over: each note of a pickup into a phrase of the form on a beat, or held, is a tone of that chord (the bar before's, not the phrase's), or of the chord it is held into", () => {
  let judged = 0;
  for (const { style, chart, options, take } of soloTakes()) {
    const harmony = harmonyOf(take);
    for (const start of startsOf(take, style)) {
      // Into the first bar of a phrase of the form, where the bar before is a phrase's last,
      // which ends on a long note and a breath: what starts late in it and runs into the
      // downbeat is a pickup, not a line that started late.
      if (start.kind !== "before" || start.into.phrase.bar !== 0) continue;
      for (const note of start.lead) {
        const bar = take.plan.bars[start.into.index - 1]!;
        const onBeat = onPulse(bar.meter, note.tick - bar.start);
        if (!onBeat && note.duration < PPQ * 0.75) continue;
        const at = harmony.findLastIndex((arrival) => arrival.tick <= note.tick);
        const next = harmony[at + 1];
        const leans =
          next?.changed &&
          harmony[at]!.tick !== note.tick &&
          next.tick - note.tick <= PPQ / 2 &&
          note.tick + note.duration > next.tick;
        const chord = (leans ? next : harmony[at])?.chord;
        if (!chord) continue;
        judged++;
        const tones = chordTones(chord.quality).map(
          (tone) => (pitchClass(chord.root) + tone.interval) % 12,
        );
        assert.ok(
          tones.includes(note.pitch % 12),
          `${chart.file} ${JSON.stringify(options)} bar ${bar.index}: a pickup's ${note.pitch} over ${chord.text}`,
        );
      }
    }
  }
  // Neo-soul's pickups are all on the "e"s and "a"s, and reggae seldom leads in: in those
  // there is little or nothing on a beat to judge.
  const judging = STYLES.filter((style) => !["neosoul", "reggae"].includes(style.id)).length;
  assert.ok(judged >= enough(5) * judging, `only ${judged} pickup notes on a beat or held`);
});

// ── an idea said again a beat early or late ─────────────────────────────────

/**
 * The least share of a style's phrases (of three notes or more, after a solo's first) that
 * say an earlier idea of the solo again a pulse early or late, over every take with the
 * soloist, about half what the two-seed takes play. A style left out plays so few that a
 * floor would be a coin toss: an idea moves only where every note keeps its length and its
 * shape (held over a barline only where the style holds it there, and then only into a
 * chord it is a tone of) and the critic, judging it beside the idea where it was, prefers it.
 */
const DISPLACED: Readonly<Record<string, number>> = {
  jazz: 0.01,
  blues: 0.006,
  funk: 0.005,
};

/**
 * The styles that tie nothing over the barline, a moved idea's note no more than any
 * other, whatever their data says: funk (ST-funk-33), rock (ST-rock-24) and disco (its
 * riffs ride the four on the floor; `solo.barlines-tied` none by intent).
 */
const NEVER_HOLD: readonly string[] = ["funk", "rock", "disco"];

/**
 * The least count of a moved idea's notes held over a barline, on six seeds, in the
 * styles that hold them often enough for a floor: about half what they play (neo-soul 9).
 * Jazz, the blues, reggae and acoustic hold so few that a floor would be a coin toss.
 */
const HELD: Readonly<Record<string, number>> = {
  neosoul: 4,
};

/**
 * A take of this property's own, that the library's takes do not reach: jazz on
 * `reggae-one-four-g`, a jam of four passes, seed 1. The pickup into a phrase there was laid a
 * breath after the phrase before only once swung, and read from the notes it ran on from that
 * phrase; an idea moved a beat later was measured against it with that note (#2287).
 */
const DISPLACED_OWN = (): Jam[] =>
  STYLES.some((style) => style.id === "jazz")
    ? [
        takeOf({
          style: STYLES.find((style) => style.id === "jazz")!,
          chart: LIBRARY.find((chart) => chart.file === "reggae-one-four-g.chart")!,
          options: { mode: "jam", passes: 4, solo: true, seed: 1 },
        }),
      ]
    : [];

test("an idea comes back a beat early or late: in the styles that do it most some phrases say an earlier one of the solo again, the same rhythm and contour moved by one of the bar's pulses, only where the form asks what the style says; never the top of a chorus, the solo's first or last phrase, nor the tune's last, and never late in a section's last bar (nor an answer that carries a moved rhythm there); every note of the idea so moved inside its own phrase's bars and the tune, led in by no pickup, a chord tone where it falls on a beat (SO-33), and as long as it was, shaken where it was shaken, its last note a pulse shorter at most and an idea main's rules refuse, moved by the stricter ones, no note longer by more than a sixteenth and each move within a whole step of the idea's; a note held over a barline only in a style that holds one there (never in funk, rock or disco), only where it sounds across it, and then a tone of every chord it is held into (SO-02, SO-33), and some held so in the styles that hold; and every idea so moved heard as one", () => {
  const failures = new Map<string, string[]>();
  const fail = (clause: string, where: string) =>
    failures.set(clause, [...(failures.get(clause) ?? []), where]);
  for (const style of STYLES) {
    let held = 0;
    const floor = DISPLACED[style.id];
    const { roles, holds } = style.solo.habits.displace;
    let [phrases, moved] = [0, 0];
    for (const { chart, options, take } of [...soloTakes(), ...DISPLACED_OWN()].filter(
      (jam) => jam.style === style,
    )) {
      const counted = MEASURES.find((measure) => measure.id === "solo.displaced")!.of(take, style);
      if (!counted) continue;
      phrases += counted.cases;
      const end = take.plan.bars.findLast((bar) => bar.kind === "music")!;
      const asked = soloRoles(take.plan, style, options.seed ?? 0);
      const harmony = harmonyOf(take);
      const events = new Map(notesOf(take, "solo").map((note) => [note.tick, note]));
      const found = displacedPhrases(take, style);
      // The soloist's own record, of the ideas it moved that main's rules refuse (the ideas
      // main moves are played as main plays them): every note it held over a barline sounds
      // across it, its shape is the idea's, and it is heard as an idea moved.
      const fresh = new Set(take.moved.filter((one) => one.newly).map((one) => one.tick));
      for (const idea of take.moved) {
        if (!idea.played || !idea.newly) continue;
        const at = `${style.id}, ${chart.file} ${JSON.stringify(options)}, tick ${idea.tick}`;
        if (!found.some((one) => one.line && one.phrase.slot.bars[0]!.start === idea.tick)) {
          fail("a moved idea not heard as one", at);
        }
        // Its shape: each move within a whole step of the idea's where it was, as the soloist
        // would have said it there (SO-24, SO-33): moved, a note is fitted to the chords now
        // under it, and may move a little, not leap where the idea stepped.
        idea.notes.forEach((one, k) => {
          const [now, before, then] = [events.get(one.tick), idea.notes[k - 1], one.was];
          if (!now) fail("a moved note not played", `${at}, note at ${one.tick}`);
          if (!now || !before) return;
          const was = events.get(before.tick);
          const change = was ? now.pitch - was.pitch - (then - before.was) : 0;
          if (Math.abs(change) > 2)
            fail("its shape broken", `${at}, note at ${one.tick} (${change})`);
        });
        for (const one of idea.held) {
          const note = events.get(one.tick);
          if (!note || note.tick + note.duration <= one.barline + POCKET) {
            fail("held over a barline it does not sound across", `${at}, note at ${one.tick}`);
          }
        }
      }
      for (const { phrase, source, notes, line, carriesLate } of found) {
        const { slot } = phrase;
        const where = `${style.id}, ${chart.file} ${JSON.stringify(options)}, bar index ${slot.bars[0]!.index}`;
        const lastBar = slot.bars.at(-1)!;
        // A rhythm moved late, the idea's line or an answer's, never ends a section.
        if (carriesLate && lastBar.barInSection === lastBar.section.bars - 1) {
          fail("late in a section's last bar", where);
        }
        if (!line) continue;
        moved++;
        const role = asked.get(slot.bars[0]!.index);
        if (roles && (!role || !roles.includes(role)))
          fail(`for a letter it is not for`, `${where} (${role})`);
        if (slot.index === 0) fail("the top of a chorus", where);
        if (slot.first || slot.last) fail("the solo's first or last phrase", where);
        if (lastBar.ending !== null) fail("the tune's last phrase", where);
        if ([...notes, ...phrase.notes].some((note) => note.tick < slot.bars[0]!.start)) {
          fail("before its barline", where);
        }
        const stops = Math.min(lastBar.start + lastBar.ticks, end.start + end.ticks);
        if (notes.some((note) => note.ends > stops || note.tick >= stops)) {
          fail("past the end of its phrase", where);
        }
        notes.forEach((note, i) => {
          const at = `${where}, tick ${note.tick}`;
          if (onPulse(note.bar.meter, note.tick - note.bar.start)) {
            const chord = harmony.findLast((arrival) => arrival.tick <= note.tick)?.chord;
            const tones = chord
              ? chordTones(chord.quality).map(
                  (tone) => (pitchClass(chord.root) + tone.interval) % 12,
                )
              : [];
            if (chord && !tones.includes(note.pitch % 12)) fail("off the chord on a beat", at);
          }
          const was = source[i]!;
          const pulse = pulseTicks(note.bar.meter)[0]!;
          const give = i === notes.length - 1 ? pulse : 0;
          // As long as it was, within a sixteenth either way; the last a pulse shorter at most.
          const [now, then] = [note.ends - note.tick, was.ends - was.tick];
          if (now < then - give - PPQ / 4 - POCKET) fail("cut short", at);
          if (fresh.has(slot.bars[0]!.start) && now > then + PPQ / 4 + POCKET) {
            fail("held longer than it was", at);
          }

          // Held over its barline: only where the style holds a moved idea's note there, and
          // a tone of every chord that arrives while it sounds on (none is N.C.).
          const barline = note.bar.start + note.bar.ticks;
          if (note.ends > barline + POCKET) {
            if (!holds || NEVER_HOLD.includes(style.id)) {
              fail("held over a barline in a style that holds none", at);
            }
            held++;
            for (const arrival of harmony) {
              if (arrival.tick < barline || arrival.tick >= note.ends - POCKET) continue;
              if (!arrival.changed && arrival.chord !== null) continue;
              const tones = arrival.chord
                ? chordTones(arrival.chord.quality).map(
                    (tone) => (pitchClass(arrival.chord!.root) + tone.interval) % 12,
                  )
                : [];
              if (!tones.includes(note.pitch % 12)) {
                fail("held over the barline into a chord it is not a tone of", at);
              }
            }
          }
          // Shaken where it was, unless the hand gave the note another device of its own
          // there (a horn's scoop is one device to a landing, SO-57), drawn by its place.
          const move = (one: { tick: number }) => events.get(one.tick)?.move;
          if (move(was)?.vibrato !== undefined && move(note) === undefined) {
            fail("its shake lost", at);
          }
        });
      }
    }
    if (phrases <= enough(300)) fail("phrases enough", `${style.id}: only ${phrases}`);
    const holdsSome = HELD[style.id];
    if (holdsSome !== undefined && held < Math.max(1, enough(holdsSome))) {
      fail("some held over the barline", `${style.id}: only ${held}`);
    }
    if (floor !== undefined && moved < Math.max(1, phrases * floor)) {
      fail(
        "some displaced",
        `${style.id}: ${moved} of ${phrases} (${((100 * moved) / phrases).toFixed(1)}%), under ${100 * floor}%`,
      );
    }
  }
  const said = [...failures].map(
    ([clause, wheres]) => `${clause}: ${wheres.length}, e.g. ${wheres.slice(0, 2).join("; ")}`,
  );
  assert.equal(said.length, 0, said.join("\n"));
});

/**
 * The least count of restatements played with one thing changed, on six seeds, over a style's
 * own takes with the soloist and the charts written to stress it, in the styles that change one
 * (#2419, #2421): about half what they play (blues 22 on two seeds and 49 on six, rock 38 and
 * 127, jazz 21 and 51, neo-soul 17 and 52, reggae 47 and 127).
 */
const VARIED: Readonly<Record<string, number>> = {
  blues: 24,
  rock: 63,
  jazz: 25,
  neosoul: 26,
  reggae: 63,
};

/** What a changed restatement's name says of the change, for each kind (`habits.vary`). */
const CHANGED = { leave: ", a note left out", push: ", pushed", add: ", a note added" } as const;
type ChangeKind = keyof typeof CHANGED;
const changeOf = (kind: string): ChangeKind | undefined =>
  (Object.keys(CHANGED) as ChangeKind[]).find((one) => kind.includes(CHANGED[one]));

/**
 * The soloist of a take played again with each phrase's choice told (`soloPart`'s report): the
 * phrases it was offered and the one it played. The same seed's stream, the band's bass as heard.
 */
function choicesOf(take: Take, style: Jam["style"], seed: number | string): SoloChoice[] | null {
  const bars: WrittenNote[][] = take.plan.bars.map(() => []);
  for (const note of notesOf(take, "bass")) {
    const bar = barAt(take.plan.bars, note.tick)!;
    bars[bar.index]!.push({ ...note, bar: bar.index });
  }
  const choices: SoloChoice[] = [];
  const replayed = soloPart(
    { plan: take.plan, style, rng: createRng(seed).fork("seat", "solo"), heard: { bass: bars } },
    undefined,
    (choice) => choices.push(choice),
  );
  // Only a replay that plays what the take played says what the take chose.
  const again = new Set(replayed.map((note) => `${note.tick}:${note.pitch}`));
  const played = notesOf(take, "solo").every((note) => again.has(`${note.tick}:${note.pitch}`));
  return played ? choices : null;
}

test("a restatement changes one thing at most: where an idea said again is played with a figure changed, the phrase it was made from was offered beside it, and each of its bars is that phrase's bar or that bar changed alike at one place, by one of the kinds its style plays (a note left out, one pushed early by the style's step onto the off-beat, one added off the beat in a held note while it sounds as heard, walking into the note after it from within a third and from the held note's side), every note it keeps at the pitch it had, nothing it strikes or holds longer a rub held, and a note left out on a pulse leaving a tone of the chord over it; never at the phrase's first or last note, a downbeat, or where a chord arrives, and never with more empty bars; never in a solo's first or last phrase, the climb, or where the tune ends, nor straight after a phrase that was itself changed; not also moved a beat or doubled; none in a style that does not ask, some in each style that does; and a step of a sixteenth is never asked under a swung eighth", () => {
  const failures = new Map<string, string[]>();
  const fail = (clause: string, where: string) =>
    failures.set(clause, [...(failures.get(clause) ?? []), where]);
  for (const style of STYLES) {
    const { vary } = style.solo.habits;
    const { swing: swung } = style.feel;
    if (vary.by === 1 && swung.unit === "eighth" && swung.amount > 0) {
      fail("a sixteenth's step under a swung eighth", style.id);
    }
    const asks = vary.chance > 0;
    const step = (vary.by * PPQ) / 4;
    // A style that does not ask is read on a few of its takes; one that does, on its own
    // charts and the charts written to stress it (chords an eighth long, rests inside bars).
    const jams = soloTakes().filter((jam) => jam.style === style);
    const read = asks
      ? jams.filter(
          ({ chart }) =>
            chart.file.startsWith(`${style.id}-`) ||
            !LIBRARY.some(({ file }) => file === chart.file),
        )
      : jams.slice(0, 4);
    // A take known to have offered a note added after the note it splits had stopped, at a
    // chord it is not a tone of (#2441): none of the takes above meets one on two seeds.
    const known: Readonly<Record<string, readonly [string, number][]>> = {
      reggae: [["reggae-three-chord-d.chart", 6]],
    };
    const named = (known[style.id] ?? []).map(([file, seed]) => {
      const chart = LIBRARY.find((one) => one.file === file)!;
      const options: TakeOptions = { mode: "jam", passes: 4, seed, solo: true };
      return { chart, options, take: render(chart.text, style, options) };
    });
    let changed = 0;
    for (const { chart, options, take } of [...read, ...named]) {
      // The soloist on the instrument the take asked for, as the take played it.
      const played = options.soloInstrument
        ? { ...style, solo: { ...style.solo, instrument: options.soloInstrument } }
        : style;
      const choices = choicesOf(take, played, options.seed ?? 0);
      const where = `${style.id}, ${chart.file} ${JSON.stringify(options)}`;
      if (!choices) {
        fail("the soloist played again is not the take", where);
        continue;
      }
      const arrives = new Set(harmonyOf(take).map((arrival) => arrival.tick));
      // The chord's tones where a tick falls, as pitch classes: a note struck within an eighth
      // before a change and held over it is the new chord's (X-B-07).
      const tonesAt = (tick: number, ends = tick) => {
        const harmony = harmonyOf(take);
        const at = harmony.findLastIndex((arrival) => arrival.tick <= tick);
        const next = harmony[at + 1];
        const leans = next && next.tick - tick <= PPQ / 2 && ends > next.tick;
        const chord = (leans ? next : harmony[at])?.chord;
        if (!chord) return null;
        const root = pitchClass(chord.root);
        return chordTones(chord.quality).map((tone) => (root + tone.interval) % 12);
      };
      // A half step from a chord tone, and not one (X-B-08).
      const rub = (tick: number, ends: number, pitch: number) => {
        const tones = tonesAt(tick, ends);
        const pc = pitch % 12;
        return (
          tones !== null &&
          !tones.includes(pc) &&
          (tones.includes((pc + 1) % 12) || tones.includes((pc + 11) % 12))
        );
      };
      let before: SoloChoice | undefined;
      for (const choice of choices) {
        const { slot, chosen, candidates } = choice;
        const at = `${where}, bar ${slot.bars[0]!.index + 1}`;
        const after = before?.slot.solo === slot.solo ? before : undefined;
        before = choice;
        if (!asks && candidates.some(({ candidate }) => changeOf(candidate.kind))) {
          fail("offered in a style that does not ask", at);
        }
        if (changeOf(chosen.kind)) changed++;
        // Every phrase offered changed, played or not: the critic's choice is not the guard.
        for (const { candidate } of candidates) {
          const kind = changeOf(candidate.kind);
          if (!kind) continue;
          const what = `${at}, ${candidate.kind}`;
          if (!asks || vary.kinds[kind] <= 0) fail("a kind the style does not play", what);
          if (slot.first || slot.last || slot.peak || slot.bars.at(-1)!.ending !== null) {
            fail("in a solo's first or last phrase, the climb, or where the tune ends", what);
          }
          if (after && changeOf(after.chosen.kind)) fail("straight after a changed phrase", what);
          if (/, a beat (early|late)/.test(candidate.kind) || candidate.run) {
            fail("moved or doubled too", what);
          }
          // The idea as it was, found by its notes: a phrase the same note for note as another
          // is offered once, under the other's name.
          const said = (notes: readonly { tick: number; pitch: number }[]) =>
            notes.map((note) => `${note.tick}:${note.pitch}`).join(" ");
          const unchanged = candidate.heardAs && said(candidate.heardAs.notes);
          const plain = candidates.find(
            (one) => !changeOf(one.candidate.kind) && said(one.candidate.notes) === unchanged,
          )?.candidate;
          if (!plain) {
            fail("the phrase it was made from not offered", what);
            continue;
          }
          // Each bar's onsets in it, the phrase's own (not a pickup into it).
          const opens = slot.bars[0]!.start;
          const onsets = (notes: readonly { tick: number }[], bar: PlanBar) =>
            new Set(
              notes
                .filter(
                  (note) =>
                    note.tick >= Math.max(opens, bar.start) && note.tick < bar.start + bar.ticks,
                )
                .map((note) => note.tick - bar.start),
            );
          const [was, now] = [
            plain.notes.filter((n) => n.tick >= opens),
            candidate.notes.filter((n) => n.tick >= opens),
          ];
          const ends = [was[0]?.tick, now[0]?.tick, was.at(-1)?.tick, now.at(-1)?.tick];
          const places = new Set<number>();
          let empty = 0;
          for (const bar of slot.bars) {
            const [a, b] = [onsets(was, bar), onsets(now, bar)];
            empty += (b.size === 0 ? 1 : 0) - (a.size === 0 ? 1 : 0);
            const added = [...b].filter((tick) => !a.has(tick));
            const gone = [...a].filter((tick) => !b.has(tick));
            // Every note it keeps has the pitch it had: struck where it was, or pushed.
            const pitchAt = (notes: typeof was, tick: number) =>
              notes.find((note) => note.tick === bar.start + tick)?.pitch;
            const kept = [...a].filter((tick) => b.has(tick)).map((tick) => [tick, tick]);
            if (gone.length === 1 && added.length === 1) kept.push([gone[0]!, added[0]!]);
            for (const [then, there] of kept) {
              if (pitchAt(was, then!) !== pitchAt(now, there!)) {
                fail(
                  "a note kept with another pitch",
                  `${what}, bar ${bar.index + 1} at ${there}: ${pitchAt(was, then!)} to ${pitchAt(now, there!)}`,
                );
              }
            }
            if (added.length === 0 && gone.length === 0) continue;
            const made =
              gone.length === 1 && added.length === 0
                ? { kind: "leave", place: gone[0]!, struck: [] as number[] }
                : gone.length === 0 && added.length === 1
                  ? { kind: "add", place: added[0]!, struck: [added[0]!] }
                  : gone.length === 1 && added.length === 1 && added[0] === gone[0]! - step
                    ? { kind: "push", place: gone[0]!, struck: [added[0]!] }
                    : null;
            if (!made || made.kind !== kind) {
              fail(
                "a bar changed more than once, or not as its kind",
                `${what}, bar ${bar.index + 1}: ${gone} out, ${added} in`,
              );
              continue;
            }
            places.add(made.place);
            // A note on a pulse left out: what sounds over the pulse then is a tone of its chord.
            if (kind === "leave" && onPulse(bar.meter, made.place)) {
              const pulse = bar.start + made.place;
              const over = now.find((note) => note.tick < pulse && note.ends > pulse);
              const tones = tonesAt(pulse);
              if (over && tones && !tones.includes(over.pitch % 12)) {
                fail(
                  "a note left out on a pulse leaves a note not of the chord over it",
                  `${what}, bar ${bar.index + 1}: ${over.pitch}`,
                );
              }
            }
            // A note added walks into the next: within a third of it, no leap.
            if (kind === "add") {
              const at = now.findIndex((note) => note.tick === bar.start + made.place);
              const [added, next] = [now[at], now[at + 1]];
              if (!added || !next || Math.abs(added.pitch - next.pitch) > 4) {
                fail(
                  "a note added more than a third from the note it leads to",
                  `${what}, bar ${bar.index + 1}: ${added?.pitch} to ${next?.pitch}`,
                );
              }
              // It splits a note that is sounding: struck before the note it splits, as the
              // idea is heard (stopped where a chord it is not a tone of arrives), has stopped.
              // And it walks from the split note's side: between it and the note after, or it.
              const split = was.findLast((note) => note.tick < bar.start + made.place);
              if (added && split && added.tick >= split.ends) {
                fail(
                  "a note added after the note it splits has stopped",
                  `${what}, bar ${bar.index + 1}: ${split.pitch} stops at ${split.ends}, ${added.pitch} at ${added.tick}`,
                );
              }
              if (added && next && split && added.pitch !== split.pitch) {
                const [low, high] = [
                  Math.min(split.pitch, next.pitch),
                  Math.max(split.pitch, next.pitch),
                ];
                if (added.pitch < low || added.pitch > high) {
                  fail(
                    "a note added from the far side of the note it leads to",
                    `${what}, bar ${bar.index + 1}: ${split.pitch}, ${added.pitch}, ${next.pitch}`,
                  );
                }
              }
            }
            const ticks = [made.place, ...made.struck].map((tick) => bar.start + tick);
            const onBeat = onPulse(bar.meter, made.place);
            if (
              made.place === 0 ||
              (kind === "push" && !onBeat) ||
              (kind === "add" && onBeat) ||
              ticks.some((tick) => arrives.has(tick) || ends.includes(tick))
            ) {
              fail(
                "at the first or last note, a downbeat, off its pulse, or where a chord arrives",
                `${what}, bar ${bar.index + 1} at ${made.place}`,
              );
            }
          }
          if (places.size !== 1) fail("not one figure changed alike", `${what}: ${places.size}`);
          // Nothing it strikes anew or holds longer rubs held, unless the idea held that pitch
          // there as long. Held as the wrong-note property reads it, a dotted eighth sounding: a
          // swung eighth on the beat sounds longer than an eighth and is not held.
          for (const note of now) {
            const length = note.ends - note.tick;
            if (length < PPQ * 0.75 || !rub(note.tick, note.ends, note.pitch)) continue;
            const then = was.find((other) => other.tick === note.tick);
            if (then?.pitch === note.pitch && then.ends - then.tick >= length) continue;
            fail("a rub the change made, held", `${what}: ${note.pitch} at ${note.tick}`);
          }
          if (empty > 0) fail("more empty bars", what);
        }
      }
    }
    const floor = VARIED[style.id];
    if (floor !== undefined && changed < Math.max(1, enough(floor))) {
      fail("some changed", `${style.id}: ${changed}`);
    }
  }
  const said = [...failures].map(
    ([clause, wheres]) => `${clause}: ${wheres.length}, e.g. ${wheres.slice(0, 2).join("; ")}`,
  );
  assert.equal(said.length, 0, said.join("\n"));
});

/**
 * The styles whose soloist plays double time on some of its own charts at the top of the
 * setting: at least one burst over them.
 */
// Rock is written to play it but, held to a fourth into the run and a fifth inside it, its
// three quarters of a bar of sixteenths through a pentatonic do not fit a phrase's register:
// on its own charts it plays none (docs/decisions/soloist.md, double time).
const DOUBLES = ["jazz", "blues"];

const SOMEDAY = LIBRARY.find(
  (chart) => chart.file === "standard-someday-my-prince-will-come.chart",
)!;
const BREATH_BEFORE_A_RUN: TakeOptions = {
  tempo: 60,
  mode: "jam",
  passes: 3,
  solo: true,
  soloInstrument: "alto-sax",
  // Seed 2 found it while three took the front of a 4/4 rhythm; on the rhythms made for
  // three (#2342) seed 26 is a take the guard still decides: without it, "a rest in the two
  // pulses before".
  seed: 26,
};

test("double time is earned, late, short, rare and playable, and it lands: a run at twice the style's running subdivision only in a style that plays it (the climb alone where the style says), in a solo's last chorus and never its first phrase, at the busiest level (or the climb) straight after a phrase at the busiest level, out of the line's own notes without a breath (no rest of a pulse in the two before it), after a phrase with no empty bar and at least the first chorus's notes a beat, come to by a fourth at most (a fifth into the climb) and no move inside it wider than a fifth; on the doubled grid as heard from a pulse to a pulse, half a bar to two bars (on a ballad, only toward the top of the setting and no longer than the style says), never faster than the instrument's fastest; one way (straight, or a pulse at a time in sequence), a chord tone on every pulse, landing on a chord tone on a pulse, held a pulse; one at most a solo, none at the bottom of the setting, and some at its top in the styles that play it most", () => {
  const failures = new Map<string, string[]>();
  const fail = (clause: string, where: string) =>
    failures.set(clause, [...(failures.get(clause) ?? []), where]);
  for (const style of STYLES) {
    const { doubleTime, levels, tempo, space } = style.solo;
    const busiest = levels.at(-1)!.name;
    const plays = doubleTime.chance > 0;
    // Every take with the soloist at the default, and a style that plays double time on its
    // own charts at the ends of the setting.
    const jams: { take: Take; where: string; held?: boolean }[] = [
      ...soloTakes()
        .filter((jam) => jam.style === style)
        .map((jam) => ({
          take: jam.take,
          where: `${jam.chart.file} ${JSON.stringify(jam.options)}`,
        })),
      ...(plays
        ? atSettings(style).flatMap((takes) =>
            takes.map((take, i) => ({ take, where: `setting ${SETTINGS[i]}` })),
          )
        : []),
      // Held whatever the rotation hands round: at 60 in three the alto lets a held note go
      // early for its breath in the bar before a run, a rest the run's slots do not show.
      ...(style.id === "blues"
        ? [BREATH_BEFORE_A_RUN].map((options) => ({
            take: takeOf({ style, chart: SOMEDAY, options }).take,
            where: `${SOMEDAY.file} ${JSON.stringify(options)}`,
            held: true,
          }))
        : []),
    ];
    let atTop = 0;
    for (const { take, where: said, held } of jams) {
      const setting = take.plan.soloDensity ?? 0.5;
      const found = burstPhrases(take, style);
      if (setting === 1) atTop += found.length;
      // A take held for its run still has one: if a change moves the draws, find another.
      if (held && found.length === 0) fail("a held take has no run", said);
      if (found.length === 0) continue;
      const voice = notesOf(take, "solo")[0]!.voice ?? "";
      const instrument = SOLO_INSTRUMENTS[voice]!;
      const perSecond = (take.plan.quarters * PPQ) / 60;
      const harmony = harmonyOf(take);
      const perSolo = new Map<number, number>();
      for (const { phrase, previous, burst, solo } of found) {
        const { slot } = phrase;
        const { notes, landing, before, step } = burst;
        const first = notes[0]!;
        const bar = first.bar;
        const where = `${style.id}, ${said}, bar index ${bar.index}`;
        perSolo.set(slot.solo, (perSolo.get(slot.solo) ?? 0) + 1);
        if (!plays) fail("in a style that does not play it", where);
        if (doubleTime.climbOnly && !slot.peak) fail("outside the climb", where);
        if (setting === 0) fail("at the bottom of the setting", where);
        // Late.
        if (slot.chorus !== slot.of - 1) fail("before the solo's last chorus", where);
        if (slot.first) fail("the solo's first phrase", where);
        // Earned.
        if (slot.level.name !== busiest && !slot.peak) fail("not at the busiest level", where);
        if (previous?.slot.level.name !== busiest) fail("after a phrase not at the busiest", where);
        const breath = space.breath * 0.9 * perSecond;
        const heard = (note: { bar: PlanBar; tick: number }) =>
          note.bar.start +
          (note.bar.meter.unit === 4 && note.tick - note.bar.start < note.bar.ticks
            ? swing(note.tick - note.bar.start, style.feel)
            : note.tick - note.bar.start);
        if (!before || heard(first) - heard({ bar: before.bar, tick: before.ends }) >= breath) {
          fail("out of a breath", where);
        }
        // Out of the line: no silence of a pulse or more in the two pulses before it.
        const pulse0 = pulseTicks(bar.meter)[0]!;
        const sounding = solo.flatMap((one) => one.notes).filter((note) => note.tick < first.tick);
        let reach = first.tick - 2 * pulse0;
        for (const note of sounding) {
          if (note.ends <= reach) continue;
          if (note.tick - reach >= pulse0 - POCKET) fail("a rest in the two pulses before", where);
          reach = Math.max(reach, note.ends);
        }
        if (first.tick - reach >= pulse0 - POCKET) fail("a rest in the two pulses before", where);
        // Earned on the notes: the phrase before has no empty bar, and at least the notes a
        // beat of the solo's first chorus.
        const own = (one: typeof phrase) =>
          one.notes.filter((note) => note.tick >= one.slot.bars[0]!.start);
        const beats = (one: typeof phrase) =>
          one.slot.bars.reduce((sum, b) => sum + b.ticks, 0) / PPQ;
        const opening = solo.slice(0, solo.indexOf(phrase)).filter((one) => one.slot.chorus === 0);
        const rate =
          opening.reduce((sum, one) => sum + own(one).length, 0) /
          Math.max(
            1,
            opening.reduce((sum, one) => sum + beats(one), 0),
          );
        if (previous) {
          const notesBefore = own(previous);
          if (
            previous.slot.bars.some((b) => !notesBefore.some((note) => note.bar.index === b.index))
          ) {
            fail("after a phrase with an empty bar", where);
          }
          if (notesBefore.length / beats(previous) < rate - 1e-9) {
            fail("after a phrase thinner than the first chorus", where);
          }
        }
        // No leap into it, nor inside it.
        if (before && Math.abs(first.pitch - before.pitch) > (slot.peak ? 7 : 5)) {
          fail("leaps in", `${where}: ${before.pitch} to ${first.pitch}`);
        }
        const all = [...notes, landing];
        if (all.slice(1).some((note, j) => Math.abs(note.pitch - all[j]!.pitch) > 7)) {
          fail("leaps inside", where);
        }
        // On the grid, from a pulse to a pulse, half a bar to two bars.
        const pulse = pulseTicks(bar.meter)[0]!;
        if (!onPulse(bar.meter, first.tick - bar.start)) fail("not from a pulse", where);
        if (!onPulse(landing.bar.meter, landing.tick - landing.bar.start)) {
          fail("not landing on a pulse", where);
        }
        [...notes, landing].forEach((note, j) => {
          if (Math.abs(heard(note) - heard(first) - j * step) > 2) {
            fail("off the doubled grid", `${where}, tick ${note.tick}`);
          }
        });
        const long = heard(landing) - heard(first);
        const slow = (4 * pulse) / perSecond > tempo.slowBar;
        const longest = slow && doubleTime.slow ? doubleTime.slow.longest : doubleTime.bars.longest;
        if (long < doubleTime.bars.shortest * bar.ticks - 2) fail("shorter than half a bar", where);
        if (long > longest * bar.ticks + 2) fail("longer than the style's longest", where);
        if (slow && doubleTime.slow && setting < doubleTime.slow.from) {
          fail("on a ballad, under the top of the setting", where);
        }
        // Playable.
        const quickest = Math.min(
          ...[...notes, landing].slice(1).map((note, j) => heard(note) - heard(notes[j]!)),
        );
        if (perSecond / quickest > instrument.fastest + 0.01) {
          fail(
            "faster than the instrument's fastest",
            `${where}: ${(perSecond / quickest).toFixed(2)} a second on ${voice}`,
          );
        }
        // It goes somewhere, a chord tone on every pulse, and lands.
        // One way: straight, or as a sequence of pulses, each pulse's notes going one way (all
        // of them the same way), each pulse starting further on than the one before, and the
        // landing further on than every note of the run.
        const line = [...notes, landing];
        const way = Math.sign(landing.pitch - first.pitch);
        const onBeat = (note: (typeof line)[number]) =>
          onPulse(note.bar.meter, note.tick - note.bar.start);
        const opens = line.filter(onBeat);
        const inside = notes
          .slice(1)
          .flatMap((note, j) => (onBeat(note) ? [] : [Math.sign(note.pitch - notes[j]!.pitch)]));
        const turns = inside.some((move) => move === 0 || move !== inside[0]);
        const backs = opens
          .slice(1)
          .some((note, j) => Math.sign(note.pitch - opens[j]!.pitch) !== way);
        const short = notes.some((note) => Math.sign(landing.pitch - note.pitch) !== way);
        if (way === 0 || turns || backs || short) fail("not one way", where);
        for (const note of line) {
          if (!onPulse(note.bar.meter, note.tick - note.bar.start)) continue;
          const chord = harmony.findLast((arrival) => arrival.tick <= note.tick)?.chord;
          const tones = chord
            ? chordTones(chord.quality).map((tone) => (pitchClass(chord.root) + tone.interval) % 12)
            : [];
          if (chord && !tones.includes(note.pitch % 12)) {
            fail(
              note === landing ? "landing off the chord" : "off the chord on a pulse",
              `${where}, tick ${note.tick}`,
            );
          }
        }
        if (landing.ends - landing.tick < pulse - POCKET) fail("landing not held", where);
      }
      for (const [, count] of perSolo) if (count > 1) fail("more than one a solo", said);
    }
    if (DOUBLES.includes(style.id) && atTop === 0) fail("none at the top of the setting", style.id);
  }
  const said = [...failures].map(
    ([clause, wheres]) => `${clause}: ${wheres.length}, e.g. ${wheres.slice(0, 2).join("; ")}`,
  );
  assert.equal(said.length, 0, said.join("\n"));
});

/**
 * The figures in threes a style must show over its solo takes on the full run, at the least
 * (scaled to the seeds in play): rock shows 5 there and 2 on a push, blues 8 and none (a
 * named take holds one in each, push or not).
 */
const GROUPED: Readonly<Record<string, number>> = {
  blues: 2,
  rock: 3,
};

test("a figure in threes is late, rare and lands: the line's running notes in groups of three across the beat, only in a style that plays it, only where every note of the span is struck at the line's own unit; in a solo's later half, never its first or last phrase, the climb or where the tune ends, at the busiest level its arc asks for or busier; three groups or more, each a run one way (no step wider than a major third), the same way in every group, each starting further on than the last and the line turning into it, come to by a fourth at most and no move wider than a fifth; each group's first note struck louder than every other note of its group; read as written, from its first note to its landing; in the phrase's register and the instrument's; a chord tone on every pulse, landing on a chord tone on a pulse, further on than any note of it and held a pulse, and where it ends its phrase on a tone the phrase was asked to end on (an answer's settling tones, a question's open ones); one at most a solo, never with a run in double time or a changed restatement in its phrase, and offered beside the phrase it was made from; and some in the styles that play it", () => {
  const failures = new Map<string, string[]>();
  const fail = (clause: string, where: string) =>
    failures.set(clause, [...(failures.get(clause) ?? []), where]);
  for (const style of STYLES) {
    const { threes, arc, levels } = style.solo;
    const plays = (threes?.chance ?? 0) > 0;
    const asked = [...arc.stages.map((stage) => stage.density), arc.peak.density];
    const busiest = Math.max(...asked.map((name) => levels.findIndex((one) => one.name === name)));
    let seen = 0;
    // Takes known to hold a figure (#2422), so that a push, whose own takes hold none in the
    // blues, still fails with the device off. In rock, where a figure was once read wrong: the
    // alto's, where the reader took in the three plain notes before it as a fourth group; the
    // guitar's, where a group's second note was struck louder than its first.
    const holding: Readonly<Record<string, readonly [string, number, string][]>> = {
      rock: [
        ["rock-song-a.chart", 28, "alto-sax"],
        ["rock-song-a.chart", 26, style.solo.instrument],
      ],
      blues: [["blues-12-bar-a.chart", 10, style.solo.instrument]],
    };
    const named = (holding[style.id] ?? []).map(([file, seed, soloInstrument]) => {
      const chart = LIBRARY.find((one) => one.file === file)!;
      const options = { mode: "jam", passes: 4, seed, solo: true, soloInstrument } as const;
      const take = render(chart.text, style, options);
      if (threesPhrases(take, style).length === 0) {
        fail("a take known to hold a figure without one", `${style.id}, ${file} seed ${seed}`);
      }
      return { chart, options, take };
    });
    for (const { chart, options, take } of [
      ...soloTakes().filter((jam) => jam.style === style),
      ...named,
    ]) {
      const found = threesPhrases(take, style);
      // Where the style plays none, nothing is read; where it does, each take is played again.
      if (found.length === 0 && !plays) continue;
      const said = `${style.id}, ${chart.file} ${JSON.stringify(options)}`;
      seen += found.length;
      if (!plays) fail("in a style that does not play it", said);
      const voice = notesOf(take, "solo")[0]!.voice ?? "";
      const [lowest, highest] = SOLO_INSTRUMENTS[voice]!.range;
      const harmony = harmonyOf(take);
      const roleAt = (note: { tick: number; pitch: number }) => {
        const chord = harmony.findLast((arrival) => arrival.tick <= note.tick)?.chord;
        if (!chord) return undefined;
        const root = pitchClass(chord.root);
        return chordTones(chord.quality).find(
          (tone) => (root + tone.interval) % 12 === note.pitch % 12,
        )?.role;
      };
      const toneAt = (note: { tick: number; pitch: number }) =>
        !harmony.findLast((arrival) => arrival.tick <= note.tick)?.chord ||
        roleAt(note) !== undefined;
      const onBeat = (note: { bar: PlanBar; tick: number }) =>
        onPulse(note.bar.meter, note.tick - note.bar.start);
      const runs = new Set(burstPhrases(take, style).map((one) => one.phrase));
      const perSolo = new Map<number, number>();
      for (const { phrase } of found) {
        perSolo.set(phrase.slot.solo, (perSolo.get(phrase.slot.solo) ?? 0) + 1);
        if (runs.has(phrase)) {
          fail("with a run in double time", `${said}, bar index ${phrase.slot.bars[0]!.index}`);
        }
      }
      for (const [, count] of perSolo) if (count > 1) fail("more than one a solo", said);
      // What the soloist chose there, played again: the figure, made from a phrase offered beside
      // it, and not also a changed restatement.
      const played = options.soloInstrument
        ? { ...style, solo: { ...style.solo, instrument: options.soloInstrument } }
        : style;
      const choices = choicesOf(take, played, options.seed ?? 0);
      if (!choices) {
        fail("the soloist played again is not the take", said);
        continue;
      }
      for (const { phrase } of found) {
        const choice = choices.find((one) => one.slot.bars[0] === phrase.slot.bars[0]);
        if (!choice?.chosen.kind.endsWith(", in threes")) {
          fail(
            "read as a figure where none was played",
            `${said}, bar index ${phrase.slot.bars[0]!.index}`,
          );
        }
      }
      const perPlayed = new Map<number, number>();
      for (const choice of choices) {
        if (!choice.chosen.kind.endsWith(", in threes")) continue;
        const { slot } = choice;
        const where = `${said}, bar index ${slot.bars[0]!.index}`;
        perPlayed.set(slot.solo, (perPlayed.get(slot.solo) ?? 0) + 1);
        // Read as written: from its first note to the note it lands on.
        const written = choice.chosen.threes;
        const read = found.find(({ phrase }) => phrase.slot.bars[0] === slot.bars[0]);
        if (!read || !written) {
          fail("played and not read as a figure", where);
        } else if (
          read.threes.notes[0]!.tick !== written.from ||
          read.threes.landing.tick !== written.lands
        ) {
          fail(
            "read as another figure than the one written",
            `${where}: read from ${read.threes.notes[0]!.tick} to ${read.threes.landing.tick}, written ${written.from} to ${written.lands}`,
          );
        }
        // The figure as written and played: the take's notes from its first to its landing.
        if (written) {
          const solo = notesOf(take, "solo");
          const barOf = (tick: number) => take.plan.bars.findLast((bar) => bar.start <= tick)!;
          const at = (note: NoteEvent) => ({ ...note, bar: barOf(note.tick) });
          const notes = solo
            .filter((note) => note.tick >= written.from && note.tick < written.lands)
            .map(at);
          const landingEvent = solo.find((note) => note.tick === written.lands);
          const beforeEvent = solo.findLast((note) => note.tick < written.from);
          const group = threes!.group;
          if (!landingEvent || !beforeEvent || notes.length < 2) {
            fail("no figure where one was written", where);
          } else {
            const landing = at(landingEvent);
            const unit = notes[1]!.tick - notes[0]!.tick;
            const pulse = pulseTicks(notes[0]!.bar.meter)[0]!;
            // Across the beat, every note struck the line's unit after the last.
            const struck = [...notes, landing];
            if (struck.slice(1).some((note, j) => note.tick - struck[j]!.tick !== unit)) {
              fail("not every note a unit after the last", where);
            }
            if (pulse % unit !== 0 || (group * unit) % pulse === 0) {
              fail("not across the beat", where);
            }
            if (notes.length < 3 * group || notes.length % group !== 0) {
              fail("fewer than three whole groups", `${where}: ${notes.length} notes`);
            }
            // One way in every group, each further on, the line turning into it; and each
            // group struck harder on its first note than on any other of it.
            const groups = Array.from({ length: Math.floor(notes.length / group) }, (_, g) =>
              notes.slice(g * group, (g + 1) * group),
            );
            const inner = Math.sign(groups[0]![1]!.pitch - groups[0]![0]!.pitch);
            const outer = Math.sign((groups[1]?.[0]?.pitch ?? 0) - groups[0]![0]!.pitch);
            groups.forEach((these, g) => {
              const steps = these.slice(1).map((note, k) => note.pitch - these[k]!.pitch);
              if (
                inner === 0 ||
                steps.some((step) => Math.sign(step) !== inner || Math.abs(step) > 4)
              ) {
                fail("a group not one way by steps", `${where}, group ${g}`);
              }
              const [first, ...others] = these.map((note) => note.velocity);
              if (others.some((other) => other >= first!)) {
                fail(
                  "a group struck with its first note not the loudest",
                  `${where}: ${[first, ...others].join("/")}`,
                );
              }
              const last = groups[g - 1];
              if (!last) return;
              if (Math.sign(these[0]!.pitch - last[0]!.pitch) !== outer || outer === 0) {
                fail("a group not further on", `${where}, group ${g}`);
              }
              if (Math.sign(these[0]!.pitch - last.at(-1)!.pitch) !== -inner) {
                fail("the line not turning into a group", `${where}, group ${g}`);
              }
            });
            // Come to by a fourth, nothing wider than a fifth.
            if (Math.abs(notes[0]!.pitch - beforeEvent.pitch) > 5) fail("leaps in", where);
            if (struck.slice(1).some((note, j) => Math.abs(note.pitch - struck[j]!.pitch) > 7)) {
              fail("leaps inside", where);
            }
            // In its register, a chord tone on every pulse, landing further on and held.
            if (struck.some((note) => note.pitch < slot.low || note.pitch > slot.high)) {
              fail("out of the phrase's register", where);
            }
            if (struck.some((note) => note.pitch < lowest || note.pitch > highest)) {
              fail("out of the instrument's range", where);
            }
            for (const note of struck) {
              if (onBeat(note) && !toneAt(note)) {
                fail("off the chord on a pulse", `${where}, tick ${note.tick}`);
              }
            }
            const pitches = notes.map((note) => note.pitch);
            const furthest = outer > 0 ? Math.max(...pitches) : Math.min(...pitches);
            if (!onBeat(landing) || Math.sign(landing.pitch - furthest) !== outer) {
              fail("not landing on a pulse further on", where);
            }
            if (landing.duration < pulse - POCKET) fail("landing not held", where);
          }
          // A landing that ends the phrase rests as the phrase was asked to: an answer on the
          // style's settling tones, anything else on those it leaves open on.
          const chosenNotes = choice.chosen.notes;
          const landing = chosenNotes.find((note) => note.tick === written.lands);
          if (landing && chosenNotes.at(-1) === landing) {
            const endsOn = choice.role === "a" ? style.solo.settle : style.solo.hang;
            const role = roleAt(landing);
            if (role === undefined || !endsOn.includes(role)) {
              fail(
                "a landing that ends its phrase not on a tone it was asked to end on",
                `${where}: ${role} for ${choice.role}`,
              );
            }
          }
        }
        // Late, and at the busiest.
        if (2 * (slot.chorus * slot.count + slot.index) < slot.of * slot.count) {
          fail("before the solo's later half", where);
        }
        if (slot.first || slot.last || slot.peak || slot.bars.at(-1)!.ending !== null) {
          fail("in a solo's first or last phrase, the climb, or where the tune ends", where);
        }
        if (levels.findIndex((one) => one.name === slot.level.name) < busiest) {
          fail("under the busiest level its arc asks for", where);
        }
        if (changeOf(choice.chosen.kind)) fail("with a changed restatement", where);
        const onsets = (heard: { notes: readonly { tick: number }[] }) =>
          heard.notes.map((note) => note.tick).join(" ");
        const made = choice.candidates.some(
          ({ candidate }) =>
            !candidate.kind.endsWith(", in threes") && onsets(candidate) === onsets(choice.chosen),
        );
        if (!made) fail("the phrase it was made from not offered", where);
      }
      for (const [, count] of perPlayed) if (count > 1) fail("more than one played a solo", said);
    }
    const floor = GROUPED[style.id];
    if (floor !== undefined && seen < enough(floor)) {
      fail("some", `${style.id}: ${seen}`);
    }
  }
  const said = [...failures].map(
    ([clause, wheres]) => `${clause}: ${wheres.length}, e.g. ${wheres.slice(0, 2).join("; ")}`,
  );
  assert.equal(said.length, 0, said.join("\n"));
});

/**
 * The triplets on one pulse a style must show over its solo takes on the full run, at the least
 * (scaled to the seeds in play): about half of what each shows there (jazz 93, country 68); a
 * push shows 43 and 21 against floors of 15 and 11.
 */
const TRIPLETS: Readonly<Record<string, number>> = {
  jazz: 45,
  country: 33,
};

test("a triplet on one pulse is even as heard and stays in the line: in a style that plays one, three solo notes a third of a quarter apart as the band hears them (its swing and the player's own timing taken in, never bent into a swung pair), no quicker than the instrument plays; the first on a pulse of a bar of quarter pulses and a tone of the chord, a fourth at most from the note before it and not that note again; the next pulse of the bar struck a third after the last; a turn (the note, the step above, the note, then down a step into the next pulse's note) or a run of three steps one way into it, a step no wider than the style's, and no trill with the note before or after; in the phrase's register; one a phrase at most, never in a phrase with a run in double time or a figure in threes, nor in an idea moved a beat or changed, and offered beside the phrase it was made from; no solo note anywhere off the sixteenth grid but a run's or a triplet's; none in a style without it, and some in each style with it", () => {
  const failures = new Map<string, string[]>();
  const fail = (clause: string, where: string) =>
    failures.set(clause, [...(failures.get(clause) ?? []), where]);
  for (const style of STYLES) {
    const plays = (style.solo.triplet?.chance ?? 0) > 0;
    const { step } = style.solo.line;
    let seen = 0;
    for (const { chart, options, take } of soloTakes().filter((jam) => jam.style === style)) {
      const said = `${style.id}, ${chart.file} ${JSON.stringify(options)}`;
      const solo = notesOf(take, "solo");
      const heard = (note: { tick: number; offset: number }) => note.tick + note.offset;
      // The triplets as heard, found from the notes alone (not by the engine's reader): three
      // notes in a row, each a third of a quarter after the last as heard, a 24th of a beat
      // either way, the middle one written off the sixteenth grid. (A style that swings its
      // eighths to a triplet makes three such notes of its own grid, which are no device: the
      // blues' sixteenths at swing 100.)
      const even = (from: (typeof solo)[number], to: (typeof solo)[number] | undefined) =>
        to !== undefined && Math.abs(heard(to) - heard(from) - PPQ / 3) <= PPQ / 24;
      const heardAt: number[] = [];
      for (let i = 0; i + 2 < solo.length; i++) {
        const middle = solo[i + 1];
        const offGrid =
          middle !== undefined &&
          (middle.tick - barAt(take.plan.bars, middle.tick)!.start) % (PPQ / 4) !== 0;
        if (offGrid && even(solo[i]!, middle) && even(middle!, solo[i + 2])) {
          heardAt.push(i);
          i += 2;
        }
      }
      const runs = burstPhrases(take, style);
      // Nothing off the sixteenth grid but a run's notes and a triplet's.
      const allowed = new Set([
        ...runs.flatMap(({ burst }) => [...burst.notes, burst.landing].map((note) => note.tick)),
        ...heardAt.flatMap((i) => [0, 1, 2].map((j) => solo[i + j]!.tick)),
      ]);
      for (const note of solo) {
        const bar = barAt(take.plan.bars, note.tick)!;
        if ((note.tick - bar.start) % (PPQ / 4) !== 0 && !allowed.has(note.tick)) {
          fail("a note off the grid that is no run's or triplet's", `${said}, bar ${bar.index}`);
        }
      }
      const found = tripletPhrases(take, style);
      // The engine's reader and the notes agree (the phrase checks below go by its reading).
      const read = new Set(found.map(({ triplet }) => triplet.notes[0].tick));
      const heardFirsts = new Set(heardAt.map((i) => solo[i]!.tick));
      for (const tick of heardFirsts) {
        if (!read.has(tick) && plays)
          fail("heard as a triplet, not read as one", `${said}, tick ${tick}`);
      }
      for (const tick of read) {
        if (!heardFirsts.has(tick))
          fail("read as a triplet, not heard as one", `${said}, tick ${tick}`);
      }
      if (heardAt.length === 0) continue;
      if (!plays) fail("in a style without one", said);
      seen += heardAt.length;
      const harmony = harmonyOf(take);
      const toneAt = (tick: number, pitch: number) => {
        const chord = harmony.findLast((arrival) => arrival.tick <= tick)?.chord;
        if (!chord) return false;
        const root = pitchClass(chord.root);
        return chordTones(chord.quality).some((tone) => (root + tone.interval) % 12 === pitch % 12);
      };
      const fastest = SOLO_INSTRUMENTS[solo[0]!.voice ?? ""]!.fastest;
      const perSecond = (take.plan.quarters * PPQ) / 60;
      for (const i of heardAt) {
        const [a, b, c] = [solo[i]!, solo[i + 1]!, solo[i + 2]!];
        const [before, next] = [solo[i - 1], solo[i + 3]];
        const bar = barAt(take.plan.bars, a.tick)!;
        const at = a.tick - bar.start;
        const where = `${said}, bar ${bar.index} pulse ${at / PPQ + 1}`;
        const pitches = [a, b, c, next].map((note) => note?.pitch);
        // Playable: three to the quarter as heard, no quicker than the instrument plays.
        const rate = perSecond / ((heard(c) - heard(a)) / 2);
        if (rate > fastest + 0.01) {
          fail("quicker than its instrument plays", `${where}: ${rate.toFixed(2)} a second`);
        }
        if (!onPulse(bar.meter, at) || pulseTicks(bar.meter).some((pulse) => pulse !== PPQ)) {
          fail("not on a pulse of a bar of quarter pulses", where);
        }
        if (!next || at + PPQ >= bar.ticks || next.tick !== a.tick + PPQ || !even(c, next)) {
          fail("the next pulse of the bar not struck a third after the last", where);
        }
        if (!toneAt(a.tick, a.pitch)) fail("its first note not a tone of the chord", where);
        // Come to as a line's note is: the note before it as played, a pickup's included.
        if (!before || before.pitch === a.pitch || Math.abs(before.pitch - a.pitch) > 5) {
          fail(
            "the note before it the same or more than a fourth away",
            `${where}: ${before?.pitch} to ${a.pitch}`,
          );
        }
        // A turn, or a run of three steps one way, into the next pulse's note by step.
        if (next) {
          const moves = pitches.slice(1).map((pitch, j) => pitch! - pitches[j]!);
          const byStep = (move: number) => move !== 0 && Math.abs(move) <= step;
          const turn =
            a.pitch === c.pitch &&
            moves[0]! > 0 &&
            byStep(moves[0]!) &&
            moves[2]! < 0 &&
            byStep(moves[2]!);
          const run =
            moves.every(byStep) && moves.every((move) => Math.sign(move) === Math.sign(moves[0]!));
          if (!turn && !run) {
            fail("neither a turn nor a run by steps", `${where}: ${pitches.join(" ")}`);
          }
        }
        // No trill (a-b-a-b, SO-25) with the note before or after.
        const around = solo.slice(Math.max(0, i - 1), i + 5).map((note) => note.pitch);
        for (let j = 0; j + 3 < around.length; j++) {
          const [w, x, y, z] = around.slice(j, j + 4);
          if (w === y && x === z && w !== x) {
            fail("a trill with the note before or after", `${where}: ${around.join(" ")}`);
          }
        }
      }
      const perPhrase = new Map<object, number>();
      const doubled = new Set(runs.map((one) => one.phrase));
      const grouped = new Set(threesPhrases(take, style).map((one) => one.phrase));
      for (const { phrase, triplet } of found) {
        const [a] = triplet.notes;
        const where = `${said}, bar ${a.bar.index} pulse ${(a.tick - a.bar.start) / PPQ + 1}`;
        const pitches = [...triplet.notes, triplet.next].map((note) => note.pitch);
        perPhrase.set(phrase, (perPhrase.get(phrase) ?? 0) + 1);
        if (doubled.has(phrase)) fail("in a phrase with a run in double time", where);
        if (grouped.has(phrase)) fail("in a phrase with a figure in threes", where);
        if (
          triplet.notes.some(
            (note) => note.pitch < phrase.slot.low || note.pitch > phrase.slot.high,
          )
        ) {
          fail("out of the phrase's register", `${where}: ${pitches.join(" ")}`);
        }
      }
      for (const [, count] of perPhrase) if (count > 1) fail("more than one a phrase", said);
      // What the soloist chose there, played again.
      const played = options.soloInstrument
        ? { ...style, solo: { ...style.solo, instrument: options.soloInstrument } }
        : style;
      const choices = choicesOf(take, played, options.seed ?? 0);
      if (!choices) {
        fail("the soloist played again is not the take", said);
        continue;
      }
      for (const { phrase, triplet } of found) {
        const where = `${said}, bar index ${phrase.slot.bars[0]!.index}`;
        const choice = choices.find((one) => one.slot.bars[0] === phrase.slot.bars[0]);
        const written = choice?.chosen.triplet;
        if (!choice || !written || written.at !== triplet.notes[0].tick) {
          fail("read as a triplet where none was played", where);
          continue;
        }
        const shape = triplet.notes[0].pitch === triplet.notes[2].pitch ? "turn" : "run";
        if (written.shape !== shape) fail("read as another shape than written", where);
        if (changeOf(choice.chosen.kind) || choice.chosen.moved) {
          fail("in an idea changed or moved a beat", where);
        }
        const plain = choice.chosen.kind.replace(/, a triplet (turn|run)$/, "");
        if (!choice.candidates.some(({ candidate }) => candidate.kind === plain)) {
          fail("the phrase it was made from not offered", where);
        }
      }
    }
    const floor = TRIPLETS[style.id];
    if (floor !== undefined && seen < enough(floor)) fail("some", `${style.id}: ${seen}`);
  }
  const said = [...failures].map(
    ([clause, wheres]) => `${clause}: ${wheres.length}, e.g. ${wheres.slice(0, 2).join("; ")}`,
  );
  assert.equal(said.length, 0, said.join("\n"));
});

test("a horn breathes: the alto never plays eight seconds without half a second of air, as heard", () => {
  const horn = (take: Take, tempo: number, where: string) => {
    const perTick = 60 / tempo / PPQ;
    const notes = notesOf(take, "solo");
    assert.ok(notes.length > 0 && notes.every((note) => note.voice === "alto-sax"), where);
    let since = notes[0]!.tick;
    for (let i = 1; i < notes.length; i++) {
      const before = notes[i - 1]!;
      // As heard: where each note really starts and stops, swing and all.
      const starts = notes[i]!.tick + notes[i]!.offset;
      const air = (starts - (before.tick + before.offset + before.duration)) * perTick;
      // A tenth of the breath is the player's own timing.
      if (air >= 0.45) since = starts;
      const blown = (starts + notes[i]!.duration - since) * perTick;
      assert.ok(blown <= 8.5, `${where}: ${blown.toFixed(1)} s on one breath`);
    }
  };
  for (const style of STYLES) {
    for (const [c, chart] of ownCharts(style).entries()) {
      // On a push, slow and medium by turns.
      for (const tempo of [66, 120].filter((_, t) => FULL || (c + t) % 2 === 0)) {
        const take = render(chart.text, style, {
          mode: "jam",
          passes: 4,
          seed: 3,
          solo: true,
          tempo,
          soloInstrument: "alto-sax",
        });
        horn(take, take.plan.quarters, `${chart.file} at ${tempo}`);
      }
    }
  }
  for (const { chart, options, take } of soloistTakes()) {
    if (options.soloInstrument !== "alto-sax") continue;
    horn(take, take.plan.quarters, `${chart.file} ${JSON.stringify(options)}`);
  }
  // Very slow, over eight chords a bar: a note cut at a change of chord on an "and" leaves a
  // breath on paper that swing takes back.
  const { style, chart } = stressTakes().find((jam) => jam.chart.file === "awkward.chart")!;
  for (const seed of [1, 5]) {
    const take = render(chart.text, style, {
      mode: "jam",
      passes: 4,
      seed,
      solo: true,
      tempo: 50,
      soloInstrument: "alto-sax",
    });
    horn(take, 50, `${chart.file} at 50, seed ${seed}`);
  }
  // Out of air where the note at the gap is an eighth too short to give a breath up: the horn
  // breathes at the last note before it that can (the reach back, #2425; 9.0 s without it).
  const country = STYLES.find((one) => one.id === "country");
  if (country) {
    const take = render(chart.text, country, {
      mode: "jam",
      passes: 4,
      seed: 4,
      solo: true,
      tempo: 50,
      soloInstrument: "alto-sax",
    });
    horn(take, 50, `${chart.file} in country at 50, seed 4`);
  }
  // A run of eighths in six at 60, no note long enough to give a breath up: a phrase the
  // horn cannot breathe in is not offered (#2427; 9.0 s without it).
  const jazz = STYLES.find((one) => one.id === "jazz");
  if (jazz) {
    const allBlues = LIBRARY.find((one) => one.file === "standard-all-blues.chart")!;
    const take = render(allBlues.text, jazz, {
      mode: "jam",
      passes: 4,
      seed: 1,
      solo: true,
      tempo: 60,
      soloInstrument: "alto-sax",
    });
    horn(take, 60, `${allBlues.file} in jazz at 60, seed 1`);
  }
  // A bar of eighths in six at 60 is most of a breath: where every phrase of a slot runs out of
  // air with its pickup, one is played without it (#2437; 9.0 s with the pickup).
  if (country) {
    const allBlues = LIBRARY.find((one) => one.file === "standard-all-blues.chart")!;
    const take = render(allBlues.text, country, {
      mode: "jam",
      passes: 4,
      seed: 9,
      solo: true,
      tempo: 60,
      soloInstrument: "alto-sax",
    });
    horn(take, 60, `${allBlues.file} in country at 60, seed 9`);
  }
});

const bendsIn = ({ solo }: Jam["style"]) =>
  solo.habits.bend.third + solo.habits.bend.rootOrFifth > 0;

/**
 * Every instrument whose hand can move a pitch, in a style where it is not the soloist
 * already: the takes the other properties read are on each style's own soloist and the
 * horn. On a push, each chart on one seed where the style bends, and every other chart
 * where it only shakes. Rendered once, for every property of a guitar's hand.
 */
let handedCache: Jam[] | undefined;
function handedTakes(): Jam[] {
  const moving = Object.entries(SOLO_INSTRUMENTS).filter(([, hand]) => hand.bend || hand.shake);
  handedCache ??= STYLES.flatMap((style) =>
    moving
      .filter(([soloInstrument]) => soloInstrument !== style.solo.instrument)
      .flatMap(([soloInstrument]) =>
        ownCharts(style).flatMap((chart, c) =>
          SEEDS.filter((_, s) => FULL || (s === c % 2 && (bendsIn(style) || c % 4 < 2))).map(
            (seed): Jam => {
              const options = { mode: "jam", passes: 4, seed, solo: true, soloInstrument } as const;
              return { style, chart, options, take: render(chart.text, style, options) };
            },
          ),
        ),
      ),
  );
  return handedCache;
}

/** A glide that stands on frets and jumps between them: a slide. A bend, a scoop and a fall are two points. */
const stepped = (glide: readonly { at: number; semitones: number }[] | undefined) =>
  glide !== undefined && glide.length > 2;

test("a guitar bends only into a note a phrase lands on (one struck where the chord changes, or the last before a breath), of an eighth or longer and never in the bar the band ends on: a half step up into a major third, or a whole step up into a root or a fifth of a quarter or longer (the solo's top note from the scale note under it, whatever tone it is, in two solos in three at least), in a tenth of a second; it shakes only a note held as long as the style asks; a style that does not bend does not; and a vibraphone does neither (the horn has its own)", () => {
  const PLAIN = ["vibraphone"];
  let [bent, shaken, plain] = [0, 0, 0];
  // Solos on a hand that bends in a style that does, and how many push up into their top note.
  let [solos, topped] = [0, 0];
  for (const { style, chart, options, take } of [...soloTakes(), ...handedTakes()]) {
    const harmony = harmonyOf(take);
    const notes = notesOf(take, "solo");
    const bars = take.plan.bars;
    const perSecond = (take.plan.quarters * PPQ) / 60;
    const { habits, space, touch } = style.solo;
    let [at, b] = [0, 0];
    const top = Math.max(...notes.map((note) => note.pitch));
    if (bendsIn(style) && notes.some((note) => SOLO_INSTRUMENTS[note.voice ?? ""]?.bend)) {
      solos++;
      if (notes.some((note) => note.pitch === top && note.move?.glide && !stepped(note.move.glide)))
        topped++;
    }
    notes.forEach((note, i) => {
      const hand = SOLO_INSTRUMENTS[note.voice ?? ""]!;
      // A horn's pitch moves its own way: the property after this one.
      if (hand.shake?.on === "last") return;
      const where = `${chart.file} ${JSON.stringify(options)} at tick ${note.tick}: ${note.pitch}`;
      const { vibrato } = note.move ?? {};
      // A slide has a property of its own, after this one.
      const glide = stepped(note.move?.glide) ? undefined : note.move?.glide;
      if (PLAIN.includes(note.voice ?? "")) {
        plain++;
        assert.equal(note.move, undefined, `${where}: the pitch of a ${hand.name} moved`);
      }
      if (!glide && !vibrato) return;
      while (harmony[at + 1] && harmony[at + 1]!.tick <= note.tick) at++;
      while (bars[b + 1] && bars[b + 1]!.start <= note.tick) b++;
      const bar = bars[b]!;
      // How long a note of some length in the rhythm sounds from here, played legato and swung.
      const within = note.tick - bar.start;
      const swung = (tick: number) => (bar.meter.unit === 4 ? swing(tick, style.feel) : tick);
      const sounds = (ticks: number) =>
        Math.round(swung(within + ticks * touch.legato) - swung(within)) - 1;

      if (glide) {
        bent++;
        assert.ok(hand.bend, `${where}: a bend on the ${hand.name}`);
        assert.ok(
          habits.bend.third > 0 || habits.bend.rootOrFifth > 0,
          `${where}: a bend in a style that does not bend`,
        );
        // Struck flat and pushed up to the note, and nothing else: no release.
        const [from, to] = glide;
        assert.ok(glide.length === 2 && from!.at === 0 && to!.semitones === 0, `${where}: a glide`);
        assert.ok(
          Math.abs(to!.at / perSecond - hand.bend.takes) < 1e-6,
          `${where}: a bend that takes ${(to!.at / perSecond).toFixed(3)} s`,
        );
        const up = -from!.semitones;
        assert.ok(up === 1 || up === 2, `${where}: bent up ${up} semitones`);

        // The chord it is struck over, or the one it leans into from the eighth before.
        const next = harmony[at + 1];
        const leans =
          next?.changed &&
          next.tick - note.tick <= PPQ / 2 &&
          note.tick + note.duration > next.tick;
        const roles = [harmony[at], next?.changed && next.tick - note.tick <= PPQ / 2 ? next : null]
          .flatMap((arrival) => (arrival?.chord ? [arrival.chord] : []))
          .flatMap((chord) =>
            chordTones(chord.quality)
              .filter((tone) => (pitchClass(chord.root) + tone.interval) % 12 === note.pitch % 12)
              .map((tone) => `${tone.role} ${tone.interval % 12}`),
          );
        // The solo's top note is pushed up from the scale note under it, whatever tone it is.
        assert.ok(
          note.pitch === top ||
            (up === 1
              ? roles.includes("third 4")
              : roles.includes("root 0") || roles.includes("fifth 7")),
          `${where}: bent up ${up} into ${roles.join(", ") || "no chord tone"}`,
        );

        const after = notes[i + 1];
        const air = (after ? after.tick : Infinity) - (note.tick + note.duration);
        const breath = Math.min(PPQ - PPQ / 6, space.breath * 0.9 * perSecond);
        assert.ok(
          (harmony[at]!.tick === note.tick && harmony[at]!.changed) || leans || air >= breath,
          `${where}: a bend into a passing note`,
        );
        assert.ok(
          note.duration >= sounds(up === 1 ? PPQ / 2 : PPQ),
          `${where}: bent up ${up} into a note ${note.duration} ticks long`,
        );
        assert.equal(bar.ending, null, `${where}: a bend in the bar the band ends on`);
      }

      if (vibrato) {
        shaken++;
        assert.ok(hand.shake, `${where}: a shake on the ${hand.name}`);
        assert.deepEqual(
          [vibrato.depth, vibrato.rate, vibrato.upward === true],
          [hand.shake.depth, hand.shake.rate, hand.shake.upward],
          `${where}: not the instrument's shake`,
        );
        assert.ok(
          note.duration >= sounds(habits.shake * PPQ) || bar.ending !== null,
          `${where}: a shake on a note ${note.duration} ticks long`,
        );
        // The last note of the tune is held as long as the band holds it.
        if (bar.ending) assert.ok(note.duration >= habits.shake * PPQ - POCKET, where);
      }
    });
  }
  const bends = STYLES.some(bendsIn);
  // Where the style's hand bends, both are heard often enough to have been judged: bends as
  // often as the style's chances of one say (disco's are half the blues' and rock's, ST-disco-25).
  const chances = Math.min(
    1,
    ...STYLES.filter(bendsIn).map(
      ({ solo }) => solo.habits.bend.third + solo.habits.bend.rootOrFifth,
    ),
  );
  assert.ok(!bends || bent >= enough(60 * chances), `only ${bent} bent notes`);
  assert.ok(!bends || shaken > enough(300), `only ${shaken} shaken notes`);
  // The top note is always pushed up into where the hand can (SO-53): not in a song's one
  // short solo, which has no climb, nor over a chord that leaves no note under it to start on.
  assert.ok(topped * 3 >= solos * 2, `only ${topped} of ${solos} solos bend into their top note`);
  const vibes = STYLES.some((style) => style.solo.instrument === "vibraphone");
  assert.ok(!vibes || plain > enough(2000), `only ${plain} notes on the vibraphone`);
});

/**
 * Where a slide may come from (SO-56, within two frets): the start's distance from the root,
 * by the landing's, as `start→landing`. From below: the flat 7th up to the root, the 4th up to
 * the 5th, the 2nd up to a major 3rd, and the one slide of one fret, the minor 3rd up to the
 * major. From above: the 2nd down to the root, the 6th to the 5th, the 4th to a minor 3rd, the
 * root to the flat 7th.
 */
const SLIDES_FROM: Readonly<Record<string, string>> = {
  "10→0": "root",
  "5→7": "fifth",
  "2→4": "third",
  "3→4": "third",
  "2→0": "root",
  "9→7": "fifth",
  "5→3": "third",
  "0→10": "seventh",
};

test("a guitar slides into a landing from a fret or two away, stepping: struck on its beat at the start, standing on each fret and jumping to the next, on pitch in the instrument's time; only into a note of an eighth or longer struck where the chord changes, not bent, never in the bar the band ends on, from a tone of the chord's scale SO-56 names (or the minor third up into the major); one at most a phrase, some in every style whose chance is not none, no more than the style bends, and none on an instrument or in a style that does not slide", () => {
  const counts = new Map<string, { slides: number; bends: number; phrases: number }>();
  for (const { style, chart, options, take } of [...soloTakes(), ...handedTakes()]) {
    const notes = notesOf(take, "solo");
    const hand = SOLO_INSTRUMENTS[notes[0]?.voice ?? ""];
    if (!hand) continue;
    const harmony = harmonyOf(take);
    const bars = take.plan.bars;
    const perSecond = (take.plan.quarters * PPQ) / 60;
    const { habits, space, touch } = style.solo;
    const chance = habits.slide?.chance ?? 0;
    const owed = space.breath * 0.9 * perSecond;
    const count = counts.get(style.id) ?? { slides: 0, bends: 0, phrases: 0 };
    counts.set(style.id, count);
    // Bends and slides are counted side by side on a hand that does both.
    const slides = hand.slide !== null;
    const both = hand.bend !== null && slides;
    let [at, b, inPhrase] = [0, 0, 0];
    notes.forEach((note, i) => {
      while (harmony[at + 1] && harmony[at + 1]!.tick <= note.tick) at++;
      while (bars[b + 1] && bars[b + 1]!.start <= note.tick) b++;
      const bar = bars[b]!;
      const before = notes[i - 1];
      if (!before || note.tick - (before.tick + before.duration) >= owed) {
        if (slides) count.phrases++;
        inPhrase = 0;
      }
      const glide = note.move?.glide;
      if (both && glide && !stepped(glide) && glide[0]!.at === 0) count.bends++;
      if (!stepped(glide)) return;
      const where = `${style.id} ${chart.file} ${JSON.stringify(options)} bar ${bar.index} tick ${note.tick}: ${note.pitch}`;
      if (slides) count.slides++;
      inPhrase++;
      assert.ok(hand.slide, `${where}: a slide on the ${hand.name}`);
      assert.ok(chance > 0, `${where}: a slide in a style that does not slide`);
      assert.ok(inPhrase <= 1, `${where}: a second slide in a phrase`);

      // Struck at the start on the note's beat, standing on whole frets, a jump of one fret
      // at a time toward the note, and on it at the end: one or two frets, from below, or
      // two from above.
      const points = glide!;
      const from = points[0]!.semitones;
      assert.ok(points[0]!.at === 0, `${where}: a slide not struck at its start`);
      assert.ok([-2, -1, 2].includes(from), `${where}: a slide from ${from} semitones`);
      assert.equal(points.at(-1)!.semitones, 0, `${where}: a slide that does not arrive`);
      const jump = 0.002 * perSecond;
      for (let p = 1; p < points.length; p++) {
        const [was, is] = [points[p - 1]!, points[p]!];
        assert.ok(Number.isInteger(is.semitones), `${where}: a slide between frets`);
        if (was.semitones === is.semitones) continue;
        assert.ok(
          is.semitones - was.semitones === Math.sign(-from) && is.at - was.at <= jump,
          `${where}: a slide that does not step a fret at a time`,
        );
      }
      const frets = Math.abs(from);
      const arrives = points.at(-1)!.at / perSecond;
      const takes = frets === 1 ? hand.slide!.oneFret : 2 * hand.slide!.fret;
      assert.ok(
        Math.abs(arrives - takes) < 0.002,
        `${where}: ${frets} frets in ${arrives.toFixed(3)} s`,
      );
      // Not both a bend and a slide: the note has the one glide, so it is not bent too.

      // Into what: a landing struck where the chord changes, an eighth or longer.
      const arrival = harmony[at]!;
      assert.ok(
        arrival.tick === note.tick && arrival.changed && arrival.chord,
        `${where}: a slide into a note not struck where the chord changes`,
      );
      assert.equal(bar.ending, null, `${where}: a slide in the bar the band ends on`);
      const within = note.tick - bar.start;
      const swung = (tick: number) => (bar.meter.unit === 4 ? swing(tick, style.feel) : tick);
      const eighth = Math.round(swung(within + (PPQ / 2) * touch.legato) - swung(within)) - 1;
      assert.ok(note.duration >= eighth, `${where}: a slide into a note ${note.duration} long`);
      // From where: SO-56's starts, a tone of the style's notes over the chord (the chord, its
      // scale, the notes the style plays over a chord of its family, the key's notes; never a
      // chromatic note chosen by distance, SU-B-17), or the minor third a fret under the major.
      const chord = arrival.chord!;
      const root = pitchClass(chord.root);
      const into = (note.pitch - root + 120) % 12;
      const start = (note.pitch + from - root + 120) % 12;
      const role = SLIDES_FROM[`${start}→${into}`];
      assert.ok(
        role && chordTones(chord.quality).some((t) => t.role === role && t.interval % 12 === into),
        `${where}: a slide from ${start} into ${into} over ${chord.root}${chord.quality}`,
      );
      if (from !== -1) {
        const scale = chordScale(chord, contextOf(harmony, arrival));
        const tones = chordTones(chord.quality).map((t) => t.interval % 12);
        const { notes: written } = style.solo;
        const fromKey = (start + root - pitchClass(arrival.key.tonic) + 120) % 12;
        assert.ok(
          scale.intervals.some((interval) => interval % 12 === start) ||
            tones.includes(start) ||
            (written.overRoot?.[chordFamily(chord.quality)] ?? []).includes(start) ||
            written.key[arrival.key.mode].includes(fromKey),
          `${where}: a slide from ${start}, outside the style's notes over the chord`,
        );
      }
      if (habits.slide?.into === "third") {
        assert.ok(from === -1 && into === 4, `${where}: a style that slides only into a third`);
      }
    });
  }
  for (const style of STYLES) {
    const { slides, bends, phrases } = counts.get(style.id) ?? { slides: 0, bends: 0, phrases: 0 };
    const slide = style.solo.habits.slide;
    // (A style that names no chance has not said it does not slide.)
    const chance = slide?.chance;
    const where = `${style.id}: ${slides} slides and ${bends} bends in ${phrases} phrases`;
    assert.ok(chance === 0 ? slides === 0 : slides > 0, `${where}, against a chance of ${chance}`);
    assert.ok(slides <= phrases * (chance ?? 0), `${where}: more than the chance a phrase`);
    // Rarer than a bend where the style bends; neo-soul's move into the third is a slide where
    // it was a bend, and is held by its chance alone.
    if (bendsIn(style) && slide?.into !== "third") {
      assert.ok(slides <= bends, `${where}: more slides than bends`);
    }
  }
});

test("a guitar hammers on and pulls off as one struck string: inside a phrase, a note of an eighth or shorter, no longer than the next, that steps a fret or two to it, neither bent nor slid nor struck where the chord changes, not the phrase's first, may leave the next unstruck; then it is heard as one attack, at the first note's time and level, its pitch jumping to the second's at the second's time and sounding to the second's end, in the sounds and in the MIDI file; one hammer-on and one pull-off a phrase at most and never two pairs running; some in every style whose chance is not none, and none on an instrument or in a style that does not", () => {
  const counts = new Map<string, { hammers: number; pulls: number; phrases: number }>();
  const filed = new Set<string>();
  for (const { style, chart, options, take } of [...soloTakes(), ...handedTakes()]) {
    const notes = notesOf(take, "solo");
    const hand = SOLO_INSTRUMENTS[notes[0]?.voice ?? ""];
    if (!hand) continue;
    const harmony = harmonyOf(take);
    const bars = take.plan.bars;
    const perSecond = (take.plan.quarters * PPQ) / 60;
    const { habits, space, touch } = style.solo;
    const owed = space.breath * 0.9 * perSecond;
    const count = counts.get(style.id) ?? { hammers: 0, pulls: 0, phrases: 0 };
    counts.set(style.id, count);
    const hammers = hand.hammers !== false;
    const changes = (tick: number) =>
      harmony.some((arrival) => arrival.tick === tick && arrival.changed && arrival.chord);
    const barOf = (tick: number) => barAt(bars, tick)!;
    const gapBefore = (i: number) => notes[i]!.tick - (notes[i - 1]!.tick + notes[i - 1]!.duration);
    const starts = (i: number) => i === 0 || gapBefore(i) >= owed;
    // Surely after a breath, as heard: the breath itself, and the pocket's slack.
    const breathed = (i: number) => i === 0 || gapBefore(i) >= space.breath * perSecond + POCKET;
    let [up, down, slurs] = [0, 0, 0];
    notes.forEach((note, i) => {
      if (starts(i)) {
        if (hammers) count.phrases++;
        [up, down] = [0, 0];
      }
      if (!note.slur) return;
      slurs++;
      const where = `${style.id} ${chart.file} ${JSON.stringify(options)} tick ${note.tick}: ${note.pitch}`;
      const before = notes[i - 1];
      assert.ok(before && !breathed(i), `${where}: not struck, after a breath or nothing`);
      const step = note.pitch - before.pitch;
      const hammer = step > 0;
      if (hammers) count[hammer ? "hammers" : "pulls"]++;
      assert.ok(hand.hammers, `${where}: not struck on the ${hand.name}`);
      assert.ok(
        ((hammer ? habits.hammerOn : habits.pullOff) ?? 0) > 0,
        `${where}: a ${hammer ? "hammer-on" : "pull-off"} in a style that does not`,
      );
      assert.ok(Math.abs(step) === 1 || Math.abs(step) === 2, `${where}: a slur of ${step}`);
      // The first an eighth or shorter, held into the second, and no longer than it.
      const span = note.tick - before.tick;
      assert.ok(span > 0 && span <= PPQ / 2, `${where}: hammered from a note ${span} long`);
      const gap = note.tick + note.offset - (before.tick + before.offset + before.duration);
      assert.ok(gap <= span * (1 - touch.legato) + POCKET, `${where}: a slur across a rest`);
      const after = notes[i + 1];
      assert.ok(
        Math.max(note.duration + POCKET, (after?.tick ?? 0) - note.tick) >= span * touch.legato,
        `${where}: a slur into a shorter note`,
      );
      // Neither moved, nor a landing, nor the phrase's first; nothing in the band's last bar.
      assert.ok(!before.move?.glide && !note.move?.glide, `${where}: a slur with a bend or slide`);
      assert.ok(!changes(before.tick) && !changes(note.tick), `${where}: a slur on a landing`);
      assert.ok(!breathed(i - 1), `${where}: hammered from a phrase's first note`);
      assert.ok(!before.slur && !notes[i - 2]?.slur, `${where}: two slurs running`);
      assert.equal(barOf(note.tick).ending, null, `${where}: a slur in the bar the band ends on`);
      if (hammer) up++;
      else down++;
      assert.ok(
        up <= 1 && down <= 1,
        `${where}: a second ${hammer ? "hammer-on" : "pull-off"} in a phrase`,
      );
    });
    if (slurs === 0) continue;
    // One attack: the sounds and the MIDI file strike the pair once, from the first note.
    const sounds = timedNotes(take.plan, take.events).filter((sound) => sound.seat === "solo");
    assert.equal(sounds.length, notes.length - slurs, `${chart.file}: a slurred note struck`);
    const secondsAt = (tick: number) => (tick / PPQ) * (60 / take.plan.quarters);
    notes.forEach((note, i) => {
      if (!note.slur) return;
      const before = notes[i - 1]!;
      const at = Math.max(0, secondsAt(before.tick + before.offset));
      const sound = sounds.find((s) => Math.abs(s.at - at) < 1e-9);
      const where = `${style.id} ${chart.file} tick ${note.tick}`;
      assert.ok(
        sound && sound.pitch === note.pitch,
        `${where}: the pair is not one sound at its pitch`,
      );
      assert.equal(sound.velocity, before.velocity, `${where}: struck at another level`);
      const ends = secondsAt(note.tick + note.offset + note.duration);
      assert.ok(
        Math.abs(sound.at + sound.length - ends) < 1e-6,
        `${where}: not to the second's end`,
      );
      const cents = sound.bend?.cents ?? [];
      const jump = Math.floor((secondsAt(note.tick + note.offset) - at) / sound.bend!.step);
      assert.ok(
        cents[0] === (before.pitch - note.pitch) * 100 &&
          cents[Math.max(0, jump - 1)] === cents[0] &&
          Math.abs(cents[jump + 2]!) < 5,
        `${where}: the pitch does not stand on the first note and jump to the second`,
      );
    });
    if (!filed.has(style.id)) {
      filed.add(style.id);
      const solo = readSmf(toMidi(take.plan, take.events, style)).tracks.find(
        (track) => track.name === "Solo",
      )!;
      assert.equal(solo.noteOns, notes.length - slurs, `${chart.file}: the file strikes a slur`);
    }
  }
  for (const style of STYLES) {
    const { hammers, pulls, phrases } = counts.get(style.id) ?? {
      hammers: 0,
      pulls: 0,
      phrases: 0,
    };
    const { hammerOn, pullOff } = style.solo.habits;
    const where = `${style.id}: ${hammers} hammer-ons and ${pulls} pull-offs in ${phrases} phrases`;
    // (A style that names no chance has not said it does not.)
    assert.ok(hammerOn === 0 ? hammers === 0 : hammers > 0, `${where}, against ${hammerOn}`);
    assert.ok(pullOff === 0 ? pulls === 0 : pulls > 0, `${where}, against ${pullOff}`);
    assert.ok(hammers <= phrases * (hammerOn ?? 0), `${where}: more hammer-ons than the chance`);
    assert.ok(pulls <= phrases * (pullOff ?? 0), `${where}: more pull-offs than the chance`);
  }
});

/**
 * The least a style's horn does over the takes its properties read, and the most: shaken
 * phrase endings as a share of them, and scoops and falls present wherever the style's chances
 * give them, under ceilings taken from those chances. A scoop is drawn once a phrase, and only
 * a phrase with a note it may go into can take one: half the chance, over the phrases heard, is
 * more than that gives (a third of it or less in every style), and a style scooping every phrase
 * it could would go past it. A fall is drawn only on a phrase ending it may be drawn on, which is
 * one in ten or fewer: three twentieths of the chance, over every ending, is past what that gives
 * (a tenth of it or less), and a style falling ten times as often goes past it.
 */
test("a horn moves a note's pitch as a player does, and seldom: the alto shakes the last note before a breath and no other, 30 cents either side from 0.4 s; it scoops at most one note a phrase, a half step up in 0.06 s into a note of a quarter or longer it arrives on in the line, on a strong beat, from below or by a leap; it falls rarely, off a phrase's last note of a half or longer once it has sounded its length, 6 semitones in half a second, dying away as it drops, never into the next note, a pickup included, nor into the bar the band ends on; and no other note of any seat dies away", () => {
  const alto = SOLO_INSTRUMENTS["alto-sax"]!;
  const shake = alto.shake!;
  const [scoop, fall] = [alto.scoop!, alto.fall!];
  const near = (a: number, b: number) => Math.abs(a - b) <= 1;
  for (const style of STYLES) {
    let [ends, shaken, scoops, falls, phrases] = [0, 0, 0, 0, 0];
    for (const { chart, options, take } of soloTakes().filter((jam) => jam.style === style)) {
      for (const note of notesOf(take)) {
        if (note.fade === undefined) continue;
        assert.ok(
          note.voice === "alto-sax" && note.move?.glide?.at(-1)?.semitones === -fall.semitones,
          `${chart.file}: a ${note.seat} note dies away and does not fall`,
        );
      }
      const notes = notesOf(take, "solo");
      if (notes[0]?.voice !== "alto-sax") continue;
      const perSecond = (take.plan.quarters * PPQ) / 60;
      const owed = Math.max(style.solo.space.breath, alto.breath!.takes) * 0.9 * perSecond;
      const bars = take.plan.bars;
      let [b, inPhrase] = [0, 0];
      notes.forEach((note, i) => {
        while (bars[b + 1] && bars[b + 1]!.start <= note.tick) b++;
        const bar = bars[b]!;
        const where = `${style.id} ${chart.file} ${JSON.stringify(options)} bar ${bar.index} tick ${note.tick}`;
        const before = notes[i - 1];
        const after = notes[i + 1];
        const breathes = !after || after.tick - (note.tick + note.duration) >= owed;
        if (!before || note.tick - (before.tick + before.duration) >= owed) {
          phrases++;
          inPhrase = 0;
        }
        if (breathes) ends++;
        const { glide, vibrato } = note.move ?? {};
        if (vibrato) {
          shaken++;
          assert.ok(breathes, `${where}: a shake on a note that is not a phrase's last`);
          assert.deepEqual(
            [vibrato.depth, vibrato.rate, vibrato.upward ?? false],
            [shake.depth, shake.rate, false],
            `${where}: not the alto's shake`,
          );
          assert.ok(
            near(vibrato.from, shake.after * perSecond) &&
              near(vibrato.grow, shake.grows * perSecond),
            `${where}: a shake from ${(vibrato.from / perSecond).toFixed(2)} s`,
          );
          assert.ok(
            note.duration >= shake.shortest! * perSecond - POCKET,
            `${where}: a shake on a note of ${(note.duration / perSecond).toFixed(2)} s`,
          );
        }
        if (!glide) return;
        const [from, to] = [glide[0]!, glide[1]!];
        assert.equal(glide.length, 2, `${where}: a glide of ${glide.length} points`);
        assert.equal(bar.ending, null, `${where}: a scoop or a fall in the bar the band ends on`);
        if (from.at === 0) {
          scoops++;
          inPhrase++;
          assert.ok(inPhrase <= 1, `${where}: a second scoop in a phrase`);
          assert.ok(
            from.semitones === -scoop.below &&
              to.semitones === 0 &&
              near(to.at, scoop.takes * perSecond),
            `${where}: a scoop from ${from.semitones} over ${(to.at / perSecond).toFixed(3)} s`,
          );
          assert.ok(!vibrato && note.fade === undefined, `${where}: a scooped note is not plain`);
          assert.ok(
            before && note.tick - (before.tick + before.duration) < owed,
            `${where}: a scoop after a breath`,
          );
          const by = note.pitch - before.pitch;
          assert.ok(by > 0 || by <= -3, `${where}: scooped after a step down`);
          const inBar = note.tick - bar.start;
          assert.ok(
            inBar === 0 || inBar * 2 === bar.ticks,
            `${where}: a scoop off the strong beats`,
          );
          assert.ok(
            note.duration >= PPQ * style.solo.touch.legato * 0.5,
            `${where}: a scoop into a short note`,
          );
          return;
        }
        falls++;
        // Where it sounds: into air, never into the next note or the band's last chord.
        const drop = to.at - from.at;
        const gone = note.tick + note.offset + note.duration + drop;
        if (after) {
          assert.ok(gone <= after.tick + after.offset, `${where}: a fall into the next note`);
        }
        assert.ok(
          take.plan.open || gone <= take.plan.ticks,
          `${where}: a fall past the take's end`,
        );
        const into = barAt(bars, gone)!;
        assert.equal(into.ending, null, `${where}: a fall into the band's last chord`);
        // What it is: off a phrase's long last note once it has sounded, the alto's drop.
        assert.ok(breathes, `${where}: a fall off a note inside a phrase`);
        assert.ok(
          note.duration >= 1.5 * PPQ - POCKET,
          `${where}: a fall off a note of ${note.duration} ticks`,
        );
        assert.ok(
          near(from.at, note.duration) && from.semitones === 0 && to.semitones === -fall.semitones,
          `${where}: a fall from ${from.at} into a note of ${note.duration}`,
        );
        assert.ok(
          near(drop, fall.takes * perSecond),
          `${where}: a fall of ${(drop / perSecond).toFixed(2)} s`,
        );
        assert.equal(note.fade, drop, `${where}: a fall that does not die away over its drop`);
      });
    }
    const { scoop: scoopChance, fall: fallChance } = style.solo.habits;
    const where = `${style.id}: ${shaken} of ${ends} phrase endings shaken, ${scoops} scoops in ${phrases} phrases, ${falls} falls`;
    assert.ok(ends > enough(300), `${where}: too few to judge`);
    assert.ok(shaken >= ends / 5, where);
    assert.ok(scoops <= phrases * scoopChance * 0.5, `${where}: too many scoops`);
    assert.ok(falls <= ends * fallChance * 0.15, `${where}: too many falls`);
    assert.ok(
      scoopChance === 0 ? scoops === 0 : scoops > 0,
      `${where}: scoops against a chance of ${scoopChance}`,
    );
    assert.ok(
      fallChance === 0 ? falls === 0 : falls > 0,
      `${where}: falls against a chance of ${fallChance}`,
    );
  }
});

// ── the piano around the soloist ────────────────────────────────────────────

/** The same band with a piano that cannot hear the soloist: the baseline the stage is measured against. */
const deaf = (style: Jam["style"]): Jam["style"] => ({
  ...style,
  chords: { ...style.chords, listening: null },
  critic: {
    ...style.critic,
    weights: {
      ...style.critic.weights,
      comping: { ...style.critic.weights.comping, "under-the-soloist": 0 },
    },
  },
});

/** Where the piano and the soloist meet in a take: strikes under a sounding note, and voices on that note. */
function meetings(take: Take): { strikes: number; under: number; onNote: number } {
  const solo = notesOf(take, "solo");
  const bars = take.plan.bars;
  let [strikes, under, onNote, at] = [0, 0, 0, 0];
  for (const strike of strikesOf(take)) {
    const bar = barAt(bars, strike.tick);
    if (!bar?.solo) continue;
    strikes++;
    while (solo[at] && solo[at]!.tick + solo[at]!.duration <= strike.tick) at++;
    const sounding = solo
      .slice(at, at + 4)
      .filter((note) => note.tick <= strike.tick && strike.tick < note.tick + note.duration);
    if (sounding.length === 0) continue;
    under++;
    if (sounding.some((note) => strike.pitches.includes(note.pitch))) onNote++;
  }
  return { strikes, under, onNote };
}

const listens = STYLES.some((style) => style.chords.listening !== null);

test("a comp that listens makes room: hearing the soloist, fewer of its strikes come down under the line and far fewer sit on the soloist's note than when it cannot hear", {
  skip: !listens,
}, () => {
  const sum = { strikes: 0, under: 0, onNote: 0 };
  const deafSum = { strikes: 0, under: 0, onNote: 0 };
  let lower = 0;
  let compared = 0;
  for (const { style, chart, options, take } of takes(
    (jam) =>
      jam.style.chords.listening !== null &&
      jam.options.solo === true &&
      jam.chart.meter === "4/4" &&
      Number(jam.options.seed) <= 4,
  )) {
    const heard = meetings(take);
    const unheard = meetings(render(chart.text, deaf(style), options));
    for (const key of ["strikes", "under", "onNote"] as const) {
      sum[key] += heard[key];
      deafSum[key] += unheard[key];
    }
    compared++;
    if (heard.under / heard.strikes <= unheard.under / unheard.strikes) lower++;
  }
  assert.ok(compared >= enough(24), `only ${compared} takes compared`);
  const overlap = sum.under / sum.strikes;
  const deafOverlap = deafSum.under / deafSum.strikes;
  assert.ok(
    overlap < deafOverlap - 0.01,
    `strikes under the line: ${overlap.toFixed(3)} hearing, ${deafOverlap.toFixed(3)} deaf`,
  );
  assert.ok(lower >= compared * 0.75, `lower in only ${lower} of ${compared} takes`);
  const [on, deafOn] = [sum.onNote / sum.under, deafSum.onNote / deafSum.under];
  assert.ok(
    on < deafOn / 2,
    `on the soloist's note: ${on.toFixed(3)} hearing, ${deafOn.toFixed(3)} deaf`,
  );
});

test(
  "blues: under a solo the piano does not get busier as the band gets louder: where the soloist has the lead it never hammers a bar, and at the band's hot level it averages under three strikes a bar",
  only("blues"),
  () => {
    let hot = 0;
    let strikes = 0;
    for (const { style, chart, options, take } of soloTakes()) {
      if (style.id !== "blues" || chart.meter !== "4/4") continue;
      const perBar = new Map<number, number>();
      const bars = take.plan.bars;
      for (const strike of strikesOf(take)) {
        const bar = barAt(bars, strike.tick)!;
        perBar.set(bar.index, (perBar.get(bar.index) ?? 0) + 1);
      }
      for (const bar of bars) {
        if (bar.kind !== "music" || !bar.solo || bar.ending || bar.seats.chords === null) continue;
        const count = perBar.get(bar.index) ?? 0;
        // A chord gets its strike however many the bar has, so only bars of one or two chords
        // say anything about how busy the hand chose to be.
        const chords = bar.spans.filter((span) => !span.tied && span.chord !== null).length;
        if (chords <= 2) {
          assert.ok(
            count <= 5,
            `${chart.file} ${JSON.stringify(options)} bar ${bar.index}: ${count} strikes under the solo`,
          );
        }
        if (tierOf(bar.energy) === "high" && chords <= 1) {
          hot++;
          strikes += count;
        }
      }
    }
    assert.ok(hot > enough(300), `only ${hot} hot bars under a solo`);
    assert.ok(strikes / hot < 3, `${(strikes / hot).toFixed(2)} strikes a bar under a hot solo`);
  },
);

test("with nobody soloing, a piano that listens plays exactly what a deaf one plays", () => {
  for (const style of STYLES) {
    for (const [c, chart] of ownCharts(style).entries()) {
      const options = { mode: "jam", passes: 2, seed: c + 1 } as const;
      assert.deepEqual(
        render(chart.text, style, options).events,
        render(chart.text, deaf(style), options).events,
        chart.file,
      );
    }
  }
});

test("under a solo the piano leaves the soloist its note: a voice held on the soloist's own pitch for more than a beat is the bottom of the hand or a tone the chord is heard by", () => {
  let under = 0;
  for (const { style, chart, options, take } of soloTakes()) {
    const solo = notesOf(take, "solo");
    const strikes = strikesOf(take);
    const bars = take.plan.bars;
    strikes.forEach((strike, i) => {
      const bar = barAt(bars, strike.tick);
      if (!bar?.solo || strike.pitches.length <= 2) return;
      // A comp that does not listen plays as if nobody were soloing, by design (a strummed
      // groove, CH-60, CH-68): its strokes are short, so it holds nothing under the line
      // until the last chord, and there its grip may have the note the soloist ends on.
      if (style.chords.listening === null && bar.ending) return;
      // One hand: a strike sounds until the next one, and is judged inside its own bar.
      const ends = Math.min(strike.ends, strikes[i + 1]?.sounds ?? Infinity, bar.start + bar.ticks);
      // In a meter it makes its part for, one stroke is not short: where the bar's shape is
      // told the hand strikes nothing new in the middle pulse of a group of three, and the
      // stroke before is held through it (#2343). That stroke is the bar's shape, not the comp.
      const through = middlePulses(bar.meter).some(
        (middle) => strike.sounds < bar.start + middle && ends > bar.start + middle,
      );
      if (style.chords.listening === null && made({ style, chart }) && through) return;
      under++;
      for (const pitch of strike.pitches.slice(1)) {
        const shared = solo
          .filter((note) => note.pitch === pitch)
          .reduce((sum, note) => {
            const from = Math.max(strike.sounds, note.tick + note.offset);
            const to = Math.min(ends, note.tick + note.offset + note.duration);
            return sum + Math.max(0, to - from);
          }, 0);
        // A beat on paper (the bar's pulse: a dotted quarter in twelve-eight); the feel moves
        // both ends of both notes, so a quarter more as heard.
        if (shared < pulseTicks(bar.meter)[0]! * 1.25) continue;
        const needed = chordsUnder(take, strike).some(({ chord }) => {
          const interval = (pitch - pitchClass(chord.root) + 120) % 12;
          const altered = { b5: 6, "#5": 8, b9: 1, "#9": 3, "#11": 6, b13: 8 } as const;
          return (
            chordTones(chord.quality).some(
              (tone) =>
                ["third", "sus", "seventh", "sixth"].includes(tone.role) &&
                tone.interval % 12 === interval,
            ) || chord.quality.alterations.some((alteration) => altered[alteration] === interval)
          );
        });
        assert.ok(
          needed,
          `${chart.file} ${JSON.stringify(options)} at tick ${strike.tick}: ${strike.pitches} sits on the soloist's ${pitch}`,
        );
      }
    });
  }
  assert.ok(under > enough(3000), `only ${under} strikes under a solo`);
});

// ── the jazz soloist ────────────────────────────────────────────────────────

test(
  "jazz: a note from outside the chord's scale is on its way somewhere: it is off the beat, and the next note follows straight on, a half step from it",
  only("jazz"),
  () => {
    let chromatic = 0;
    // Where jazz has written its soloist (4/4, 3/4, 6/4, 6/8, 12/8). The meter the take is
    // played in, the chart's own or another.
    const own = (jam: Parameters<typeof written>[0]) =>
      written(jam) || !isCompound(parseMeter(jam.chart.meter)!);
    for (const { chart, options, take } of soloTakes().filter(own)) {
      const harmony = harmonyOf(take);
      const solo = notesOf(take, "solo");
      const has = (arrival: (typeof harmony)[number] | undefined, pitch: number) => {
        if (!arrival?.chord) return true;
        const root = pitchClass(arrival.chord.root);
        const scale = chordScale(arrival.chord, contextOf(harmony, arrival));
        return [...scale.intervals, ...chordTones(arrival.chord.quality).map((t) => t.interval)]
          .map((interval) => (root + interval) % 12)
          .includes(pitch % 12);
      };
      let at = 0;
      solo.forEach((note, i) => {
        while (harmony[at + 1] && harmony[at + 1]!.tick <= note.tick) at++;
        if (has(harmony[at], note.pitch)) return;
        // Struck in the eighth before a change, it may be the chord coming (X-B-07).
        const coming = harmony[at + 1];
        if (coming && coming.tick - note.tick <= PPQ / 2 && has(coming, note.pitch)) return;
        const bar = barAt(take.plan.bars, note.tick)!;
        chromatic++;
        const where = `${chart.file} seed ${options.seed} bar ${bar.index}: ${note.pitch} over ${harmony[at]!.chord!.text}`;
        assert.ok(!onPulse(bar.meter, note.tick - bar.start), `${where}: on a beat`);
        const next = solo[i + 1];
        assert.ok(
          next && next.tick - note.tick <= PPQ / 2,
          `${where}: left hanging, nothing follows it`,
        );
        assert.equal(Math.abs(next.pitch - note.pitch), 1, `${where}: left for ${next.pitch}`);
      });
    }
    assert.ok(chromatic > enough(300), `only ${chromatic} notes outside the scale`);
  },
);
