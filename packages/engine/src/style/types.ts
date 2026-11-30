// A style pack: how a band plays a genre, as plain data. No functions live
// here, so a pack could be JSON. Adding or tuning a style changes data only.

import type { CriticStyle } from "../critic/types.ts";
import type { MeterName } from "../perform/meter.ts";
import type { BassStyle } from "../players/bass/style.ts";
import type { ChordStyle } from "../players/chords/style.ts";
import type { DrumStyle } from "../players/drums/style.ts";
import type { SoloStyle } from "../players/solo/style.ts";
import type { BaseQuality } from "../theory/chord.ts";

/** The seats in the band. Drums are the clock; the other three are pitched. */
export type Seat = "drums" | "bass" | "chords" | "solo";
export type PitchedSeat = Exclude<Seat, "drums">;
export const SEATS: readonly Seat[] = ["drums", "bass", "solo", "chords"];

/** Which part a player chooses. Energy below 0.42 is low; below 0.70 is mid; the rest is high. */
export type Tier = "low" | "mid" | "high";
export const TIER_MID = 0.42;
export const TIER_HIGH = 0.7;

/**
 * What an arrangement's levels 1 to 4 mean as energy: the low part, the
 * ordinary part at two strengths, and the high part.
 */
export const LEVEL_ENERGY: Readonly<Record<1 | 2 | 3 | 4, number>> = {
  1: 0.3,
  2: 0.5,
  3: 0.62,
  4: 0.8,
};

export function tierOf(energy: number): Tier {
  return energy < TIER_MID ? "low" : energy < TIER_HIGH ? "mid" : "high";
}

/** One value for each tier. */
export interface PerTier<T> {
  readonly low: T;
  readonly mid: T;
  readonly high: T;
}

/**
 * How long a random choice is kept before it is drawn again. A verse sounds
 * like the same verse because its groove is held per section; loop music is
 * literally "choose once per song".
 *
 * - `song`: once for the whole performance
 * - `section`: once per written section, the same every time it returns
 * - `pass`: once per time through a section
 * - `phrase`: once per phrase
 * - `bar`: every bar
 */
export type Hold = "song" | "section" | "pass" | "phrase" | "bar";

export interface FeelStyle {
  /**
   * Swing bends each pair of the unit: at amount 0 the offbeat sits halfway
   * (straight), at 60 it sits at 60% of the pair, at 100 at two thirds (a true
   * triplet). Beats never move.
   */
  readonly swing: { readonly unit: "eighth" | "sixteenth"; readonly amount: number };
  /**
   * Milliseconds behind the drums (negative is ahead), per pitched seat. The
   * drums never lean: a shift applied to the whole band is only latency.
   */
  readonly lean: Readonly<Record<PitchedSeat, number>>;
  /** 0 to 100. At 100 a note moves at most 9 ms and its velocity at most 10. */
  readonly humanize: number;
  /**
   * How far the tempo breathes with the arc when a take asks it to (`PlanOptions.breathe`): the
   * most a bar's tempo moves from the tempo as set, as a share of it, either way. 0 for a band
   * played to a grid or a machine's pulse; never more than 0.02 (`BREATHE_MOST`).
   */
  readonly breathe: number;
}

export interface ArcStyle {
  /**
   * A section's own energy, by how its label starts (lowercase). The first
   * prefix that matches wins.
   */
  readonly levels: readonly (readonly [prefix: string, energy: number])[];
  /** The energy of a section whose label matches nothing (A, B, Head). */
  readonly defaultLevel: number;
  /** Added to the last bar of a section that leads into a bigger one. */
  readonly build: number;
  /** An open jam gains `step` each pass, up to `cap`. */
  readonly passLift: { readonly step: number; readonly cap: number };
  /**
   * A timed jam's shape, as offsets from each section's own energy: a
   * restrained first pass, a build to a climax about two thirds in, one pass
   * of breath, then a lift through the last pass into the ending.
   */
  readonly timed: {
    readonly first: number;
    readonly climax: number;
    readonly settle: number;
    readonly breath: number;
    readonly lastFrom: number;
    readonly lastTo: number;
    /** A building pass runs from this far under its mean to this far over, phrase by phrase. */
    readonly lean: number;
  };
  /**
   * Added to the first time through the form of a jam that goes round more
   * than once: the band states the tune before it opens up. Zero for a band
   * that starts as it means to go on; a jazz band's is enough to put the head
   * a tier under the blowing, so the change of part is the cue (ST-jazz-50).
   */
  readonly head: number;
  /** Scales every offset above. A style that should not swell much plays the arc shallower. */
  readonly depth: number;
  /**
   * Whether a lift may carry a bar across the high-tier line. False where the
   * high tier is a different groove that a band would not flip into mid-take.
   */
  readonly liftsCrossHigh: boolean;
  /**
   * A band builds by who is in as well as by how hard (#2240): in a jam, now and then, one
   * seat sits out a section or a pass at a low point of the arc, and everyone is back for the
   * top. Left out, the style keeps everyone in.
   */
  readonly layOut?: LayOutStyle;
}

