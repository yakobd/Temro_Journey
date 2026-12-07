"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ChangeEvent } from "react";
import type { GalleryPhotoForEdit } from "@/lib/admin/data";
import { GALLERY_CONSENT_NOTE, GALLERY_ERRORS, GALLERY_TYPES, MAX_CAPTION_LENGTH, MAX_GALLERY_BYTES } from "@/lib/admin/gallery-rules";
import { deleteGalleryPhoto, moveGalleryPhoto, saveGalleryCaption, type GalleryResult } from "./gallery-actions";
import styles from "./admin.module.css";

interface Props {
  slug: string;
  photos: GalleryPhotoForEdit[];
  /** The program has started: photos may be added */
  open: boolean;
  published: boolean;
}

/**
 * A program's gallery on its admin page: add several photos at once (each uploaded in turn, with
 * progress), then caption, reorder or remove them. Every change is public at once.
 */
export function GalleryManager({ slug, photos, open, published }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();

  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])];
    e.target.value = "";
    if (files.length === 0) return;
    const problems: string[] = [];
    let done = 0;
    for (const [i, file] of files.entries()) {
      setBusy(`በመስቀል ላይ… ${i + 1} / ${files.length}`);
      if (!(GALLERY_TYPES as readonly string[]).includes(file.type)) {
        problems.push(`${file.name}፦ ${GALLERY_ERRORS.type}`);
        continue;
      }
      if (file.size > MAX_GALLERY_BYTES) {
        problems.push(`${file.name}፦ ${GALLERY_ERRORS.tooBig}`);
        continue;
      }
      try {
        const body = new FormData();
        body.append("slug", slug);
        body.append("photo", file);
        const res = await fetch("/api/admin/gallery", { method: "POST", body });
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          problems.push(`${file.name}፦ ${json.error ?? "መስቀል አልተቻለም።"}`);
          // Signed out or not allowed: the rest would fail the same way.
          if (res.status === 401 || res.status === 403) break;
        } else done++;
      } catch {
        problems.push(`${file.name}፦ ኢንተርኔቱን አረጋግጠው እንደገና ይሞክሩ።`);
      }
    }
    setBusy(null);
    setErrors(problems);
    if (done > 0) router.refresh();
  }

  function act(run: () => Promise<GalleryResult>) {
    startTransition(async () => {
      const r = await run();
      setErrors(r.ok ? [] : [r.error]);
      router.refresh();
    });
  }

  return (
    <section className={styles.gallery} aria-labelledby="gallery-title">
      <h2 className={styles.h2} id="gallery-title">
        ፎቶዎች ({photos.length})
      </h2>
      {!open ? (
        <p className={styles.muted}>{GALLERY_ERRORS.notStarted}</p>
      ) : (
        <>
          <p className={styles.consent} role="note">
            {GALLERY_CONSENT_NOTE}
          </p>
          {!published && <p className={styles.muted}>መርሐግብሩ በካርታው ላይ ስለማይታይ ፎቶዎቹም አይታዩም።</p>}
          <label className={`${styles.fileLabel} ${busy ? styles.fileBusy : ""}`}>
            {busy ?? "+ ፎቶዎችን ስቀል"}
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={upload} disabled={busy !== null} />
          </label>
          <span className={styles.hint}>jpg፣ png ወይም webp፣ እያንዳንዱ እስከ አሥር ሜጋባይት። ብዙ ፎቶዎችን በአንድ ጊዜ መምረጥ ይቻላል።</span>
        </>
      )}
      {errors.length > 0 && (
        <ul className={styles.errorList} role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {photos.length > 0 && (
        <ol className={styles.photoList}>
          {photos.map((p, i) => (
            <li key={p.id} className={styles.photoItem}>
              <a href={p.path} target="_blank" rel="noopener" className={styles.photoThumb} aria-label={`ፎቶ ${i + 1}ን በሙሉ መጠን ክፈት`}>
                <Image src={p.thumbPath} alt="" width={96} height={96} unoptimized />
              </a>
              <div className={styles.photoBody}>
                <CaptionField photo={p} disabled={pending} onSave={(caption) => act(() => saveGalleryCaption(p.id, caption))} />
                <div className={styles.photoActions}>
                  <button type="button" className={styles.btn} disabled={pending || i === 0} onClick={() => act(() => moveGalleryPhoto(p.id, -1))} aria-label="ወደ ፊት አንቀሳቅስ">
                    ↑
                  </button>
                  <button
                    type="button"
                    className={styles.btn}
                    disabled={pending || i === photos.length - 1}
                    onClick={() => act(() => moveGalleryPhoto(p.id, 1))}
                    aria-label="ወደ ኋላ አንቀሳቅስ"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className={styles.dangerBtn}
                    disabled={pending}
                    onClick={() => {
                      if (window.confirm("ይህን ፎቶ ከገጹ ላይ ላስወግድ? ፋይሉም ይጠፋል።")) act(() => deleteGalleryPhoto(p.id));
                    }}
                  >
                    አስወግድ
                  </button>
                </div>
                <small className={styles.hint}>የሰቀለው፦ {p.uploadedByName}</small>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function CaptionField({ photo, disabled, onSave }: { photo: GalleryPhotoForEdit; disabled: boolean; onSave: (caption: string) => void }) {
  const [value, setValue] = useState(photo.caption ?? "");
  const changed = value.trim() !== (photo.caption ?? "");
  return (
    <div className={styles.captionRow}>
      <input
        className={styles.input}
        value={value}
        maxLength={MAX_CAPTION_LENGTH}
        placeholder="መግለጫ (አማራጭ)"
        aria-label="የፎቶው መግለጫ"
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && changed) {
            e.preventDefault();
            onSave(value);
          }
        }}
      />
      {changed && (
        <button type="button" className={styles.btn} disabled={disabled} onClick={() => onSave(value)}>
          አስቀምጥ
        </button>
      )}
    </div>
  );
}
