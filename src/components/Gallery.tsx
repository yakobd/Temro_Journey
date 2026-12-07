"use client";

import Image from "next/image";
import { useState } from "react";
import type { GalleryItem } from "@/lib/events";
import { PhotoViewer, thumbSize } from "./PhotoViewer";
import styles from "./Gallery.module.css";

interface Props {
  photos: readonly GalleryItem[];
  title: string;
}

/** A program page's photos: a grid of thumbnails; tapping one opens the full-screen viewer. */
export function Gallery({ photos, title }: Props) {
  const [open, setOpen] = useState<number | null>(null);
  if (photos.length === 0) return null;
  return (
    <>
      <ul className={styles.grid}>
        {photos.map((p, i) => {
          const size = thumbSize(p);
          return (
            <li key={p.src}>
              <button type="button" className={styles.thumb} onClick={() => setOpen(i)} aria-label={p.caption ? `ፎቶ፦ ${p.caption}` : `ፎቶ ${i + 1}`}>
                <Image src={p.thumb} alt="" width={size.width} height={size.height} unoptimized loading="lazy" />
              </button>
            </li>
          );
        })}
      </ul>
      {open !== null && <PhotoViewer photos={photos} start={open} title={title} onClose={() => setOpen(null)} />}
    </>
  );
}

/**
 * The map popup's strip for a completed program: its first few photos in one sideways row, each
 * opening the viewer; the program page has them all.
 */
export function PhotoStrip({ photos, title }: Props) {
  const [open, setOpen] = useState<number | null>(null);
  if (photos.length === 0) return null;
  return (
    <>
      <ul className={styles.strip} aria-label="ፎቶዎች">
        {photos.map((p, i) => {
          const size = thumbSize(p);
          return (
            <li key={p.src}>
              <button type="button" className={styles.thumb} onClick={() => setOpen(i)} aria-label={p.caption ? `ፎቶ፦ ${p.caption}` : `ፎቶ ${i + 1}`}>
                <Image src={p.thumb} alt="" width={size.width} height={size.height} unoptimized loading="lazy" />
              </button>
            </li>
          );
        })}
      </ul>
      {open !== null && <PhotoViewer photos={photos} start={open} title={title} onClose={() => setOpen(null)} />}
    </>
  );
}