/**
 * Where and how often a jam lays a seat out. The planner holds the rest whatever the style
 * says: never the opening two passes, the last pass or the peak; never a jam shorter than four
 * passes, a song, a chart with an arrangement of its own, a level the player holds, or a band
 * of two seats; never the soloist; at most one seat, and at most one lay-out in four passes.
 */
export interface LayOutStyle {
  /** The seats that may sit out, one at a time. Those not named hold the band together. */
  readonly seats: readonly Exclude<Seat, "solo">[];
  /**
   * Under the soloist's chorus (the jazz piano strolling: the band thins under the line), or
   * only where the band plays without one (a breakdown).
   */
  readonly under: "solo" | "band";
  /** For the whole pass, or for one section of it: the pass's lowest, by its own level. */
  readonly span: "pass" | "section";
  /**
   * How high on the arc a pass may be, read at its middle: 0 no higher than the opening pass,
   * 1 as high as the peak (which is never chosen).
   */
  readonly below: number;
  /** In a jam of a set length, the chance a pass that may lay a seat out does. */
  readonly chance: number;
  /**
   * In an open jam, the chance a pass from the third on lays a seat out. An open jam has no arc
   * to be low on and no peak (its lift only climbs to a cap), so there it is this chance and the
   * spacing alone: set lower than `chance`, since every pass may where a jam of a set length
   * offers a low pass or two.
   */
  readonly openChance: number;
}

export type EndingGesture =
  /** Everyone strikes the chord and lets it ring. */
  | { readonly kind: "hold" }
  /** Everyone strikes for an eighth, then silence. */
  | { readonly kind: "stop" }
  /** As hold, but quietly and with no crash. */
  | { readonly kind: "soft" }
  /** Held, then one short accented unison hit on the "and" of the last beat. */
  | { readonly kind: "button" }
  /** Short unison stabs on these beats (1-based), the last one ringing. */
  | { readonly kind: "hits"; readonly beats: readonly number[] };

export interface EndingStyle {
  /**
   * The colour of the final tonic when the band has to supply it, by what kind
   * of tonic the chart has: a major key, a minor key, or a dominant tonic (a blues).
   */
  readonly finalChord: {
    readonly major: BaseQuality;
    readonly minor: BaseQuality;
    readonly dominant: BaseQuality;
  };
  readonly gesture: EndingGesture;
  /** Whether the bar before the ending gets the style's biggest fill, however quiet the band is. */
  readonly setupFill: boolean;
  /** Bars of nothing after the ending bar, so a ringing chord can ring. */
  readonly tailBars: number;
}

export interface TempoRange {
  readonly default: number;
  readonly min: number;
  readonly max: number;
}

export interface StylePack {
  readonly id: string;
  readonly name: string;
  /**
   * The style's usual tempo and its limits, in pulses a minute. `meters` says them again for a
   * meter where the style is played at other speeds (a slow blues in 12/8 goes under the
   * shuffle's floor); a meter not named is read by `tempoRange`.
   */
  readonly tempo: TempoRange & {
    readonly meters?: Readonly<Partial<Record<MeterName, TempoRange>>>;
  };
  /**
   * The meters a player of the style would call its own, in the order a player is offered them:
   * the first is the style's home. Each one of the band's meters (`BAND_METERS`). Every other
   * meter the band plays is still the player's to choose; this says only where it is listed.
   * Not whether a part is written for it: a style may call a meter its own and play the part made for it there.
   */
  readonly ownMeters: readonly MeterName[];
  readonly feel: FeelStyle;
  readonly arc: ArcStyle;
  readonly ending: EndingStyle;
  readonly drums: DrumStyle;
  readonly bass: BassStyle;
  readonly chords: ChordStyle;
  readonly solo: SoloStyle;
  /** What the critic expects of this style, and what its players' choices cost. */
  readonly critic: CriticStyle;
  /**
   * General MIDI program numbers (0 to 127) for export. Drums need none, and
   * the soloist's comes from its instrument, which is the player's choice.
   */
  readonly instruments: Readonly<Record<Exclude<PitchedSeat, "solo">, number>>;
  /** How the style sounds when the band is played from samples. */
  readonly sound: SoundStyle;
}

/**
 * The band's sound: which instrument pack plays each seat, and the mix. The
 * engine does not use it; it is here because it belongs to the style, and
 * whatever plays the band reads it.
 */
