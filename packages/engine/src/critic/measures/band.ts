// What a listener would say about the whole band over a take.

import { PPQ } from "../../chart/types.ts";
import { STEP } from "../../perform/grid.ts";
import { pulseTicks } from "../../perform/meter.ts";
import type { NoteEvent } from "../../perform/notes.ts";
import type { PlanBar } from "../../plan/types.ts";
import { DEAD_VOICE } from "../../players/bass/line.ts";
import { MUTED } from "../../players/chords/strike.ts";
import { tierOf } from "../../style/types.ts";
import type { Take } from "../../take.ts";
import { mod12 } from "../../theory/pitch.ts";
import { mean, musicBars, notesIn, notesOf, share } from "../read.ts";
import type { Measure } from "../types.ts";

/** How many seeds the groove count is read over: the gate 4 review's hundred. */
const GROOVE_SEEDS = 100;

/**
 * A bar of the groove as the three players lay it down, as text: where the kick
 * falls; where the bass plays, each note as its interval over the bar's first
 * note (a dead note marked); where the guitar strokes, each a stab or a scratch.
 * Levels and the exact pitches are left out, so the same riff over another chord
 * reads the same.
 */
function grooveBar(bar: PlanBar, kick: NoteEvent[], bass: NoteEvent[], guitar: NoteEvent[]) {
  const at = (note: NoteEvent) => (note.tick - bar.start) / STEP;
  const first = bass[0]?.pitch ?? 0;
  const strokes = new Map<number, boolean>();
  for (const note of guitar)
    strokes.set(at(note), (strokes.get(at(note)) ?? true) && note.voice === MUTED);
  return [
    kick.map(at).join(","),
    bass
      .map((note) => `${at(note)}${note.voice === DEAD_VOICE ? "m" : mod12(note.pitch - first)}`)
      .join(","),
    [...strokes].map(([step, muted]) => `${step}${muted ? "~" : "x"}`).join(","),
  ].join(" | ");
}

/**
 * The groove a take's first section draws at the working level in four: the
 * kick, the bass riff and the guitar line it holds (X-A-29), as `grooveBar`
 * writes them. Only in four: a style's six and twelve are pools of their own,
 * and a groove in one meter is never one in another, so a take in six would
 * always count as new. Read in the bars where nothing else is laid over them:
 * the three of them at the working level, one chord the whole bar, not an
 * answer bar (the drummer turns it, DR-05), not a phrase's last bar (the bass
 * and the guitar turn it), no fill, not the ending. Of those, the bar the
 * section plays most often, so a lead-in or a lean into the next chord now and
 * then does not count as another groove. Null when the take has no such bar.
 *
 * A take's groove is what its seed drew, and takes on other charts that draw the
 * same kick, riff and line read the same: on one chart (the four-bar vamp in A)
 * 300 seeds read 74 grooves, of the 75 the pool had (five kicks, five riffs,
 * three lines), and the first hundred 57, the gate 4 review's count.
 */
export function grooveOf(take: Take): string | null {
  const notes = (seat: "drums" | "bass" | "chords") => notesOf(take, seat);
  const kicks = notes("drums").filter((note) => note.voice === "kick");
  const bass = notes("bass");
  const guitar = notes("chords");
  const working = (energy: number | null) => energy !== null && tierOf(energy) === "mid";
  const plain = musicBars(take).filter(
    (bar) =>
      working(bar.seats.drums) &&
      working(bar.seats.bass) &&
      working(bar.seats.chords) &&
      bar.meter.beats === 4 &&
      bar.meter.unit === 4 &&
      bar.spans.length === 1 &&
      bar.spans[0]!.chord !== null &&
      bar.phrase.bar % 2 === 0 &&
      bar.phrase.bar !== bar.phrase.length - 1 &&
      !bar.fill &&
      !bar.ending,
  );
  const section = plain[0]?.section.identity;
  const counts = new Map<string, number>();
  for (const bar of plain) {
    if (bar.section.identity !== section) continue;
    const groove = grooveBar(bar, notesIn(kicks, bar), notesIn(bass, bar), notesIn(guitar, bar));
    counts.set(groove, (counts.get(groove) ?? 0) + 1);
  }
  let best: string | null = null;
  for (const [groove, count] of counts)
    if (best === null || count > counts.get(best)!) best = groove;
  return best;
}

/**
 * The share of a jam's bars where a seat is laid out while the band plays on (#2240): the
 * bars of music with any of the band in them, and of those the ones without this seat. A
 * song is played as arranged and is not measured; a seat that plays in no bar of the take
 * was left out by the player, not laid out, and is not measured either.
 */
const laidOut = (seat: "drums" | "bass" | "chords"): Measure => ({
  id: `${seat}.laid-out`,
  seat,
  says: `How much of a jam ${seat === "chords" ? "the comp sits" : `the ${seat} sit${seat === "bass" ? "s" : ""}`} out while the rest of the band plays: rarely, for a section or a pass at a low point of the arc, and never at all in a style that keeps everyone in.`,
  unit: "share",
  of(take) {
    if (take.plan.mode !== "jam") return null;
    const band = musicBars(take).filter(
      (bar) => bar.seats.drums !== null || bar.seats.bass !== null || bar.seats.chords !== null,
    );
    if (!band.some((bar) => bar.seats[seat] !== null)) return null;
    return share(band.filter((bar) => bar.seats[seat] === null).length, band.length);
  },
});

