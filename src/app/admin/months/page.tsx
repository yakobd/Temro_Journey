import { Suspense } from "react";
import { requirePage } from "@/lib/admin/auth";
import { AUDIT_ENTRIES_SHOWN, monthsForEdit } from "@/lib/admin/data";
import { formFromMonthTheme } from "@/lib/admin/month-theme-form";
import { ethiopianMonthName } from "@/lib/ethiopian-date";
import { AdminHeader, AdminLoading } from "../AdminHeader";
import { AuditLog } from "../AuditLog";
import { MonthThemeForm } from "./MonthThemeForm";
import styles from "../admin.module.css";

/** Month themes: shown as the ribbon on the program pages and under the month names on the map. */
async function Months() {
  const admin = await requirePage("/admin/months");
  const { months, audits } = await monthsForEdit();
  const withPrograms = months.filter((m) => m.programs.length > 0 || m.theme);
  const others = months.filter((m) => m.programs.length === 0 && !m.theme);
  const form = (m: (typeof months)[number]) => (
    <MonthThemeForm key={m.month} month={m.month} initial={formFromMonthTheme(m.theme)} version={m.version} programs={m.programs} />
  );

  return (
    <>
      <AdminHeader admin={admin} current="months" />
      <main className={styles.wrap}>
        <h1 className={styles.h1}>የወራት ስያሜዎች</h1>
        <p className={styles.muted}>
          የወሩ ስያሜና ዓላማ በዚያ ወር ባሉት መርሐግብሮች ገጽ ላይ ከላይ ይታያሉ፤ ስያሜው በካርታውም ላይ ከወሩ ስም በታች ይታያል። ባዶ ከሆነ የወሩ ስም ብቻ ይታያል።
        </p>
        <div className={styles.form}>
          {withPrograms.map(form)}
          {others.length > 0 && (
            <details className={styles.monthOther}>
              <summary>መርሐግብር የሌላቸው ወራት ({others.map((m) => ethiopianMonthName(m.month)).join("፣ ")})</summary>
              <div className={styles.form}>{others.map(form)}</div>
            </details>
          )}
        </div>
        <h2 className={styles.h2}>የቅርብ ጊዜ ለውጦች</h2>
        {audits.length === AUDIT_ENTRIES_SHOWN && <p className={styles.muted}>የመጨረሻዎቹ ለውጦች ብቻ ይታያሉ።</p>}
        <AuditLog entries={audits} />
      </main>
    </>
  );
}

export default function MonthsPage() {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Months />
    </Suspense>
  );
}
