import Link from "next/link";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/admin/auth";
import { allEvents } from "@/lib/admin/data";
import { eventDateWeekday } from "@/lib/event-display";
import { dateColumnToGregorian } from "@/lib/events";
import { gz } from "@/lib/geez";
import { AdminHeader, AdminLoading } from "./AdminHeader";
import styles from "./admin.module.css";

async function ProgramList() {
  const admin = await requireAdmin();
  const events = await allEvents();
  return (
    <>
      <AdminHeader admin={admin} current="events" />
      <main className={styles.wrap}>
        <h1 className={styles.h1}>መርሐግብሮች</h1>
        <p className={styles.muted}>ለማስተካከል መርሐግብሩን ይጫኑ። የማረፊያ ቁጥሮቹ በካርታው ላይ በሚታዩት መርሐግብሮች የቀን ቅደም ተከተል ናቸው።</p>
        <Link href="/admin/events/new" className={styles.add}>
          + አዲስ መርሐግብር ጨምር
        </Link>
        <ul className={styles.list}>
          {events.map(({ event: e, stop }) => (
            <li key={e.id}>
              <Link href={`/admin/events/${e.slug}`} className={styles.item}>
                <span className={styles.num}>{stop === null ? "—" : gz(stop)}</span>
                <span className={styles.itemText}>
                  <b>{e.shortTitle}</b>
                  <span>
                    {eventDateWeekday({
                      startsAt: e.startsAt.getTime(),
                      endDate: e.endDate && dateColumnToGregorian(e.endDate),
                    })}
                  </span>
                  {(!e.startTimeConfirmed || !e.venue || !e.published) && (
                    <span className={styles.badges}>
                      {!e.published && <span className={`${styles.badge} ${styles.badgeOff}`}>በካርታው ላይ አይታይም</span>}
                      {!e.startTimeConfirmed && <span className={styles.badge}>ሰዓት አልተረጋገጠም</span>}
                      {!e.venue && <span className={styles.badge}>ቦታ አልተረጋገጠም</span>}
                    </span>
                  )}
                </span>
                <span className={styles.chev} aria-hidden>
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}

export default function AdminHome() {
  return (
    <Suspense fallback={<AdminLoading />}>
      <ProgramList />
    </Suspense>
  );
}
