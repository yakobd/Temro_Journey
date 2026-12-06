"use client";

import { useLayoutEffect, type RefObject } from "react";
import { controlsPlacement, type MapInsets } from "@/lib/map-layout";
import { LocateIcon } from "./icons";
import styles from "./MapControls.module.css";

interface Props {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onLocate: () => void;
  /** Where the nav card and the sheet rest: on phones the controls sit just below the card. */
  getInsets: () => MapInsets;
  /** The cards, watched for size changes (text wrapping, the program list opening). */
  watch: readonly RefObject<HTMLElement | null>[];
  /** Changes when the cards change state (nav card expanded, sheet put away). */
  layoutKey: string;
  /** The controls' element, for the map to keep stop cards out from under it. */
  elementRef: RefObject<HTMLDivElement | null>;
  /** After the controls moved. */
  onMoved?: () => void;
}

/** Zoom in, zoom out and "back to where I am" buttons on the right edge. */
export function MapControls({ onZoomIn, onZoomOut, onLocate, getInsets, watch, layoutKey, elementRef: ref, onMoved }: Props) {

  useLayoutEffect(() => {
    const position = () => {
      const el = ref.current;
      if (!el) return;
      const p = controlsPlacement(getInsets());
      el.style.top = `${p.top}px`;
      el.setAttribute("data-layout", p.layout);
      onMoved?.();
    };
    position();
    addEventListener("resize", position);
    const observer = new ResizeObserver(position);
    for (const r of watch) if (r.current) observer.observe(r.current);
    return () => {
      removeEventListener("resize", position);
      observer.disconnect();
    };
  }, [getInsets, watch, layoutKey, ref, onMoved]);

  return (
    <div ref={ref} className={styles.ctrl}>
      <button type="button" aria-label="አቅርብ" onClick={onZoomIn}>
        +
      </button>
      <button type="button" aria-label="አርቅ" onClick={onZoomOut}>
        −
      </button>
      <button type="button" aria-label="ወደ ቦታዬ ተመለስ" onClick={onLocate}>
        <LocateIcon />
      </button>
    </div>
  );
}
