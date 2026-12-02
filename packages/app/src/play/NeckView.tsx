// The neck on the play screen (#2378): the grip for the chord the band is playing, on the top
// four strings of a guitar, drawn as `scripts/neck-page.ts` draws it (the page he passed): the
// high E on top, the two low strings grey, the window shaded, a dot coloured by the note's job
// with its finger in it, a ring on a finger that stays, an × on a silent string in the grip, and
// the chord's root on a grey string as a hollow diamond (#2381): the bass's note, not played.

import type { ChartChord, FretWindow, Grip, NeckNote, NoteName } from "@ensemble/engine";
import { degreeName } from "@ensemble/engine";
import type { KeyboardEvent, ReactNode, PointerEvent as ReactPointerEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { NeckSays, NeckSettings } from "../settings.ts";
import { NECK_FRETS } from "../settings.ts";
import type { Reading } from "./ChordSymbol.tsx";
import { ChordSymbol } from "./ChordSymbol.tsx";
import type { GripBook, NeckMoment, Song } from "./neck.ts";
import { gripWords, job, kept, noteName, rootName } from "./neck.ts";

/** What the play screen hands the neck: its settings, and a grip sounded through the chord seat's pack. */
export interface NeckControl {
  readonly settings: NeckSettings;
  readonly change: (neck: NeckSettings) => void;
  readonly strum: (pitches: readonly number[]) => void;
}

interface Props {
  readonly control: NeckControl;
  readonly song: Song;
  readonly book: GripBook;
  /** Where the band is, while it plays; undefined when it is stopped. */
  readonly moment: NeckMoment | undefined;
  /** The change shown while stopped, and how to step. */
  readonly step: number;
  readonly setStep: (step: number) => void;
  readonly reading: Reading;
}

const SAYS: readonly { readonly says: NeckSays; readonly name: string }[] = [
  { says: "fingers", name: "Fingers" },
  { says: "degrees", name: "Degrees" },
  { says: "notes", name: "Notes" },
];

/** An upright phone, and any screen taller than it is wide: the board shows the window's frets. */
const ZOOM = "(orientation: portrait)";
/** A phone on its side: too little height for a board that can be read, so the neck is not shown there. */
export const NECK_NO_ROOM = "(max-height: 500px)";

export function useMedia(media: string): boolean {
  const [matches, setMatches] = useState(() => matchMedia(media).matches);
  useEffect(() => {
    const query = matchMedia(media);
    const changed = () => setMatches(query.matches);
    query.addEventListener("change", changed);
    return () => query.removeEventListener("change", changed);
  }, [media]);
  return matches;
}

export function NeckView({ control, song, book, moment, step, setStep, reading }: Props) {
  const { settings, change } = control;
  const zoom = useMedia(ZOOM);
  const playing = moment !== undefined;
  const count = book.steps.length;

  let grip: Grip | undefined;
  let ghost: Grip | undefined;
  /** The notes ringed: fingers that stay down across the change in view. */
  let rings: readonly NeckNote[] = [];
  if (moment) {
    grip = moment.now ? book.gripFor(moment.now) : undefined;
    const next = moment.soon && moment.next ? book.gripFor(moment.next) : undefined;
    ghost = next !== grip ? next : undefined;
    if (grip && ghost) rings = kept(grip, ghost);
  } else {
    grip = book.steps[step];
    rings = grip?.notes.filter((note) => note.held) ?? [];
  }
  const reach = useMemo(
    () => book.steps.flatMap((step) => [...step.notes.map((note) => note.fret), step.root.fret]),
    [book],
  );
  // A grip is one for every chord of its sound (C and C/E, G♭ and F♯): the name is the chord's own.
  const named = moment?.now ?? grip?.chord;
  const nextChord = moment ? moment.next : song.changes[(step + 1) % Math.max(1, count)]?.chord;

  return (
    <section className="neck" aria-label="The neck">
      <Board
        grip={grip}
        ghost={ghost}
        reach={reach}
        rings={rings}
        window={settings.window}
        says={settings.says}
        zoom={zoom}
        move={(window) => change({ ...settings, window })}
        strum={!playing && grip ? () => control.strum(grip.notes.map((n) => n.pitch)) : undefined}
      />
      <div className="neck-row">
        {!playing && (
          <button
            type="button"
            className="neck-step"
            aria-label="The chord before"
            disabled={count < 2}
            onClick={() => setStep((step - 1 + count) % count)}
          >
            ‹
          </button>
        )}
        <p className="neck-now" aria-live={playing ? undefined : "polite"}>
          {grip ? (
            <>
              <span className="neck-chord">
                <ChordSymbol chord={named as ChartChord} reading={reading} />
              </span>
              <span className="vh">{gripWords(grip, named)}</span>
            </>
          ) : (
            <span className="neck-chord quiet">{playing ? "No chord" : "No chords"}</span>
          )}
          <small className="neck-next">
            {playing ? (ghost ? "next " : "") : count > 0 ? `${step + 1} of ${count}, next ` : ""}
            {(playing ? ghost !== undefined : count > 1) && nextChord && (
              <ChordSymbol chord={nextChord} reading={reading} />
            )}
          </small>
        </p>
        {!playing && (
          <button
            type="button"
            className="neck-step"
            aria-label="The chord after"
            disabled={count < 2}
            onClick={() => setStep((step + 1) % count)}
          >
            ›
          </button>
        )}
        <fieldset className="neck-says" aria-label="The dots say">
          {SAYS.map(({ says, name }) => (
            <button
              key={says}
              type="button"
              className="neck-say"
              aria-pressed={settings.says === says}
              onClick={() => change({ ...settings, says })}
            >
              {name}
            </button>
          ))}
        </fieldset>
      </div>
    </section>
  );
}

// The board's measures, in its own units: the SVG is scaled to the width it is given.
const FRET = 40;
const LEFT = 26;
/**
 * The space between strings, a dot's radius, the room over the high E for a ring round a dot
 * on it, and under the low E for the root's mark on it and then the frets' numbers. Zoomed to
 * the window on an upright phone the strings are further apart and the dots larger, as the
 * board is narrow.
 */
const SHAPES = {
  whole: { string: 24, dot: 10.5, top: 20, numbers: 26, bottom: 33 },
  zoom: { string: 29, dot: 13, top: 20, numbers: 29, bottom: 36 },
} as const;
const INLAYS = [3, 5, 7, 9, 12, 15];
/** How far a press must move, in pixels, before it is a drag of the window and not a tap. */
const DRAG_PX = 6;

interface BoardProps {
  readonly grip: Grip | undefined;
  readonly ghost: Grip | undefined;
  readonly rings: readonly NeckNote[];
  /** Every fret the song's grips and their roots' marks are on, with the hand in this window. */
  readonly reach: readonly number[];
  readonly window: FretWindow;
  readonly says: NeckSays;
  readonly zoom: boolean;
  readonly move: (window: FretWindow) => void;
  /** Sound the grip: given only while the band is stopped. */
  readonly strum: (() => void) | undefined;
}

const clampLow = (low: number): number =>
  Math.min(NECK_FRETS.high - NECK_FRETS.width + 1, Math.max(NECK_FRETS.low, low));
const windowAt = (low: number): FretWindow => [low, low + NECK_FRETS.width - 1];

function label(note: NeckNote, grip: Grip, says: NeckSays): string {
  if (says === "degrees") return degreeName(note);
  if (says === "notes") return noteName(note, grip.chord.root);
  return String(note.finger);
}

/** What the root's mark says: nothing with the fingers (it is not fingered), "R", or its name. */
function rootLabel(root: NoteName, says: NeckSays): string {
  if (says === "degrees") return "R";
  if (says === "notes") return rootName(root);
  return "";
}

/** A diamond about a point, as wide and tall as a dot. */
const diamond = (cx: number, cy: number, r: number): string =>
  `M${cx} ${cy - r}L${cx + r} ${cy}L${cx} ${cy + r}L${cx - r} ${cy}Z`;

function Board({ grip, ghost, rings, reach, window, says, zoom, move, strum }: BoardProps) {
  const svg = useRef<SVGSVGElement>(null);
  /** The window's low fret while it is dragged; undefined at rest. */
  const [dragged, setDragged] = useState<number>();
  /** A press on the board: where it began on the screen, the window then, and where a drag has it now. */
  const press = useRef<{
    x: number;
    /** Pixels to one of the board's units when it was pressed. */
    scale: number;
    low: number;
    to: number;
    inWindow: boolean;
    moved: boolean;
  }>(undefined);
  const low = dragged ?? window[0];
  const shape = SHAPES[zoom ? "zoom" : "whole"];
  const { string: STRING, dot: DOT, top: TOP } = shape;

  // The whole neck on a wide screen; on a phone or an upright screen, the window and a fret
  // either side, and every fret past those that a grip of the song or its root's mark is on: by
  // the whole song and not the grip in view, so the board keeps one size while the band plays.
  // (A chord the song does not write, the band's last where it resolves, may still widen it.)
  const frets = [
    ...reach,
    ...[...(grip?.notes ?? []), ...(ghost?.notes ?? [])].map((note) => note.fret),
    ...[grip?.root, ghost?.root].flatMap((root) => (root ? [root.fret] : [])),
  ];
  // The window as it is dragged, so it stays in view while it moves.
  const from = zoom ? Math.max(NECK_FRETS.low, Math.min(low - 1, ...frets)) : 1;
  const to = zoom
    ? Math.min(NECK_FRETS.high, Math.max(low + NECK_FRETS.width, ...frets))
    : NECK_FRETS.high;
  const span = to - from + 1;
  const width = LEFT + span * FRET + 8;
  const height = TOP + 5 * STRING + shape.bottom;
  const x = (fret: number) => LEFT + (fret - from) * FRET + FRET / 2;
  /** Strings as the engine counts them, 0 the low E: the high E is drawn on top. */
  const y = (string: number) => TOP + (5 - string) * STRING;

  /**
   * The board on the screen: where its own zero is, and how many pixels one of its units takes.
   * Asked of the drawing, not of its box: a board held to a height is drawn smaller than its
   * box and centred in it.
   */
  const drawn = (): { readonly left: number; readonly scale: number } => {
    const matrix = svg.current?.getScreenCTM();
    return matrix && matrix.a > 0 ? { left: matrix.e, scale: matrix.a } : { left: 0, scale: 1 };
  };
  const down = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    const { left: zero, scale } = drawn();
    const at = (event.clientX - zero) / scale;
    const left = LEFT + (window[0] - from) * FRET;
    press.current = {
      x: event.clientX,
      scale,
      low: window[0],
      to: window[0],
      inWindow: at >= left && at <= left + NECK_FRETS.width * FRET,
      moved: false,
    };
    try {
      svg.current!.setPointerCapture(event.pointerId);
    } catch {
      // A pointer the browser no longer has: the press is followed without it.
    }
  };
  const drag = (event: ReactPointerEvent<SVGSVGElement>) => {
    const p = press.current;
    if (!p?.inWindow) return;
    const dx = event.clientX - p.x;
    if (!p.moved && Math.abs(dx) < DRAG_PX) return;
    p.moved = true;
    // By the board as it was pressed: a zoomed board shows more frets as its window is dragged
    // off the grip, and read as it is then drawn the same travel would count for more frets.
    // Kept on the press as well as drawn: a release in the same frame reads it from there.
    p.to = clampLow(p.low + Math.round(dx / p.scale / FRET));
    setDragged(p.to);
  };
  const up = () => {
    const p = press.current;
    press.current = undefined;
    if (p?.moved) {
      // The grips are voiced again where the window comes to rest.
      if (p.to !== window[0]) move(windowAt(p.to));
      setDragged(undefined);
    } else if (p) strum?.();
  };
  const cancel = () => {
    press.current = undefined;
    setDragged(undefined);
  };
  const key = (event: KeyboardEvent<SVGRectElement>) => {
    const by: Record<string, number> = {
      ArrowLeft: -1,
      ArrowDown: -1,
      ArrowRight: 1,
      ArrowUp: 1,
      PageDown: -3,
      PageUp: 3,
    };
    let next: number | undefined;
    if (event.key in by) next = clampLow(window[0] + by[event.key]!);
    else if (event.key === "Home") next = NECK_FRETS.low;
    else if (event.key === "End") next = clampLow(NECK_FRETS.high);
    if (next === undefined) return;
    // Taken here: the arrows step through the chords everywhere else.
    event.preventDefault();
    if (next !== window[0]) move(windowAt(next));
  };

  const parts: ReactNode[] = [];
  // The window first, under everything: the shaded frets the hand stays in, and its handle.
  const windowLeft = LEFT + (low - from) * FRET;
  parts.push(
    <rect
      key="window"
      className="neck-window"
      x={windowLeft}
      y={TOP - DOT - 1.5}
      width={NECK_FRETS.width * FRET}
      height={5 * STRING + 2 * DOT + 3}
      rx={5}
      tabIndex={0}
      role="slider"
      aria-label="Where the hand stays"
      aria-valuemin={NECK_FRETS.low}
      aria-valuemax={NECK_FRETS.high - NECK_FRETS.width + 1}
      aria-valuenow={low}
      aria-valuetext={`frets ${low} to ${low + NECK_FRETS.width - 1}`}
      onKeyDown={key}
    />,
  );
  for (let fret = from; fret <= to + 1; fret++) {
    const at = LEFT + (fret - from) * FRET;
    parts.push(
      <line
        key={`f${fret}`}
        className={fret === 1 ? "neck-nut" : "neck-fret"}
        x1={at}
        y1={TOP}
        x2={at}
        y2={TOP + 5 * STRING}
      />,
    );
  }
  for (let string = 0; string < 6; string++) {
    parts.push(
      <line
        key={`s${string}`}
        className={string < 2 ? "neck-string low" : "neck-string"}
        x1={LEFT}
        y1={y(string)}
        x2={LEFT + span * FRET}
        y2={y(string)}
      />,
    );
  }
  // Under the strings, the frets' numbers: zoomed, every one; on the whole neck the inlays'
  // (bold) and the window's ends.
  for (let fret = from; fret <= to; fret++) {
    const inlay = INLAYS.includes(fret);
    const end = fret === low || fret === low + NECK_FRETS.width - 1;
    if (!zoom && !inlay && !end) continue;
    parts.push(
      <text
        key={`n${fret}`}
        className={inlay ? "neck-number inlay" : "neck-number"}
        x={x(fret)}
        y={TOP + 5 * STRING + shape.numbers}
      >
        {fret}
      </text>,
    );
  }
  if (grip) {
    // A string inside the grip that is not played is silent under the first finger.
    const played = grip.notes.map((note) => note.string);
    for (let string = played[0]!; string <= played.at(-1)!; string++) {
      if (!played.includes(string)) {
        parts.push(
          <text key={`x${string}`} className="neck-silent" x={LEFT - 12} y={y(string)}>
            ×
          </text>,
        );
      }
    }
  }
  // The roots on the low strings: the bass's notes, not played. The next grip's, coming, as a
  // ghost where it is somewhere else; then the sounding grip's.
  const roots = [
    ...(ghost &&
    !(grip && grip.root.string === ghost.root.string && grip.root.fret === ghost.root.fret)
      ? [{ of: ghost, ghost: true }]
      : []),
    ...(grip ? [{ of: grip, ghost: false }] : []),
  ];
  for (const { of, ghost: coming } of roots) {
    const cx = x(of.root.fret);
    const cy = y(of.root.string);
    parts.push(
      <g key={coming ? "rg" : "r"} className={`neck-root${coming ? " ghost" : ""}`}>
        <path d={diamond(cx, cy, DOT)} />
        <text className="neck-label" x={cx} y={cy}>
          {rootLabel(of.chord.root, says)}
        </text>
      </g>,
    );
  }
  // The next grip, where it is coming: a ghost of each note that is not already held down.
  for (const note of ghost?.notes ?? []) {
    if (grip?.notes.some((n) => n.string === note.string && n.fret === note.fret)) continue;
    parts.push(
      <g key={`g${note.string}`} className={`neck-ghost ${job(note)}`}>
        <circle cx={x(note.fret)} cy={y(note.string)} r={DOT} />
        <text className="neck-label" x={x(note.fret)} y={y(note.string)}>
          {label(note, ghost!, says)}
        </text>
      </g>,
    );
  }
  for (const note of grip?.notes ?? []) {
    const ringed = rings.includes(note);
    parts.push(
      <g key={`d${note.string}`} className={`neck-dot ${job(note)}`}>
        {ringed && (
          <circle className="neck-held" cx={x(note.fret)} cy={y(note.string)} r={DOT + 4} />
        )}
        <circle cx={x(note.fret)} cy={y(note.string)} r={DOT} />
        <text className="neck-label" x={x(note.fret)} y={y(note.string)}>
          {label(note, grip!, says)}
        </text>
      </g>,
    );
  }

  return (
    <svg
      ref={svg}
      className={`neck-board${zoom ? " zoom" : ""}${strum ? " hears" : ""}${dragged !== undefined ? " dragging" : ""}`}
      viewBox={`0 0 ${width} ${height}`}
      onPointerDown={down}
      onPointerMove={drag}
      onPointerUp={up}
      onPointerCancel={cancel}
    >
      <title>{`${grip ? gripWords(grip) : "No chord"}${strum ? ". Tap to hear it." : ""}`}</title>
      {parts}
    </svg>
  );
}
