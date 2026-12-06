import Link from "next/link";
import { Suspense } from "react";
import { requirePage } from "@/lib/admin/auth";
import { messagesPage } from "@/lib/admin/people-data";
import { BROADCAST_STATUS_LABELS, inQuietHours, QUIET_HOURS_TEXT, QUIET_UNTIL_HOUR } from "@/lib/broadcast";
import { ethiopianTimeLabel } from "@/lib/ethiopian-date";
import { ActivityLog } from "../ActivityLog";
import { when } from "../AuditLog";
import { AdminHeader, AdminLoading } from "../AdminHeader";
import { cancelBroadcast } from "../team-actions";
import styles from "../admin.module.css";

type Search = { done?: string; id?: string };

const QUIET = QUIET_HOURS_TEXT;

const DONE: Record<string, { text: string; ok: boolean }> = {
  queued: { text: "መልእክቱ ለመላክ ተሰልፏል። በአንድ ደቂቃ ውስጥ መላክ ይጀምራል፤ እስከዚያ መሰረዝ ይችላሉ።", ok: true },
  cancelled: { text: "መልእክቱ ተሰርዟል፤ ለማንም አይላክም።", ok: true },
  late: { text: "መልእክቱ መላክ ስለጀመረ መሰረዝ አይቻልም።", ok: false },
  missing: { text: "መልእክቱ አልተገኘም።", ok: false },
};

async function Messages({ searchParams }: { searchParams: Promise<Search> }) {
  const admin = await requirePage("/admin/messages");
  const params = await searchParams;
  const data = await messagesPage();
  const quiet = inQuietHours(data.now);
  const done = params.done ? DONE[params.done] : undefined;

  return (
    <>
      <AdminHeader admin={admin} current="messages" />
      <main className={styles.wrap}>
        <h1 className={styles.h1}>መልእክቶች</h1>
        {done && (
          <p className={`${styles.status} ${done.ok ? styles.ok : styles.bad}`} role={done.ok ? "status" : "alert"}>
            {done.text}
            {done.ok && params.done === "queued" && quiet && ` አሁን ግን ${QUIET} መልእክት ስለማይላክ ${ethiopianTimeLabel(QUIET_UNTIL_HOUR)} ላይ ይላካል።`}
          </p>
        )}
        <p className={styles.muted}>የኮሚቴው መልእክቶች በቴሌግራም ይላካሉ። ተመዝጋቢዎችን እንዳናሰለች፣ ለሚያስፈልግ ነገር ብቻ ይላኩ። {QUIET} ምንም መልእክት አይላክም።</p>
        <Link href="/admin/messages/new" className={styles.add}>
          + አዲስ መልእክት ጻፍ
        </Link>

        {data.broadcasts.length === 0 && <p className={styles.muted}>እስካሁን መልእክት አልተላከም።</p>}
        <ul className={styles.list}>
          {data.broadcasts.map((b) => (
            <li key={b.id} className={styles.person}>
              <div className={styles.personRow}>
                <b>
                  #{b.id} · {b.audienceText}
                </b>
                <span className={`${styles.badge} ${b.status === "cancelled" ? styles.badgeOff : b.status === "done" ? styles.badgeOn : ""}`}>
                  {BROADCAST_STATUS_LABELS[b.status] ?? b.status}
                </span>
              </div>
              <span className={styles.hint}>
                {b.createdByName} · {when(b.createdAt)}
                {b.finishedAt && ` · የተጠናቀቀው፦ ${when(b.finishedAt)}`}
                {b.cancelledAt && ` · የሰረዘው፦ ${b.cancelledByName ?? ""} ${when(b.cancelledAt)}`}
              </span>
              {b.status !== "cancelled" && (
                <span className={styles.counts}>
                  {b.status === "queued" ? (
                    <span>ለ{b.plannedCount} ሰዎች ይላካል</span>
                  ) : (
                    <>
                      <span className={styles.ok}>ደርሷል {b.counts.sent}</span>
                      <span className={styles.bad}>አልተሳካም {b.counts.failed}</span>
                      <span>አግደዋል {b.counts.blocked}</span>
                      {b.counts.waiting > 0 && <span>በመጠባበቅ ላይ {b.counts.waiting}</span>}
                    </>
                  )}
                </span>
              )}
              <details>
                <summary className={styles.summaryLink}>መልእክቱን አሳይ</summary>
                <p className={styles.offerQuote}>{b.text}</p>
                {b.buttonText && <span className={styles.hint}>ቁልፍ፦ {b.buttonText}</span>}
              </details>
              {b.status === "queued" && (
                <form action={cancelBroadcast}>
                  <input type="hidden" name="broadcastId" value={b.id} />
                  <button type="submit" className={styles.dangerBtn}>
                    ሰርዝ
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>

        <h2 className={styles.h2}>የቅርብ ጊዜ ለውጦች</h2>
        <ActivityLog entries={data.activity} />
      </main>
    </>
  );
}

export default function MessagesPage({ searchParams }: PageProps<"/admin/messages">) {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Messages searchParams={searchParams as Promise<Search>} />
    </Suspense>
  );
}
