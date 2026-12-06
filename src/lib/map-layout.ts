/**
 * Where the map is actually visible between the nav card (top) and the bottom sheet, so the
 * camera centres "you are here" and the next stop in that area and the map controls sit in it.
 * Pure: the components measure the cards and pass the numbers in.
 */

/** From this width the nav card and the sheet float on the left, as a 400px column. */
export const WIDE_MIN = 900;
/** Width taken by that left column on wide screens (20px margin + 400px + 20px). */
export const WIDE_PANEL = 440;

export interface MapInsets {
  width: number;
  height: number;
  /** Bottom edge of the nav card (px from the top). */
  navBottom: number;
  /** Top edge of the bottom sheet, or its peek bar, where it rests (px from the top). */
  sheetTop: number;
}

export interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const isWide = (width: number): boolean => width >= WIDE_MIN;

/** The part of the screen where the map is not covered by the cards. */
export function visibleArea(i: MapInsets): Area {
  if (isWide(i.width)) return { left: WIDE_PANEL, top: 0, right: i.width, bottom: i.height };
  const top = Math.min(Math.max(0, i.navBottom), i.height);
  return { left: 0, top, right: i.width, bottom: Math.max(top, Math.min(i.height, i.sheetTop)) };
}

export function areaCentre(a: Area): { cx: number; cy: number } {
  return { cx: (a.left + a.right) / 2, cy: (a.top + a.bottom) / 2 };
}

/** Whether every point is inside the area, at least `margin` px from its edges. */
export function pointsInside(points: readonly { x: number; y: number }[], a: Area, margin = 0): boolean {
  return points.every((p) => p.x >= a.left + margin && p.x <= a.right - margin && p.y >= a.top + margin && p.y <= a.bottom - margin);
}

/** The zoom in, zoom out and locate buttons. */
export const CONTROL_SIZE = 44;
export const CONTROL_GAP = 8;
export const CONTROL_COUNT = 3;
/** Space kept between the controls and the cards. */
export const CONTROL_MARGIN = 12;

export interface ControlsPlacement {
  top: number;
  /** A column under the nav card; a row when the map area is too short; hidden when even that does not fit. */
  layout: "column" | "row" | "hidden";
}

/** The controls sit just under the nav card, on the right, without reaching under the sheet. */
export function controlsPlacement(i: MapInsets): ControlsPlacement {
  if (isWide(i.width)) return { top: 20, layout: "column" };
  const top = i.navBottom + CONTROL_MARGIN;
  const room = i.sheetTop - CONTROL_MARGIN - top;
  const column = CONTROL_COUNT * CONTROL_SIZE + (CONTROL_COUNT - 1) * CONTROL_GAP;
  if (room >= column) return { top, layout: "column" };
  if (room >= CONTROL_SIZE) return { top, layout: "row" };
  return { top, layout: "hidden" };
}

// ---------------------------------------------------------------------------
// Stop cards

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Pins this close to the right edge show their card on the left (as in the prototype). */
export const CARD_EDGE_ROOM = 200;
/** Space kept between a stop card and the map controls. */
export const CARD_CONTROLS_GAP = 6;

/** A stop card around its pin, in screen pixels: its gap from the pin, its size and height. */
export interface CardBox {
  /** Distance between the pin and the card's near edge (the same on either side) */
  gap: number;
  width: number;
  top: number;
  bottom: number;
}

function hitsControls(left: number, right: number, card: CardBox, controls: Rect): boolean {
  const g = CARD_CONTROLS_GAP;
  return left < controls.right + g && right > controls.left - g && card.top < controls.bottom + g && card.bottom > controls.top - g;
}

/**
 * Whether a stop's card goes on the left of its pin. Usually on the right, and on the left near
 * the right edge (as in the prototype). If the usual side would sit under the map controls
 * (+, −, locate) and the other side would not, the other side. `controls` is null while hidden.
 */
export function cardOnLeft(pinX: number, card: CardBox, viewportWidth: number, controls: Rect | null): boolean {
  const usualLeft = pinX > viewportWidth - CARD_EDGE_ROOM;
  if (!controls) return usualLeft;
  const onRight = hitsControls(pinX + card.gap, pinX + card.gap + card.width, card, controls);
  const onLeft = hitsControls(pinX - card.gap - card.width, pinX - card.gap, card, controls);
  if (usualLeft) return !(onLeft && !onRight);
  return onRight && !onLeft;
}