/** Whether a take lays a band seat out anywhere while the rest of the band plays on. */
function thins(take: Take): boolean {
  const band = musicBars(take).filter(
    (bar) => bar.seats.drums !== null || bar.seats.bass !== null || bar.seats.chords !== null,
  );
  return (["drums", "bass", "chords"] as const).some(
    (seat) =>
      band.some((bar) => bar.seats[seat] !== null) && band.some((bar) => bar.seats[seat] === null),
  );
}

export const bandMeasures: readonly Measure[] = [
  laidOut("drums"),
  laidOut("bass"),
  laidOut("chords"),
  {
    id: "band.takes-thinned",
    seat: "band",
    says: "How many jams a seat sits out of at all, for a while, of those that could: now and then, not every time, and never in a style that keeps everyone in. A jam that could is one of four passes or more (or open), and, where the style thins only under the soloist, one with the soloist.",
    unit: "share",
    of: () => null,
    across(takes, style) {
      const could = takes.filter(
        (take) =>
          take.plan.mode === "jam" &&
          (take.plan.open || take.plan.passes >= 4) &&
          (style.arc.layOut?.under !== "solo" || take.plan.bars.some((bar) => bar.solo !== null)),
      );
      return share(could.filter(thins).length, could.length);
    },
  },
  {
    id: "band.new-grooves",
    idiom: true,
    seat: "band",
    says: "Seed after seed the band finds another groove: of a hundred takes in four, each its first section's kick, bass riff and guitar line at the working level, most are a groove no take before it played.",
    unit: "share",
    of: () => null,
    across(takes) {
      const heard = new Set<string>();
      let read = 0;
      for (const take of takes) {
        if (read === GROOVE_SEEDS) break;
        const groove = grooveOf(take);
        if (groove === null) continue;
        read++;
        heard.add(groove);
      }
      // Fewer takes read fewer repeats: the share is only comparable over the full hundred.
      return read < GROOVE_SEEDS ? null : share(heard.size, read);
    },
  },
  {
    id: "band.backbeat-swell",
    seat: "band",
    says: "A jam with an arc has dynamics: the backbeat in its loudest time through is clearly harder than in its quietest.",
    unit: "velocity",
    of(take) {
      // Measured on one comparable event, the snare on 2 and 4, because a mean over every
      // note falls when a louder band adds ghost notes.
      const drums = notesOf(take, "drums").filter((note) => note.voice === "snare");
      const byPass = new Map<number, { energy: number[]; level: number[] }>();
      for (const bar of musicBars(take)) {
        if (bar.section.role !== "body" || bar.ending || bar.fill) continue;
        const pass = byPass.get(bar.pass) ?? { energy: [], level: [] };
        pass.energy.push(bar.energy);
        for (const note of notesIn(drums, bar)) {
          const beat = (note.tick - bar.start) / PPQ;
          if (beat === 1 || beat === 3) pass.level.push(note.velocity);
        }
        byPass.set(bar.pass, pass);
      }
      const passes = [...byPass.values()].filter((pass) => pass.level.length > 0);
      const energies = passes.map((pass) => mean(pass.energy)?.value ?? 0);
      // A take held at one level has no arc to measure.
      if (passes.length < 2 || Math.max(...energies) - Math.min(...energies) < 0.05) return null;
      const levels = passes.map((pass) => mean(pass.level)?.value ?? 0);
      return { value: Math.max(...levels) - Math.min(...levels), cases: passes.length };
    },
  },
  {
    id: "band.backbeat-level",
    seat: "band",
    says: "The backbeat is played firmly, not slammed: there is room above it for the loudest chorus and the last hit.",
    unit: "velocity",
    of(take) {
      // The backbeat is the band's loudest steady event, so its level is how hard the band is
      // hitting. Heard at gate 1: around 110 slams through a sampled kit; around 95 does not.
      const snare = notesOf(take, "drums").filter((note) => note.voice === "snare");
      const levels: number[] = [];
      for (const bar of musicBars(take)) {
        if (bar.ending || bar.fill) continue;
        for (const note of notesIn(snare, bar)) {
          const beat = (note.tick - bar.start) / PPQ;
          if (beat === 1 || beat === 3) levels.push(note.velocity);
        }
      }
      return mean(levels);
    },
  },
  {
    id: "band.notes-near-the-top",
    seat: "band",
    says: "Almost nothing is played at the very top of the range: the hardest strokes are saved for where they mean something.",
    unit: "share",
    of(take) {
      const notes = take.events.filter((event) => event.kind === "note");
      return share(notes.filter((note) => note.velocity >= 115).length, notes.length);
    },
  },
];

// ── a seat in another meter, beside itself in four ──────────────────────────

