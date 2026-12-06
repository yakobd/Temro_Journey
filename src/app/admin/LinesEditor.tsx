"use client";

import { useRef, useState } from "react";
import styles from "./admin.module.css";

interface Props {
  /** Form field name: every line is sent as one field with this name, in order */
  name: string;
  label: string;
  hint?: string;
  initial: readonly string[];
  error?: string;
  onChange: (lines: string[]) => void;
}

/**
 * A list of lines ("ይዘት", "ዓላማ") to add, remove and reorder. Each line is a textarea with the
 * same name, so the server reads them in their order with FormData.getAll.
 */
export function LinesEditor({ name, label, hint, initial, error, onChange }: Props) {
  // Stable keys, so a line keeps its textarea (and focus) when lines move.
  const [items, setItems] = useState(() => initial.map((text, id) => ({ id, text })));
  const nextId = useRef(initial.length);
  const newItem = (text: string) => ({ id: nextId.current++, text });
  const listRef = useRef<HTMLOListElement>(null);

  const update = (next: { id: number; text: string }[]) => {
    setItems(next);
    onChange(next.map((i) => i.text));
  };
  const move = (index: number, by: -1 | 1) => {
    const next = [...items];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    update(next);
  };
  const add = () => {
    update([...items, newItem("")]);
    // Focus the new line once it is rendered.
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLTextAreaElement>("li:last-child textarea")?.focus());
  };

  return (
    <div className={styles.field}>
      <span className={styles.label}>{label}</span>
      {items.length === 0 ? (
        <span className={styles.photoEmpty}>ምንም መስመር የለም</span>
      ) : (
        <ol ref={listRef} className={styles.lines}>
          {items.map((item, i) => (
            <li key={item.id}>
              <textarea
                className={`${styles.textarea} ${styles.lineInput} ${error ? styles.invalid : ""}`}
                name={name}
                value={item.text}
                rows={2}
                aria-label={`${label}፣ መስመር ${i + 1}`}
                onChange={(e) => update(items.map((x) => (x.id === item.id ? { ...x, text: e.target.value } : x)))}
              />
              <div className={styles.lineTools}>
                <button type="button" className={styles.iconBtn} onClick={() => move(i, -1)} disabled={i === 0} aria-label="ወደ ላይ">
                  ↑
                </button>
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={() => move(i, 1)}
                  disabled={i === items.length - 1}
                  aria-label="ወደ ታች"
                >
                  ↓
                </button>
                <button
                  type="button"
                  className={styles.iconBtn}
                  onClick={() => update(items.filter((x) => x.id !== item.id))}
                  aria-label="መስመሩን አስወግድ"
                >
                  ✕
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
      <button type="button" className={styles.btn} onClick={add}>
        + መስመር ጨምር
      </button>
      {hint && <span className={styles.hint}>{hint}</span>}
      {error && <span className={styles.error}>{error}</span>}
    </div>
  );
}
