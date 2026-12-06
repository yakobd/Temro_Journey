import type { AuditEntry } from "@/lib/admin/data";
import { FIELD_LABELS, formatAuditValue, isCreation } from "@/lib/admin/event-form";
import { ethiopianTimeLabel, formatEthiopianWeekdayMonthDay, toAddis } from "@/lib/ethiopian-date";
import styles from "./admin.module.css";

function when(at: number): string {
  const { hour, minute } = toAddis(at);
  return `${formatEthiopianWeekdayMonthDay(at)} ${ethiopianTimeLabel(hour, minute)}`;
}

/** The latest saved changes of one program: who, when, and each field old → new. */
export function AuditLog({ entries }: { entries: AuditEntry[] }) {
  if (entries.length === 0) return <p className={styles.muted}>እስካሁን ምንም ለውጥ አልተደረገም።</p>;
  return (
    <ul className={styles.audit}>
      {entries.map((entry) => (
        <li key={entry.id}>
          <div className={styles.auditWho}>
            {entry.adminName} · {when(entry.createdAt)}
            {isCreation(entry.changes) && " · መርሐግብሩን ጨመረ"}
          </div>
          <ul className={styles.auditChanges}>
            {entry.changes.map((c) => (
              <li key={c.field}>
                {FIELD_LABELS[c.field]}፦ <del>{formatAuditValue(c.field, c.old)}</del> → <ins>{formatAuditValue(c.field, c.new)}</ins>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
