// What the app remembers between visits: how the player likes to read a chart
// and set up a band, and what they changed for each chart. Kept in the
// browser; nothing here is worth losing sleep over if it is cleared.

import type { FretWindow, Seat } from "@ensemble/engine";
import { NECK_WINDOW } from "@ensemble/engine";
import type { Reading } from "./play/ChordSymbol.tsx";

export interface ChartChoices {
  readonly style?: string;
  /** A key as it is typed in a chart: `Bb`, `F#m`. */
  readonly key?: string;
  readonly tempo?: number;
  /**
   * The meter it is played in, as a chart writes it (`12/8`, `7/8 (3+2+2)`), where it is not the chart's own.
   * One the chart no longer fits (it was edited) is passed over: the chart plays in its own.
   */
  readonly meter?: string;
  /**
   * Played as a song, once through, in place of a jam of the length chosen
   * for every chart. Unset: a song when the chart's arrangement fits it.
   */
  readonly song?: boolean;
  /**
   * The soloist's instrument, where the player has chosen one for this chart.
   * Unset: the style's own (a lead guitar in rock, an alto in the blues).
   */
  readonly soloInstrument?: string;
  /**
   * The instrument a seat is played on, by its pack, where the style offers
   * more than one and the player has chosen for this chart. Unset: the style's own.
   */
  readonly instruments?: Readonly<Partial<Record<Exclude<Seat, "solo">, string>>>;
}

export interface Settings {
  readonly reading: Reading;
  /** Minutes, or null to go round until stopped. */
  readonly minutes: number | null;
  readonly band: Readonly<Record<Seat, boolean>>;
  /**
   * How busy the soloist is, 0 the sparsest to 1 the busiest, 0.5 the style's
   * own. The player's taste, so one for every chart, as the band is.
   */
  readonly soloDensity: number;
  /** In a jam, the soloist has the lead from the first time round, not after the band has played the form once. */
  readonly soloFromTop: boolean;
  /**
   * In a jam, the tempo breathes with the band: a touch quicker as it builds, easing as it
   * settles. Off unless chosen: the tempo set, in every bar, is what someone practises to.
   */
  readonly breathe: boolean;
  readonly charts: Readonly<Record<string, ChartChoices>>;
  /** The neck on the play screen (#2378): one guitar, so one for every chart. */
  readonly neck: NeckSettings;
}

/** What the dots on the neck say: the finger, the note's degree in the chord, or its name. */
export type NeckSays = "fingers" | "degrees" | "notes";

export interface NeckSettings {
  /** The neck is showing in place of the whole chart. */
  readonly shown: boolean;
  /** The frets the hand stays in: six, inside 1 to 15. */
  readonly window: FretWindow;
  readonly says: NeckSays;
}

/** The lowest and highest fret the window may reach, and its width. */
export const NECK_FRETS = { low: 1, high: 15, width: 6 } as const;

const NECK_DEFAULTS: NeckSettings = { shown: false, window: NECK_WINDOW, says: "fingers" };

/** A window as it may be kept: two whole frets, six wide, inside 1 to 15. Anything else is no window. */
export function isWindow(value: unknown): value is FretWindow {
  if (!Array.isArray(value) || value.length !== 2) return false;
  const [low, high] = value as unknown[];
  return (
    Number.isInteger(low) &&
    Number.isInteger(high) &&
    (low as number) >= NECK_FRETS.low &&
    (high as number) <= NECK_FRETS.high &&
    (high as number) - (low as number) === NECK_FRETS.width - 1
  );
}

/** The neck's settings as kept, each part read alone: a part missing or not one takes its default. */
function neckOf(stored: unknown): NeckSettings {
  if (typeof stored !== "object" || stored === null) return NECK_DEFAULTS;
  const { shown, window, says } = stored as Record<string, unknown>;
  return {
    shown: shown === true,
    window: isWindow(window) ? [window[0], window[1]] : NECK_DEFAULTS.window,
    says: says === "degrees" || says === "notes" ? says : "fingers",
  };
}

const KEY = "ensemble.settings.1";

const DEFAULTS: Settings = {
  reading: "names",
  minutes: 3,
  // The soloist sits out until asked: someone practising wants the band.
  band: { drums: true, bass: true, chords: true, solo: false },
  soloDensity: 0.5,
  soloFromTop: false,
  breathe: false,
  charts: {},
  neck: NECK_DEFAULTS,
};

export function loadSettings(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>;
    // Settings kept before a setting existed lack it, and take its default.
    const density = stored.soloDensity;
    return {
      ...DEFAULTS,
      ...stored,
      band: { ...DEFAULTS.band, ...stored.band },
      soloDensity:
        typeof density === "number" && density >= 0 && density <= 1
          ? density
          : DEFAULTS.soloDensity,
      soloFromTop: stored.soloFromTop === true,
      breathe: stored.breathe === true,
      neck: neckOf(stored.neck),
    };
  } catch {
    return DEFAULTS;
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Private browsing, or a full disk: the choice lasts for this visit only.
  }
}
