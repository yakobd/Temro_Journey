"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { LocateIcon } from "./icons";
import styles from "./MapControls.module.css";

interface Props {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onLocate: () => void;
  /** The nav card: on phones the controls sit just below it. */
  navRef: RefObject<HTMLElement | null>;
}

/** Zoom in, zoom out and "back to where I am" buttons on the right edge. */
export function MapControls({ onZoomIn, onZoomOut, onLocate, navRef }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const position = () => {
      const nav = navRef.current;
      if (!ref.current || !nav) return;
      ref.current.style.top = `${innerWidth >= 900 ? 20 : nav.getBoundingClientRect().bottom + 12}px`;
    };
    position();
    addEventListener("resize", position);
    // The nav card changes height when its text wraps differently or the journey ends.
    const observer = new ResizeObserver(position);
    if (navRef.current) observer.observe(navRef.current);
    return () => {
      removeEventListener("resize", position);
      observer.disconnect();
    };
  }, [navRef]);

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
