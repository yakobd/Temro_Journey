import { activityText } from "@/lib/admin/activity";
import type { ActivityEntry } from "@/lib/admin/people-data";
import { when } from "./AuditLog";
import styles from "./admin.module.css";

/** The latest admin or message changes: who, when, and what, one line each. */
export function ActivityLog({ entries }: { entries: ActivityEntry[] }) {
  if (entries.length === 0) return <p className={styles.muted}>እስካሁን ምንም ለውጥ አልተደረገም።</p>;
  return (
    <ul className={styles.audit}>
      {entries.map((e) => (
        <li key={e.id}>
          <div className={styles.auditWho}>
            {e.adminName} · {when(e.createdAt)}
          </div>
          {activityText(e.activity)}
        </li>
      ))}
    </ul>
  );
}
