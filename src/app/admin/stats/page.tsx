import { Suspense } from "react";
import { requirePage } from "@/lib/admin/auth";
import { stats } from "@/lib/admin/data";
import { ethiopianTimeLabel, formatEthiopianWeekdayMonthDay, toAddis } from "@/lib/ethiopian-date";
import { eventDateShort } from "@/lib/event-display";
import { dateColumnToGregorian } from "@/lib/events";
import { gz } from "@/lib/geez";
import { REMINDER_OFFSETS_DAYS, REMINDER_OFFSET_LABELS } from "@/lib/reminders";
import { AdminHeader, AdminLoading } from "../AdminHeader";
import styles from "../admin.module.css";

/** Short column headers for the reminders sent per offset. */
const OFFSET_HEADERS = { 14: "ሁለት ሳምንት", 7: "አንድ ሳምንት", 3: "ሦስት ቀን", 1: "አንድ ቀን" } as const;

async function Stats() {
  const admin = await requirePage("/admin/stats");
  const s = await stats();
  const next = s.nextSend;

  return (
    <>
      <AdminHeader admin={admin} current="stats" />
      <main className={styles.wrap}>
        <h1 className={styles.h1}>ቁጥሮች</h1>
        <p className={styles.muted}>ቁጥሮች ብቻ፤ የተመዝጋቢዎች ስም ወይም መረጃ አይታይም።</p>

        <div className={styles.cards}>
          <div className={styles.card}>
            <b>{s.activeSubscribers}</b>
            <span>ንቁ ተመዝጋቢዎች</span>
          </div>
          <div className={styles.card}>
            <b>{s.allSubscribers}</b>
            <span>ለሁሉም መርሐግብሮች የተመዘገቡ</span>
          </div>
          <div className={styles.card}>
            <b>{s.stoppedSubscribers}</b>
            <span>ማሳሰቢያ ያቆሙ (/stop)</span>
          </div>
          <div className={`${styles.card} ${styles.cardWide}`}>
            <b>
              {next
                ? `${formatEthiopianWeekdayMonthDay(next.at)} ${ethiopianTimeLabel(toAddis(next.at).hour, toAddis(next.at).minute)}`
                : "የቀረ ማሳሰቢያ የለም"}
            </b>
            <span>{next ? `ቀጣዩ ማሳሰቢያ፦ ${next.shortTitle} (${REMINDER_OFFSET_LABELS[next.offsetDays]})` : "ቀጣዩ ማሳሰቢያ"}</span>
          </div>
        </div>

        <h2 className={styles.h2}>በየመርሐግብሩ</h2>
        <p className={styles.muted}>
          «ለብቻ» ይህን መርሐግብር ብቻውን የመረጡ፤ «ጠቅላላ» ማሳሰቢያው የሚደርሳቸው (ለሁሉም የተመዘገቡትን ጨምሮ)። የቀሩት ዓምዶች የተላኩ ማሳሰቢያዎች ናቸው።
        </p>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>መርሐግብር</th>
                <th className={styles.n}>ለብቻ</th>
                <th className={styles.n}>ጠቅላላ</th>
                {REMINDER_OFFSETS_DAYS.map((o) => (
                  <th key={o} className={styles.n}>
                    {OFFSET_HEADERS[o]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.programs.map((p) => (
                <tr key={p.slug}>
                  <td>
                    {p.stop === null ? "—" : gz(p.stop)} · {p.shortTitle}
                    <br />
                    <small className={styles.hint}>
                      {eventDateShort({ startsAt: p.startsAt, endDate: p.endDate && dateColumnToGregorian(p.endDate) })}
                      {!p.published && " · አይታይም"}
                    </small>
                  </td>
                  <td className={styles.n}>{p.chosen}</td>
                  <td className={styles.n}>{p.reach}</td>
                  {REMINDER_OFFSETS_DAYS.map((o) => (
                    <td key={o} className={styles.n}>
                      {p.sent[o]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </>
  );
}

export default function StatsPage() {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Stats />
    </Suspense>
  );
}
