"use client";

import { useState } from "react";
import { niceMax, ticks } from "@/lib/admin/chart-scale";
import styles from "./charts.module.css";

export interface Column {
  key: string;
  /** Short label for the axis and the tooltip, e.g. "ኅዳር ፳፯" */
  label: string;
  value: number;
  /** Extra lines for the tooltip and the table, e.g. "ልዩ ጎብኚዎች፦ 12" */
  details: string[];
}

interface Props {
  /** Says what is plotted (one series: no legend) */
  title: string;
  /** The value's name in the tooltip and the table header, e.g. "እይታዎች" */
  valueName: string;
  columns: Column[];
}

/**
 * One series of daily columns. Hover or tap a day, or focus the chart and use ← →, to read its
 * values; every value is also in the table below the chart.
 */
export function ColumnChart({ title, valueName, columns }: Props) {
  const [active, setActive] = useState<number | null>(null);
  const top = niceMax(Math.max(0, ...columns.map((c) => c.value)));
  const current = active === null ? null : columns[active];
  const n = columns.length;

  return (
    <figure className={styles.figure}>
      <figcaption className={styles.title}>{title}</figcaption>
      <div
        className={styles.plot}
        tabIndex={0}
        role="group"
        aria-label={`${title}። ቀኖቹን ለማየት የግራና የቀኝ ቀስቶችን ይጫኑ።`}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") setActive((i) => Math.min(n - 1, (i ?? -1) + 1));
          else if (e.key === "ArrowLeft") setActive((i) => Math.max(0, (i ?? n) - 1));
          else if (e.key === "Escape") setActive(null);
          else return;
          e.preventDefault();
        }}
        onBlur={() => setActive(null)}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setActive(null);
        }}
      >
        {ticks(top).map((t) => (
          <div key={t} className={styles.grid} style={{ bottom: `${(t / top) * 100}%` }}>
            <span>{t}</span>
          </div>
        ))}
        <div className={styles.cols}>
          {columns.map((c, i) => (
            <div
              key={c.key}
              className={`${styles.slot} ${active === i ? styles.slotActive : ""}`}
              onPointerEnter={() => setActive(i)}
              onPointerDown={() => setActive(i)}
            >
              {c.value > 0 && <div className={styles.col} style={{ height: `${(c.value / top) * 100}%` }} />}
            </div>
          ))}
        </div>
        {current && active !== null && (
          <div
            className={styles.tip}
            role="status"
            style={{ left: `${((active + 0.5) / n) * 100}%`, transform: `translateX(${active < n / 4 ? "-10%" : active > (n * 3) / 4 ? "-90%" : "-50%"})` }}
          >
            <b>
              {current.value} {valueName}
            </b>
            <span>{current.label}</span>
            {current.details.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
        )}
      </div>
      <div className={styles.xAxis} aria-hidden>
        <span>{columns[0]?.label}</span>
        <span>{columns[Math.floor((n - 1) / 2)]?.label}</span>
        <span>{columns[n - 1]?.label}</span>
      </div>
      <details className={styles.table}>
        <summary>ሰንጠረዥ</summary>
        <table>
          <thead>
            <tr>
              <th>ቀን</th>
              <th>{valueName}</th>
              <th>ሌላ</th>
            </tr>
          </thead>
          <tbody>
            {[...columns].reverse().map((c) => (
              <tr key={c.key}>
                <td>{c.label}</td>
                <td>{c.value}</td>
                <td>{c.details.join(" · ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
