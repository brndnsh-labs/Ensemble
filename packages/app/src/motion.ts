// How the app moves: a thing pressed tilts toward the finger; a screen's pieces
// arrive one after another, the inks printed and the rest feathered in, the
// whole turned in from the side it came from; the thing pressed becomes the
// heading where it leads; the dock's ink is printed when the band starts.
//
// A thing asks for its moves by name, in its markup: `data-move="tilt print"`,
// one word or several. This file finds them as `[data-move~="tilt"]` and names
// no screen's classes, so a new thing moves by asking, and a thing that should
// hold still (Play and the players in the editing mode's dock) does not ask.
//
//   tilt     Leans toward the finger where it is pressed, and springs back as it
//            is let go. Asked by the tiles, the poster and its bills, the play
//            buttons, Play, a player, a sheet's options and lines, and the
//            dock's strip on the way home.
//   print    A field of a style's ink, pressed onto the paper as its screen
//            arrives: from a hair oversize and half strength. Asked by the
//            poster, the bills, the tiles and a style's head (and the strip on
//            the way home).
//   feather  Comes in from the right as its screen arrives or its sheet opens,
//            a line after another. Asked by a list's rows, a chart's lines and
//            section names and the sentence under its title, and a sheet's
//            options, lines and tempo controls. A thing printed is not also
//            feathered.
//   lead     Words that lead to another screen, inside the link that does:
//            pressed, they fly to become the heading there (the continuum),
//            and the heading flies back to them on the way back. Asked by a
//            tile's name, a row's title and the poster's title.
//   heading  A screen's own name, where a lead lands: a chart's title, a
//            style's name on its page.
//   plays    Not a move: a button that opens its screen with the band
//            starting. A press on it never flies, so the band is not held
//            back a frame. Asked by a row's and the poster's play buttons.
//
// Only the pieces in view are staged, so a long screen moves no more than a
// short one (each piece is measured, once). A screen's turn starts as it is
// drawn; its pieces are staged at the end of the task that drew it (still
// before its first frame), so a screen that measures itself and is drawn again
// in that task (a chart sets its type to the room it has) is staged where its
// pieces will stay.
//
// Two moves are not asked in markup: a screen's turn (its root, by `arrived`)
// and the dock's flood (`flood`, at the press of Play). A sheet staggers in what
// asks to feather as it opens (`stageSheet`, from `Sheet`), unless its owner
// says the band is playing. A sheet's rise and the marks drawn under a choice
// are the stylesheet's own keyframes.
//
// Every motion is the browser's own animation of `transform` and `opacity`
// only, started in the press's own task or before the screen's first frame.
// Nothing waits on one, and the next press cuts it short. Nothing moves where
// the device asks for less movement (`still`, asked by the lamps and the
// chart's page too). The times, distances and eases are the stylesheet's
// tokens (`--move-*` at the top of `style.css`), read once.

import { flushSync } from "react-dom";
import type { Route } from "./address.ts";
import { onArrival, routeOf } from "./address.ts";

const less = matchMedia("(prefers-reduced-motion: reduce)");

/**
 * The device asks for less movement. Asked at the moment a motion would start,
 * so a change of the device's setting holds at once.
 */
export const still = (): boolean => less.matches;

let tokens: Record<string, string> | undefined;

/** A `--move-*` token of the stylesheet, as it is written there. */
function read(name: string): string {
  if (!tokens) {
    tokens = {};
    const root = getComputedStyle(document.documentElement);
    for (const each of [
      "press-back",
      "feather",
      "feather-step",
      "feather-in",
      "print",
      "turn",
      "turn-in",
      "ease-out",
      "ease-back",
      "ease-ink",
    ])
      tokens[each] = root.getPropertyValue(`--move-${each}`).trim();
  }
  return tokens[name] ?? "";
}

/**
 * A time or a distance, as a number of milliseconds or pixels. A time may be said in seconds:
 * the stylesheet as built says `.15s` where the one written says `150ms`.
 */
