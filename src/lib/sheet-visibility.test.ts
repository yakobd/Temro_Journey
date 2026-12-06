import { describe, expect, it } from "vitest";
import {
  HANDLE_HIDE_PX,
  SHEET_RETURN_MS,
  SHEET_SHOWN,
  handleDragOutcome,
  isSheetHidden,
  nextSheetState,
  peekSwipeOutcome,
  sheetReturnDelay,
  type SheetEnv,
  type SheetEvent,
  type SheetState,
} from "./sheet-visibility";

const PHONE: SheetEnv = { blocked: false, wide: false };
const POPUP_OPEN: SheetEnv = { blocked: true, wide: false };
const DESKTOP: SheetEnv = { blocked: false, wide: true };

const run = (events: SheetEvent[], env: SheetEnv = PHONE, from: SheetState = SHEET_SHOWN) =>
  events.reduce((s, e) => nextSheetState(s, e, env), from);

/** Drive the state like the component does: each timer fires when sheetReturnDelay says. */
function timeline(events: [number, SheetEvent["type"]][], until: number, env: SheetEnv = PHONE) {
  let s = SHEET_SHOWN;
  const seen: [number, boolean][] = [];
  let i = 0;
  for (let t = 0; t <= until; t += 100) {
    while (i < events.length && events[i][0] <= t) {
      const [at, type] = events[i++];
      const event = (type === "mapMoveStart" || type === "show" || type === "hide" ? { type } : { type, at }) as SheetEvent;
      s = nextSheetState(s, event, env);
    }
    const delay = sheetReturnDelay(s, t);
    if (delay === 0) s = nextSheetState(s, { type: "timer", at: t }, env);
    seen.push([t, isSheetHidden(s, env)]);
  }
  return (t: number) => seen.find(([at]) => at === t)?.[1];
}

describe("the sheet while the map moves (phones)", () => {
  it("hides as soon as a drag starts, and stays hidden while dragging", () => {
    const s = run([{ type: "mapMoveStart" }]);
    expect(isSheetHidden(s, PHONE)).toBe(true);
    expect(s.by).toBe("map");
    expect(sheetReturnDelay(s, 99_999)).toBeNull(); // no return while the finger is down
  });

  it("comes back two seconds after the map stops moving", () => {
    const hiddenAt = timeline(
      [
        [0, "mapMoveStart"],
        [1500, "mapMoveEnd"],
      ],
      5000,
    );
    expect(hiddenAt(0)).toBe(true);
    expect(hiddenAt(1500)).toBe(true);
    expect(hiddenAt(1500 + SHEET_RETURN_MS - 100)).toBe(true);
    expect(hiddenAt(1500 + SHEET_RETURN_MS)).toBe(false);
  });

  it("starts the two seconds again when the map moves again", () => {
    const hiddenAt = timeline(
      [
        [0, "mapMoveStart"],
        [500, "mapMoveEnd"],
        [2000, "mapMoveStart"],
        [2600, "mapMoveEnd"],
      ],
      6000,
    );
    expect(hiddenAt(2500)).toBe(true); // the first return (at 2500) was cancelled by the new drag
    expect(hiddenAt(4500)).toBe(true);
    expect(hiddenAt(4600)).toBe(false);
  });

  it("hides for wheel zooming too, and returns two seconds after the last step", () => {
    const hiddenAt = timeline(
      [
        [0, "mapWheel"],
        [300, "mapWheel"],
        [700, "mapWheel"],
      ],
      4000,
    );
    expect(hiddenAt(0)).toBe(true);
    expect(hiddenAt(2600)).toBe(true);
    expect(hiddenAt(2700)).toBe(false);
  });

  it("a stale timer does nothing", () => {
    const s = run([{ type: "mapMoveStart" }, { type: "mapMoveEnd", at: 1000 }]);
    expect(nextSheetState(s, { type: "timer", at: 1000 + SHEET_RETURN_MS - 1 }, PHONE)).toBe(s);
    expect(sheetReturnDelay(s, 1500)).toBe(SHEET_RETURN_MS - 500);
    expect(sheetReturnDelay(s, 9000)).toBe(0);
  });

  it("comes back at once when the peek bar is tapped or swiped up", () => {
    const s = run([{ type: "mapMoveStart" }, { type: "mapMoveEnd", at: 0 }, { type: "show" }]);
    expect(s).toEqual(SHEET_SHOWN);
    expect(sheetReturnDelay(s, 0)).toBeNull();
  });
});

describe("the sheet's handle", () => {
  it("dragged down: the sheet stays away until the user brings it back", () => {
    const away = run([{ type: "hide" }]);
    expect(isSheetHidden(away, PHONE)).toBe(true);
    expect(away.by).toBe("user");
    // Moving the map does not bring it back.
    const afterMove = run([{ type: "mapMoveStart" }, { type: "mapMoveEnd", at: 0 }, { type: "timer", at: 60_000 }], PHONE, away);
    expect(isSheetHidden(afterMove, PHONE)).toBe(true);
    expect(sheetReturnDelay(afterMove, 0)).toBeNull();
    expect(run([{ type: "show" }], PHONE, afterMove)).toEqual(SHEET_SHOWN);
  });

  it("a short or slow drag snaps back; a long drag or a flick hides", () => {
    expect(handleDragOutcome(HANDLE_HIDE_PX + 1, 0)).toBe("hide");
    expect(handleDragOutcome(30, 0.1)).toBe("stay");
    expect(handleDragOutcome(30, 0.8)).toBe("hide");
    expect(handleDragOutcome(5, 2)).toBe("stay"); // a twitch, not a flick
    expect(handleDragOutcome(-40, 0)).toBe("stay"); // dragged up: it is already up
  });

  it("a swipe up on the peek bar brings the sheet back; a small or downward one does not", () => {
    expect(peekSwipeOutcome(-30)).toBe("show");
    expect(peekSwipeOutcome(-10)).toBe("stay");
    expect(peekSwipeOutcome(25)).toBe("stay");
  });
});

describe("when the sheet never hides", () => {
  it("not while an event popup or the reminder dialog is open", () => {
    const s = run([{ type: "mapMoveStart" }, { type: "hide" }], POPUP_OPEN);
    expect(isSheetHidden(s, POPUP_OPEN)).toBe(false);
    expect(s.hidden).toBe(false);
  });

  it("a popup opening over a hidden sheet shows it", () => {
    const s = run([{ type: "mapMoveStart" }]);
    expect(isSheetHidden(s, PHONE)).toBe(true);
    expect(isSheetHidden(s, POPUP_OPEN)).toBe(false);
  });

  it("not on wide screens: the floating panel stays", () => {
    const s = run([{ type: "mapMoveStart" }, { type: "hide" }, { type: "mapWheel", at: 0 }], DESKTOP);
    expect(s).toEqual(SHEET_SHOWN);
    expect(isSheetHidden({ ...SHEET_SHOWN, hidden: true, by: "map" }, DESKTOP)).toBe(false);
  });
});
