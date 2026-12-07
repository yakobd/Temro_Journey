"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GalleryItem } from "@/lib/events";
import styles from "./Gallery.module.css";

interface Props {
  photos: readonly GalleryItem[];
  /** The photo to open on */
  start: number;
  /** For screen readers: whose photos these are */
  title: string;
  onClose: () => void;
}

/** Fewer pixels than this sideways is a tap, not a swipe. */
const SWIPE_PX = 40;

/**
 * Full-screen photo viewer: one photo at a time with its caption and "3 / 12" (page numbers in
 * digits), ‹ › buttons, arrow keys, swiping, Esc or ✕ to close. Focus moves into the viewer and
 * back to where it was on close; the page behind does not scroll.
 */
export function PhotoViewer({ photos, start, title, onClose }: Props) {
  const [index, setIndex] = useState(start);
  const closeRef = useRef<HTMLButtonElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const count = photos.length;
  const go = useCallback((step: number) => setIndex((i) => (i + step + count) % count), [count]);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, onClose]);

  const photo = photos[index];
  if (!photo) return null;

  return (
    <div
      className={styles.viewer}
      role="dialog"
      aria-modal="true"
      aria-label={`${title} · ፎቶ ${index + 1} / ${count}`}
      onPointerDown={(e) => {
        swipe.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={(e) => {
        const from = swipe.current;
        swipe.current = null;
        if (!from) return;
        const dx = e.clientX - from.x;
        if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(e.clientY - from.y)) go(dx < 0 ? 1 : -1);
      }}
    >
      <div className={styles.viewerBar}>
        <span className={styles.counter}>
          {index + 1} / {count}
        </span>
        <button ref={closeRef} type="button" className={styles.viewerBtn} onClick={onClose} aria-label="ዝጋ">
          ✕
        </button>
      </div>
      <figure className={styles.figure}>
        <Image
          key={photo.src}
          src={photo.src}
          alt={photo.caption ?? ""}
          width={photo.width}
          height={photo.height}
          className={styles.full}
          unoptimized
          draggable={false}
        />
        {photo.caption && <figcaption>{photo.caption}</figcaption>}
      </figure>
      {count > 1 && (
        <>
          <button type="button" className={`${styles.viewerBtn} ${styles.prev}`} onClick={() => go(-1)} aria-label="ቀዳሚው ፎቶ">
            ‹
          </button>
          <button type="button" className={`${styles.viewerBtn} ${styles.next}`} onClick={() => go(1)} aria-label="ቀጣዩ ፎቶ">
            ›
          </button>
        </>
      )}
    </div>
  );
}

/** A thumbnail's size from the photo's (thumbnails are at most 400 px on the longer side). */
export function thumbSize(p: Pick<GalleryItem, "width" | "height">, max = 400): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(p.width, p.height));
  return { width: Math.max(1, Math.round(p.width * scale)), height: Math.max(1, Math.round(p.height * scale)) };
}