const token = (name: string): number => {
  const said = read(name);
  const number = Number.parseFloat(said) || 0;
  return /[\d.]s$/.test(said) ? Math.round(number * 1000) : number;
};

/** An ease (`--move-ease-*`), for the browser's own animations. */
const ease = (name: "out" | "back" | "ink"): string => read(`ease-${name}`) || "linear";

/** The things that ask for a move. */
const asking = (move: string): string => `[data-move~="${move}"]`;

// ── Tilt on press ───────────────────────────────────────────────────────────

let tilted: { readonly element: HTMLElement; readonly transform: string } | undefined;

function release(): void {
  if (!tilted) return;
  const { element, transform } = tilted;
  tilted = undefined;
  element.style.transform = "";
  // A spring back, a hair past level and home, rather than a fade.
  element.animate(
    [{ transform }, { transform: "scale(1.004)", offset: 0.7 }, { transform: "none" }],
    { duration: token("press-back"), easing: ease("back") },
  );
}

function tilt(event: PointerEvent): void {
  if (still() || event.button !== 0 || !(event.target instanceof Element)) return;
  const element = event.target.closest<HTMLElement>(asking("tilt"));
  if (!element || (element as HTMLButtonElement).disabled) return;
  release();
  // Pressed while it is still arriving: put down where it is going, so the tilt is what shows.
  for (const running of element.getAnimations({ subtree: true })) running.finish();
  const box = element.getBoundingClientRect();
  const size = Math.max(box.width, box.height);
  // Where it was pressed, from -1 to 1 across and down; the side pressed goes in.
  const across = Math.max(-1, Math.min(1, ((event.clientX - box.left) / box.width) * 2 - 1));
  const down = Math.max(-1, Math.min(1, ((event.clientY - box.top) / box.height) * 2 - 1));
  // A small thing tilts further than a large one, so that both are seen to.
  const most = Math.max(4, Math.min(10, 900 / size));
  const centred = 1 - Math.max(Math.abs(across), Math.abs(down));
  const scale = 0.985 - 0.015 * centred;
  const transform = `perspective(${Math.round(Math.max(300, size * 3))}px) rotateX(${(-down * most).toFixed(2)}deg) rotateY(${(across * most).toFixed(2)}deg) scale(${scale.toFixed(3)})`;
  // Written in the press's own task, with no transition: the frame of the press shows it.
  element.style.transform = transform;
  tilted = { element, transform };
}

// ── Arriving on a screen: printed, feathered, turned ────────────────────────

/** A field of a style's ink, printed rather than feathered. */
const INK = asking("print");
/** The pieces a screen's arrival or a sheet stages. */
const PIECES = `${INK}, ${asking("feather")}`;

/** Lines staged one after another at most: past the fifth, the rest come with the fifth. */
const LINES = 5;

/** How faint a piece is at the start of its arrival, or a field of ink as it is printed: enough to read from the first frame. */
const ARRIVING_FROM = 0.5;

/** A box that is on the screen, at least in part. */
const shown = (box: DOMRect): boolean =>
  box.height > 0 &&
  box.bottom > 0 &&
  box.top < innerHeight &&
  box.right > 0 &&
  box.left < innerWidth;

const inView = (element: Element): boolean => shown(element.getBoundingClientRect());

/**
 * The pieces in view, one line after another: pieces at the same height come
 * together. A short move from the right with a little fade, all in by about
 * 200 ms; the pieces are where they will be, legible and pressable, from the
 * first frame.
 */