export interface SoundStyle {
  /**
   * The pack that plays each seat unless the user picks another. The soloist
   * has none: its pack is named after its instrument, which is the player's choice.
   */
  readonly packs: Readonly<Record<Exclude<Seat, "solo">, string>>;
  /**
   * Where a seat's part can be played on more than one instrument (a strummed
   * part on a steel-string guitar or a nylon-string one), the instruments the
   * player may choose from. The first is the style's own, the pack `packs`
   * names, listed so that it has a name to be chosen by. Left out for a seat,
   * there is nothing to choose. The notes are the same whichever plays them.
   */
  readonly choices?: Readonly<Partial<Record<Exclude<Seat, "solo">, readonly SeatChoice[]>>>;
  /**
   * How a seat's instrument is touched, against how loud it is heard: a number
   * added to each note's velocity to choose the recording that is played, while
   * the note keeps its own level. Under zero the player strikes more gently
   * than the band's dynamics say and is turned up: the softer recordings, which
   * on a plucked string are the rounder ones. Absent for a seat: as written.
   */
  readonly touch?: Readonly<Partial<Record<Exclude<Seat, "solo">, number>>>;
  readonly mix: MixStyle;
}

/** An instrument a seat's part can be played on. */
export interface SeatChoice {
  /** The pack's id. */
  readonly pack: string;
  /** The name the player chooses it by. */
  readonly name: string;
  /**
   * Decibels added to the seat's level in the mix while this instrument plays
   * it, so that the band is as loud on one as on another. Measured, like the
   * mix (`pnpm levels`). Left out: none.
   */
  readonly level?: number;
}

/**
 * The instrument that plays a seat in a take: the one the player chose
 * (`TakeOptions.instruments`), where the style offers it, and otherwise the
 * style's own.
 */
export function seatChoice(
  style: StylePack,
  seat: Exclude<Seat, "solo">,
  chosen: Readonly<Partial<Record<Exclude<Seat, "solo">, string>>> | undefined,
): SeatChoice {
  const own = style.sound.packs[seat];
  const offered = style.sound.choices?.[seat] ?? [];
  return (
    offered.find((choice) => choice.pack === chosen?.[seat]) ??
    offered.find((choice) => choice.pack === own) ?? { pack: own, name: own }
  );
}

export interface MixStyle {
  readonly seats: Readonly<Record<Seat, SeatMix>>;
  /** The one room every seat is heard in. */
  readonly room: {
    /** How long it rings, in seconds. */
    readonly seconds: number;
    /** Seconds before it answers; a short gap keeps the band in front of it. */
    readonly predelay: number;
    /** The reverb's level in dB. */
    readonly level: number;
    /** Cut what the room returns under this many Hz. None when absent. */
    readonly highpass?: number;
  };
  /** Gain in dB on the whole band before the limiter. */
  readonly master: number;
}

export interface SeatMix {
  /** Level in dB. Packs are levelled alike when they are made, so this is the balance. */
  readonly level: number;
  /** Left (-1) to right (1). Centre when absent. */
  readonly pan?: number;
  /** How much goes to the room, in dB under the seat's level. Absent for none. */
  readonly reverb?: number;
  /** Cut everything under this many Hz: the low end is the bass's and the kick's. */
  readonly highpass?: number;
  /**
   * Roll off what is over this many Hz: the instrument's tone control turned
   * down, as a bassist turns it for a round, dark note. Absent: wide open.
   */
  readonly lowpass?: number;
}

/**
 * A starting mix, before any ear has been on it, set by measuring each seat
 * alone in a rendered blues: the chords a few dB under the soloist, the bass
 * and drums about level with each other, a small room. Styles spread this and
 * change what differs.
 */
export const DEFAULT_MIX: MixStyle = {
  seats: {
    drums: { level: 0, reverb: -17 },
    bass: { level: 0, reverb: -24 },
    chords: { level: -6, reverb: -14, highpass: 90 },
    // About a decibel under the band it plays over, as `pnpm levels` reads them.
    solo: { level: 1.5, reverb: -12, highpass: 120 },
  },
  // The room's lows cut, so no seat's ring sits under the bass and the kick (by ear, 2026-11-24).
  room: { seconds: 1.2, predelay: 0.012, level: 0, highpass: 200 },
  // Rendered takes peaked within a decibel of full scale at 0; this leaves room.
  master: -1.5,
};

/** The arc the old band settled on by ear. Styles spread this and change what differs. */
export const DEFAULT_ARC: ArcStyle = {
  levels: [
    ["intro", 0.35],
    ["verse", 0.5],
    ["pre", 0.6],
    ["chorus", 0.75],
    ["hook", 0.75],
    ["refrain", 0.75],
    ["bridge", 0.6],
    ["solo", 0.65],
    ["break", 0.3],
    ["outro", 0.45],
    ["coda", 0.45],
    ["ending", 0.45],
    ["tag", 0.45],
  ],
  defaultLevel: 0.55,
  build: 0.06,
  passLift: { step: 0.03, cap: 0.09 },
  timed: {
    first: -0.03,
    climax: 0.19,
    settle: 0.12,
    breath: 0.04,
    lastFrom: 0.09,
    lastTo: 0.2,
    lean: 0.05,
  },
  head: 0,
  depth: 1,
  liftsCrossHigh: true,
};
