import type { AuditEntry } from "@/lib/admin/data";
import { AUDIT_LABELS, formatAuditValue, isCreation } from "@/lib/admin/event-form";
import { ethiopianMonthName, ethiopianTimeLabel, formatEthiopianWeekdayMonthDay, toAddis } from "@/lib/ethiopian-date";
import styles from "./admin.module.css";

/** "እሑድ ኅዳር ፳፯ ከጠዋቱ 3:30" */
export function when(at: number): string {
  const { hour, minute } = toAddis(at);
  return `${formatEthiopianWeekdayMonthDay(at)} ${ethiopianTimeLabel(hour, minute)}`;
}

/** The latest saved changes of one program (or of the month themes): who, when, and each field old → new. */
export function AuditLog({ entries }: { entries: AuditEntry[] }) {
  if (entries.length === 0) return <p className={styles.muted}>እስካሁን ምንም ለውጥ አልተደረገም።</p>;
  return (
    <ul className={styles.audit}>
      {entries.map((entry) => (
        <li key={entry.id}>
          <div className={styles.auditWho}>
            {entry.adminName} · {when(entry.createdAt)}
            {entry.month ? ` · ${ethiopianMonthName(entry.month)}` : ""}
            {isCreation(entry.changes) && " · መርሐግብሩን ጨመረ"}
          </div>
          <ul className={styles.auditChanges}>
            {entry.changes.map((c, i) =>
              c.field === "galleryOrder" ? (
                <li key={i}>{AUDIT_LABELS.galleryOrder}</li>
              ) : (
                <li key={i}>
                  {AUDIT_LABELS[c.field]}፦ <del>{formatAuditValue(c.field, c.old)}</del> → <ins>{formatAuditValue(c.field, c.new)}</ins>
                </li>
              ),
            )}
          </ul>
        </li>
      ))}
    </ul>
  );
}