function feather(root: ParentNode, selector: string, skip = ""): void {
  // Each piece measured once, a long chart's lines among them.
  const pieces = [...root.querySelectorAll<HTMLElement>(selector)]
    .filter((piece) => !(skip && piece.matches(skip)))
    .map((piece) => ({ piece, box: piece.getBoundingClientRect() }))
    .filter(({ box }) => shown(box));
  const heights = pieces.map(({ box }) => Math.round(box.top / 8));
  const lines = [...new Set(heights)].sort((a, b) => a - b);
  pieces.forEach(({ piece }, at) => {
    const line = lines.indexOf(heights[at] ?? 0);
    piece.animate(
      [
        { transform: `translateX(${token("feather-in")}px)`, opacity: ARRIVING_FROM },
        { transform: "none", opacity: 1 },
      ],
      {
        duration: token("feather"),
        delay: Math.min(line, LINES - 1) * token("feather-step"),
        easing: ease("out"),
        fill: "backwards",
      },
    );
  });
}

/** Ink pressed onto the paper: from a hair oversize to size, as it comes up to full. */
function print(elements: Iterable<HTMLElement>, over: number): void {
  for (const element of elements)
    element.animate(
      [
        { transform: `scale(${over})`, opacity: ARRIVING_FROM },
        { transform: "none", opacity: 1 },
      ],
      { duration: token("print"), easing: ease("ink") },
    );
}

/** Which screen an address is, for arriving: none for a search being typed, which is not arrived at. */
export function screenOf(
  route: Route,
): { readonly key: string; readonly depth: number } | undefined {
  switch (route.screen) {
    case "home":
      return { key: "home", depth: 0 };
    case "library":
      return route.find.trim() === "" ? { key: `library:${route.show}`, depth: 1 } : undefined;
    case "chart":
    case "edit":
      // Playing and editing a chart are one screen.
      return { key: `chart:${route.id}`, depth: 2 };
    case "take":
      return { key: `take:${route.id}`, depth: 2 };
    default:
      return { key: route.screen, depth: 1 };
  }
}

/**
 * A screen arrived at, before its first frame: its content turned in from the
 * right going forward and from the left going back, with nothing leaving, and
 * its pieces in view printed or feathered. Not into the editing mode, where the
 * keyboard may be coming up and the frame holds still for it. The pieces are
 * found at the end of the task that drew the screen: a screen drawn again in it,
 * to fit the room it found, is staged as it will stay.
 */
export function arrived(root: HTMLElement, route: Route, back: boolean | undefined): void {
  if (still() || route.screen === "edit") return;
  if (back !== undefined)
    root.animate(
      [{ transform: `translateX(${back ? -token("turn-in") : token("turn-in")}px)` }, {}],
      { duration: token("turn"), easing: ease("out") },
    );
  queueMicrotask(() => {
    if (!root.isConnected) return;
    print([...root.querySelectorAll<HTMLElement>(INK)].filter(inView), 1.03);
    feather(root, PIECES, INK);
  });
}

/** A sheet's options, as it opens. Its owner does not ask while the band plays over the chart. */
export function stageSheet(sheet: HTMLElement): void {
  if (still()) return;
  feather(sheet, asking("feather"));
}

/** The dock's flood of the style's ink, printed from the press of Play. */
export function flood(field: HTMLElement): void {
  if (!still()) print([field], 1.02);
}

// ── Continuum ───────────────────────────────────────────────────────────────

/** What a press last landed on: the thing that becomes the next screen's name, if it leads there. */
let pressed: Element | null = null;

/** The link a lead's words are in. */
const linkOf = (lead: Element): HTMLAnchorElement | null => lead.closest("a[href]");

/**
 * The words that lead to an address, in view: a tile's name, a row's title, the
 * poster's title. A screen may list a chart twice: the lead beside the press
 * (its link's own box holds what was pressed) comes first.
 */