/** A seat's bars of music it plays in, short of the ending, each with its place in its pass. */
function placedBars(take: Take, seat: "drums" | "bass" | "chords") {
  const place = new Map<number, number>();
  return musicBars(take).flatMap((bar) => {
    if (bar.ending) return [];
    const at = place.get(bar.pass) ?? 0;
    place.set(bar.pass, at + 1);
    return bar.seats[seat] === null ? [] : [{ bar, at }];
  });
}

const OWNER = { drums: "the drums'", bass: "the bass's", chords: "the comp's" } as const;

const barAgain = (seat: "drums" | "bass" | "chords"): Measure => ({
  id: `${seat}.bar-of-a-pass-before`,
  seat,
  says: `How often ${OWNER[seat]} bar is note for note the bar at the same place a pass earlier: a player with a part to play from says a chorus differently the next time round, and one playing a plain bar says it again.`,
  unit: "share",
  lowerIsBetter: true,
  of(take) {
    const notes = notesOf(take, seat);
    const said = new Map<string, string>();
    let [same, compared] = [0, 0];
    for (const { bar, at } of placedBars(take, seat)) {
      const says = notesIn(notes, bar)
        .map((note) => `${note.tick - bar.start}:${note.pitch}`)
        .sort()
        .join(" ");
      said.set(`${bar.pass}:${at}`, says);
      const before = said.get(`${bar.pass - 1}:${at}`);
      if (before === undefined) continue;
      compared++;
      if (before === says) same++;
    }
    return share(same, compared);
  },
});

const strikesAPulse = (seat: "drums" | "bass" | "chords"): Measure => ({
  id: `${seat}.strikes-a-pulse`,
  seat,
  says: `How many times ${seat === "chords" ? "the comp strikes" : `the ${seat} strike${seat === "bass" ? "s" : ""}`} in a pulse, over the bars it plays: beside the same charts in four, whether a meter has made the seat busier or left it bare.`,
  unit: "per beat",
  of(take) {
    const notes = notesOf(take, seat);
    let [strikes, pulses] = [0, 0];
    for (const { bar } of placedBars(take, seat)) {
      strikes += new Set(notesIn(notes, bar).map((note) => note.tick)).size;
      pulses += pulseTicks(bar.meter).length;
    }
    return pulses === 0 ? null : { value: strikes / pulses, cases: pulses };
  },
});

/** The bars of music the soloist has the lead in and plays a note in, short of the ending. */
function soloBars(take: Take) {
  const notes = notesOf(take, "solo");
  return musicBars(take)
    .filter((bar) => bar.solo !== null && !bar.ending)
    .map((bar) => ({ bar, struck: notesIn(notes, bar) }))
    .filter(({ struck }) => struck.length > 0);
}

const soloInAMeter: readonly Measure[] = [
  {
    id: "solo.strikes-a-pulse",
    seat: "solo",
    says: "How many notes the soloist strikes in a pulse, over the bars it plays in: beside the same charts in four, whether the rhythms made for a meter have left the line thinner than the style writes it.",
    unit: "per beat",
    of(take) {
      let [strikes, pulses] = [0, 0];
      for (const { bar, struck } of soloBars(take)) {
        strikes += new Set(struck.map((note) => note.tick)).size;
        pulses += pulseTicks(bar.meter).length;
      }
      return pulses === 0 ? null : { value: strikes / pulses, cases: pulses };
    },
  },
  {
    id: "solo.notes-a-second",
    seat: "solo",
    says: "How many notes the soloist strikes in a second of its lead, rests and all: beside the same charts in four at the same tempo, whether the line keeps its pace in a bar of another length. A shorter bar holds fewer notes at the same pace, so the counts by the bar do not say.",
    unit: "per second",
    of(take) {
      const notes = notesOf(take, "solo");
      let [struck, seconds] = [0, 0];
      for (const bar of musicBars(take)) {
        if (bar.solo === null) continue;
        struck += notesIn(notes, bar).length;
        seconds += (bar.ticks / PPQ) * (60 / bar.quarters);
      }
      return seconds === 0 ? null : { value: struck / seconds, cases: Math.round(seconds) };
    },
  },
  {
    id: "solo.bars-of-one-note",
    seat: "solo",
    says: "How many of the bars the soloist plays in have one note and no more: a long note now and then ends a phrase, and bar after bar of them is a line that has lost its rhythm.",
    unit: "share",
    lowerIsBetter: true,
    of(take) {
      const bars = soloBars(take);
      return share(bars.filter(({ struck }) => struck.length === 1).length, bars.length);
    },
  },
];

/**
 * What is read of a seat in a meter beside the same charts in four (`ensemble score --meter`):
 * the two faults a made-up bar has, the same bar every time round and a strike on every pulse,
 * and of the soloist how thin its line is: its notes a second, and its bars of one note.
 * Reported there and nowhere else: no scorecard keeps them, and nothing is accepted in a meter
 * a style has not written until it has been heard (#2244).
 */
export const meterMeasures: readonly Measure[] = [
  ...(["drums", "bass", "chords"] as const).flatMap((seat) => [
    barAgain(seat),
    strikesAPulse(seat),
  ]),
  ...soloInAMeter,
];
