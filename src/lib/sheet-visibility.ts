/**
 * When the bottom sheet (phones) gets out of the map's way.
 *
 * As soon as the user drags, pinches or wheels the map, the sheet slides down to a slim peek
 * bar; it comes back SHEET_RETURN_MS after the map stops moving, or at once when the peek bar
 * is tapped or swiped up. Dragging the sheet down by its handle puts it away until the user
 * brings it back (the map's movement does not bring it back then). It never hides while an
 * event popup or the reminder dialog is open, and wide screens keep their floating panel.
 *
 * Pure: the component feeds in events with a timestamp and schedules one timer from
 * sheetReturnDelay().
 */

/** How long after the map stops moving the sheet comes back. */
export const SHEET_RETURN_MS = 2000;
/** A pointer that moves less than this (px) is a tap, not a drag of the map. */
export const MAP_DRAG_THRESHOLD_PX = 6;
/** Dragging the sheet's handle down further than this (px) puts the sheet away. */
export const HANDLE_HIDE_PX = 56;
/** ...or a quicker flick down (px per ms) of at least HANDLE_FLICK_MIN_PX. */
export const HANDLE_FLICK_SPEED = 0.45;
export const HANDLE_FLICK_MIN_PX = 12;
/** Swiping the peek bar up by more than this (px) brings the sheet back. */
export const PEEK_SWIPE_PX = 20;

export interface SheetState {
  hidden: boolean;
  /** Who hid it: the map moving (comes back on its own) or the user, by the handle (stays away). */
  by: "map" | "user" | null;
  /** A drag or pinch of the map is in progress. */
  moving: boolean;
  /** When a sheet hidden by the map comes back (same clock as the events); null while moving. */
  returnAt: number | null;
}

export type SheetEvent =
  /** A drag or pinch of the map has started (past the tap threshold). */
  | { type: "mapMoveStart" }
  /** The last finger or mouse button is up. */
  | { type: "mapMoveEnd"; at: number }
  /** One wheel step: starts and ends at once. */
  | { type: "mapWheel"; at: number }
  /** The scheduled return timer fired. */
  | { type: "timer"; at: number }
  /** The peek bar was tapped or swiped up, or the handle dragged back up. */
  | { type: "show" }
  /** The handle was tapped or dragged down. */
  | { type: "hide" };

export interface SheetEnv {
  /** An event popup or the reminder dialog is open. */
  blocked: boolean;
  /** 900px and wider: the floating panel, which never hides. */
  wide: boolean;
}

export const SHEET_SHOWN: SheetState = { hidden: false, by: null, moving: false, returnAt: null };

export function nextSheetState(state: SheetState, event: SheetEvent, env: SheetEnv): SheetState {
  if (env.wide) return SHEET_SHOWN;
  switch (event.type) {
    case "mapMoveStart":
      if (env.blocked) return { ...state, moving: true };
      if (state.by === "user") return { ...state, moving: true };
      return { hidden: true, by: "map", moving: true, returnAt: null };
    case "mapMoveEnd":
      return { ...state, moving: false, returnAt: state.by === "map" ? event.at + SHEET_RETURN_MS : null };
    case "mapWheel": {
      const started = nextSheetState(state, { type: "mapMoveStart" }, env);
      return nextSheetState(started, { type: "mapMoveEnd", at: event.at }, env);
    }
    case "timer":
      if (state.by === "map" && !state.moving && state.returnAt !== null && event.at >= state.returnAt) {
        return SHEET_SHOWN;
      }
      return state;
    case "show":
      return { ...SHEET_SHOWN, moving: state.moving };
    case "hide":
      if (env.blocked) return state;
      return { hidden: true, by: "user", moving: state.moving, returnAt: null };
  }
}

/** Whether the sheet is down to its peek bar right now. */
export function isSheetHidden(state: SheetState, env: SheetEnv): boolean {
  return state.hidden && !env.blocked && !env.wide;
}

/** Milliseconds until the "timer" event is due, or null when no return is scheduled. */
export function sheetReturnDelay(state: SheetState, now: number): number | null {
  if (state.by !== "map" || state.moving || state.returnAt === null) return null;
  return Math.max(0, state.returnAt - now);
}

/**
 * Where the sheet goes when its handle is let go after a drag: dy is how far it was dragged
 * down (px, negative is up), speed the downward speed at release (px/ms).
 */
export function handleDragOutcome(dy: number, speed: number): "hide" | "stay" {
  if (dy > HANDLE_HIDE_PX) return "hide";
  if (dy > HANDLE_FLICK_MIN_PX && speed > HANDLE_FLICK_SPEED) return "hide";
  return "stay";
}

/** A swipe on the peek bar: up far enough brings the sheet back. dy is negative upwards. */
export function peekSwipeOutcome(dy: number): "show" | "stay" {
  return dy < -PEEK_SWIPE_PX ? "show" : "stay";
}