function linkTo(address: string): HTMLElement | undefined {
  const want = address.replace(/^#\/edit\//, "#/chart/");
  const leads = [...document.querySelectorAll<HTMLElement>(asking("lead"))];
  const beside = leads.filter((lead) => pressed && linkOf(lead)?.parentElement?.contains(pressed));
  return [...beside, ...leads].find((lead) => {
    const link = linkOf(lead);
    return link?.getAttribute("href") === want && inView(link);
  });
}

/** The screen's own name: a chart's title, or a style's poster name. */
function headingOf(): HTMLElement | undefined {
  const heading = document.querySelector<HTMLElement>(asking("heading"));
  return heading && inView(heading) ? heading : undefined;
}

/** The flight under way, and how to show its screen at once if a press comes before the browser has. */
let running: { readonly transition: ViewTransition; readonly reveal: () => void } | undefined;

/**
 * A press while a flight is under way: it ends where it is, and the press is
 * answered at once. Before the browser has captured the screen being left,
 * the screen arrived at is shown in the press's own task, not after the capture.
 */
function cut(): void {
  if (!running) return;
  const { transition, reveal } = running;
  transition.skipTransition();
  reveal();
}

/**
 * The thing pressed becomes the heading where it leads, and back again, by
 * the browser's same-document view transition. Only the pair moves: the rest
 * of the page is not captured, so it changes at once, under the pair, and
 * stays pressable. Where the browser has no view transitions, or no pair is
 * in view, the screen simply changes.
 */
function continuum(from: string, to: string, show: () => void): boolean {
  if (running) {
    cut();
    return false;
  }
  if (still() || typeof document.startViewTransition !== "function") return false;
  // A play button starts the band as its screen opens: that is not held back a frame for a flight.
  if (pressed?.closest(asking("plays"))) return false;
  const [fromRoute, toRoute] = [routeOf(from), routeOf(to)];
  // Into or out of the editing mode the keyboard has the screen.
  if (fromRoute.screen === "edit" || toRoute.screen === "edit") return false;
  const [fromScreen, toScreen] = [screenOf(fromRoute), screenOf(toRoute)];
  if (!fromScreen || !toScreen || fromScreen.key === toScreen.key) return false;
  // Going to where a link on this screen leads: its words become the heading there.
  // Otherwise, leaving a screen whose heading a link on the next one leads back to.
  const forward = linkTo(to);
  const old = forward ?? headingOf();
  if (!old) return false;
  const root = document.documentElement;
  root.classList.add("continuum");
  old.style.viewTransitionName = "continuum";
  let shown = false;
  const reveal = () => {
    if (shown) return;
    shown = true;
    old.style.viewTransitionName = "";
    flushSync(show);
  };
  let landing: HTMLElement | undefined;
  const transition = document.startViewTransition(() => {
    if (shown) return;
    reveal();
    landing = forward ? headingOf() : linkTo(from);
    if (!landing) {
      transition.skipTransition();
      return;
    }
    landing.style.viewTransitionName = "continuum";
    // What it lands in is not also staged: it is already moving.
    // (After the arrival has staged its pieces, which it does at the end of this task.)
    const flying = landing;
    queueMicrotask(() => {
      for (const piece of [flying, flying.closest<HTMLElement>(PIECES)])
        for (const animation of piece?.getAnimations() ?? []) animation.cancel();
    });
  });
  running = { transition, reveal };
  const done = () => {
    old.style.viewTransitionName = "";
    if (landing) landing.style.viewTransitionName = "";
    root.classList.remove("continuum");
    if (running?.transition === transition) running = undefined;
  };
  transition.finished.then(done, done);
  transition.ready.catch(() => {});
  transition.updateCallbackDone.catch(() => {});
  return true;
}

// ── Installed once ──────────────────────────────────────────────────────────

export function installMotion(): void {
  document.addEventListener(
    "pointerdown",
    (event) => {
      pressed = event.target instanceof Element ? event.target : null;
      cut();
      tilt(event);
    },
    { capture: true, passive: true },
  );
  // A key pressed acts on what has the focus.
  document.addEventListener(
    "keydown",
    () => {
      pressed = document.activeElement;
      cut();
    },
    { capture: true, passive: true },
  );
  for (const type of ["pointerup", "pointercancel"] as const)
    document.addEventListener(type, release, { capture: true, passive: true });
  addEventListener("blur", release);
  onArrival(continuum);
}
