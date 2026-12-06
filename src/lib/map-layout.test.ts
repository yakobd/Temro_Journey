import { describe, expect, it } from "vitest";
import { WIDE_PANEL, areaCentre, controlsPlacement, pointsInside, visibleArea, type MapInsets } from "./map-layout";

// A 390×844 phone: compact nav card to 76px, full sheet from 627px, peek bar from 784px.
const compactWithSheet: MapInsets = { width: 390, height: 844, navBottom: 76, sheetTop: 627 };
const expandedWithSheet: MapInsets = { ...compactWithSheet, navBottom: 180 };
const compactAway: MapInsets = { ...compactWithSheet, sheetTop: 784 };

describe("visible map area", () => {
  it("is the space between the nav card and the sheet on phones", () => {
    expect(visibleArea(compactWithSheet)).toEqual({ left: 0, top: 76, right: 390, bottom: 627 });
    expect(areaCentre(visibleArea(compactWithSheet))).toEqual({ cx: 195, cy: 351.5 });
  });

  it("grows when the nav card is compact and when the sheet is put away", () => {
    expect(areaCentre(visibleArea(expandedWithSheet)).cy).toBe(403.5);
    expect(areaCentre(visibleArea(compactAway)).cy).toBe(430);
  });

  it("is right of the floating column on wide screens", () => {
    const a = visibleArea({ width: 1280, height: 800, navBottom: 120, sheetTop: 500 });
    expect(a).toEqual({ left: WIDE_PANEL, top: 0, right: 1280, bottom: 800 });
  });

  it("never turns inside out on a very short screen", () => {
    const a = visibleArea({ width: 390, height: 300, navBottom: 200, sheetTop: 120 });
    expect(a.bottom).toBeGreaterThanOrEqual(a.top);
  });

  it("tells whether points are in view, with a margin", () => {
    const a = visibleArea(compactWithSheet);
    expect(pointsInside([{ x: 100, y: 300 }, { x: 200, y: 500 }], a, 24)).toBe(true);
    expect(pointsInside([{ x: 100, y: 90 }], a, 24)).toBe(false); // just under the card's edge
    expect(pointsInside([{ x: 100, y: 610 }], a)).toBe(true);
    expect(pointsInside([{ x: 100, y: 610 }], a, 24)).toBe(false);
  });
});

describe("map controls placement", () => {
  it("sits 12px under the nav card, as a column", () => {
    expect(controlsPlacement(compactWithSheet)).toEqual({ top: 88, layout: "column" });
    expect(controlsPlacement(expandedWithSheet)).toEqual({ top: 192, layout: "column" });
  });

  it("turns into a row on a short map area, and steps aside when nothing fits", () => {
    const sideways: MapInsets = { width: 700, height: 360, navBottom: 76, sheetTop: 190 };
    expect(controlsPlacement(sideways).layout).toBe("row");
    expect(controlsPlacement({ ...sideways, navBottom: 180 }).layout).toBe("hidden");
  });

  it("keeps its top-right spot on wide screens", () => {
    expect(controlsPlacement({ width: 1280, height: 800, navBottom: 300, sheetTop: 400 })).toEqual({ top: 20, layout: "column" });
  });
});
