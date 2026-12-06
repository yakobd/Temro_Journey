"use client";

import { useActionState, useState } from "react";
import { MONTH_THEME_LABELS, type MonthThemeInput } from "@/lib/admin/month-theme-form";
import { ethiopianMonthName } from "@/lib/ethiopian-date";
import { saveMonthTheme } from "../actions";
import { INITIAL_MONTH_SAVE_STATE } from "../save-state";
import styles from "../admin.module.css";

interface Props {
  month: number;
  initial: MonthThemeInput;
  /** updatedAt of the stored theme ("" if never saved), to catch a conflicting edit */
  version: string;
  /** Short titles of the programs in this month */
  programs: { shortTitle: string; published: boolean }[];
}

/** One month's theme: its name ("የምሥጋና ወር") and purpose, saved on its own. */
export function MonthThemeForm({ month, initial, version, programs }: Props) {
  const [values, setValues] = useState(initial);
  const [state, formAction, pending] = useActionState(saveMonthTheme.bind(null, month), INITIAL_MONTH_SAVE_STATE);
  const errors = state.errors;
  const ribbon = values.name ? `${ethiopianMonthName(month)} · ${values.name}` : ethiopianMonthName(month);

  return (
    <form action={formAction} className={styles.fieldset} noValidate>
      <input type="hidden" name="version" value={state.version ?? version} />
      <div className={styles.monthHead}>
        <b>{ethiopianMonthName(month)}</b>
        <span className={styles.monthPrograms}>
          {programs.length === 0
            ? "መርሐግብር የለም"
            : programs.map((p) => (p.published ? p.shortTitle : `${p.shortTitle} (አይታይም)`)).join(" · ")}
        </span>
      </div>
      <label className={styles.field}>
        <span className={styles.label}>{MONTH_THEME_LABELS.name}</span>
        <input
          className={`${styles.input} ${errors.name ? styles.invalid : ""}`}
          name="name"
          value={values.name}
          placeholder="ለምሳሌ፦ የምሥጋና ወር"
          onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
          aria-invalid={!!errors.name}
        />
        <span className={styles.preview}>በገጹ ላይ፦ {ribbon}</span>
        {errors.name && <span className={styles.error}>{errors.name}</span>}
      </label>
      <label className={styles.field}>
        <span className={styles.label}>{MONTH_THEME_LABELS.purpose}</span>
        <textarea
          className={`${styles.textarea} ${styles.lineInput} ${errors.purpose ? styles.invalid : ""}`}
          name="purpose"
          value={values.purpose}
          onChange={(e) => setValues((v) => ({ ...v, purpose: e.target.value }))}
          aria-invalid={!!errors.purpose}
        />
        {errors.purpose && <span className={styles.error}>{errors.purpose}</span>}
      </label>
      <div className={styles.monthSave}>
        <button type="submit" className={styles.btn} disabled={pending}>
          {pending ? "በማስቀመጥ ላይ…" : "አስቀምጥ"}
        </button>
        {state.message && (
          <span
            key={state.savedAt}
            className={state.status === "error" ? styles.error : styles.hint}
            role={state.status === "error" ? "alert" : "status"}
          >
            {state.message}
          </span>
        )}
      </div>
    </form>
  );
}
