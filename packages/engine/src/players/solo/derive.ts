// The soloist's rhythms for a meter the style has not written, made from the
// ones it wrote (#2244; docs/decisions/meters.md, "every style in every meter:
// the design", section 3).
//
// Each level's rhythms are cut by the beat; the endings and the bar the top
// note is held in come to rest from the top; the pickups are counted back from
// the barline in whole pulses, one too long for the bar by its end. Each is
// asked what `validate.ts` asks of a written one, and one that fails is left
// out; a list left empty keeps the written one, whose front the line then
// takes (`spotsOf`). That is the one part of a made meter still played from
// four's bar (the census of #2343, every meter a chart can write): the endings
// in 1/4, 1/8, 2/8 and 3/8, and there the top note's bar too, in every style,
// and reggae's endings in 1/2, 2/4, 4/8 and 5/8 (either grouping); a level's
// rhythms are made in every meter. (A chart whose sections change meter cuts
// a rhythm short too, where a phrase runs into a shorter bar: that is the
// chart's doing and not a part left unmade.) How many notes a level asks for
// is left as written (#2346).

import type { Meter } from "../../chart/types.ts";
import { cells } from "../../perform/grid.ts";
import type { Cut, Symbols } from "../../style/cut.ts";
import { cutHead, cutLine, cutTail, partIn } from "../../style/cut.ts";
import type { Cell, Density, Pickup, SoloStyle, SoloTime } from "./style.ts";
import { endingProblems, pickupProblems, rhythmProblems } from "./validate.ts";

const SYMBOLS: Symbols = {
  strike: (symbol) => symbol === "x",
  hold: (symbol) => symbol === "-",
  rest: ".",
  held: "-",
};

/**
 * What the soloist has for a bar of a meter: the rhythms the style wrote for it, else the ones
 * made from what it wrote; nothing in 4/4, which is the style itself.
 */
export function soloTimeIn(solo: SoloStyle, meter: Meter): SoloTime | undefined {
  return partIn(solo, solo.meters, meter, (cut) => derived(solo, cut));
}

function derived(solo: SoloStyle, cut: Cut): SoloTime {
  const source = cut.source === "12/8" ? solo.meters?.["12/8"] : undefined;
  const written: SoloTime = source ?? {
    levels: solo.levels,
    endings: solo.endings,
    pickups: solo.habits.pickup.figures,
    peak: solo.arc.peak.ending,
  };
  const pulses = cut.pulses.map((pulse) => pulse.steps);
  const lastPulse = pulses.at(-1)!;

  const levels: Density[] = written.levels.map((level) => {
    const kept = level.cells
      .map((cell) => cutLine(cells(cell), cut, SYMBOLS).line.join(""))
      .filter((made) => rhythmProblems(made, level.name, cut.steps).length === 0);
    // The level's notes a bar stay as written: they are for a bar of four in every meter, and
    // the soloist's critic asks a bar of another length for as many as its length makes it
    // ("off-the-density"). Scaled here as well, a bar of 7/8 was asked for 77% of a bar of
    // four's and not seven eighths, and the line was thin (#2346).
    return { ...level, cells: kept.length > 0 ? [...new Set(kept)] : level.cells };
  });

  /** An ending, or the top note's bar, come to rest from the top; null where it does not fit the bar. */
  const rest = (cell: Cell): Cell | null => {
    const line = cutHead(cells(cell), cut, SYMBOLS);
    if (!line) return null;
    const made = line.join("");
    return endingProblems(made, "ending", cut.steps, lastPulse).length > 0 ? null : made;
  };
  const endings = [...new Set(written.endings.map(rest).filter((cell) => cell !== null))];
  const peak = rest(written.peak);

  // Pickups: so many pulses before the barline, each made as its pulse is. One too long for
  // the bar (more than half of it, or more beats than it has pulses) keeps its end, a beat
  // less at a time: what leads into the barline is the last of it, and a line with no pickup
  // to draw comes in cold after a bar of one long note (#2346).
  const pickups: Pickup[] = [];
  for (const figure of written.pickups) {
    const symbols = cells(figure.cell);
    for (let beats = Math.ceil(symbols.length / cut.cell); beats > 0; beats--) {
      const end = symbols.slice(Math.max(0, symbols.length - beats * cut.cell));
      if (!end.some(SYMBOLS.strike)) break;
      // The end of a figure does not open on a hold of the note cut off before it.
      const open = end.findIndex((symbol) => !SYMBOLS.hold(symbol));
      const laid = cutTail(end.fill(SYMBOLS.rest, 0, open), cut, SYMBOLS);
      const made = laid?.line.join("");
      if (made !== undefined && pickupProblems(made, "pickup", cut.steps, pulses).length === 0) {
        pickups.push({ ...figure, cell: made });
        break;
      }
    }
  }

  return {
    levels,
    endings: endings.length > 0 ? endings : written.endings,
    pickups,
    peak: peak ?? written.peak,
  };
}
