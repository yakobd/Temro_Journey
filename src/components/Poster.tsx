"use client";

import Image from "next/image";
import { useCallback, useState } from "react";
import type { ProgramPoster } from "@/lib/program-look";
import { PhotoViewer } from "./PhotoViewer";
import styles from "./Poster.module.css";

/** A program's poster on its page; tapping it opens it full screen, where a tap zooms in to read it. */
export function Poster({ poster }: { poster: ProgramPoster }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { src, width, height, alt } = poster;
  return (
    <>
      <button type="button" className={styles.poster} onClick={() => setOpen(true)} aria-haspopup="dialog">
        <Image src={src} width={width} height={height} alt={alt} sizes="(max-width: 452px) calc(100vw - 32px), 420px" preload />
        <span className={styles.hint}>ለማጉላት ምስሉን ይንኩ</span>
      </button>
      {open && <PhotoViewer photos={[{ src, thumb: src, width, height, caption: null }]} start={0} title={alt} onClose={close} zoomable />}
    </>
  );
}
