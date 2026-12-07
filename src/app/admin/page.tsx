import Link from "next/link";
import { Suspense } from "react";
import { requirePage } from "@/lib/admin/auth";
import { allEvents } from "@/lib/admin/data";
import { can } from "@/lib/admin/permissions";
import { eventDateWeekday } from "@/lib/event-display";
import { dateColumnToGregorian } from "@/lib/events";
import { gz } from "@/lib/geez";
import { AdminHeader, AdminLoading } from "./AdminHeader";
import styles from "./admin.module.css";

async function ProgramList({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const admin = await requirePage("/admin");
  const { denied } = await searchParams;
  const canEdit = can(admin.role, "editPrograms");
  const events = await allEvents();
  return (
    <>
      <AdminHeader admin={admin} current="events" />
      <main className={styles.wrap}>
        {denied && (
          <p className={styles.warnings} role="alert">
            ያንን ገጽ ለመክፈት ፈቃድ የለዎትም። ፈቃድ ከፈለጉ የኮሚቴውን ባለቤት ይጠይቁ።
          </p>
        )}
        <h1 className={styles.h1}>መርሐግብሮች</h1>
        <p className={styles.muted}>
          {canEdit ? "ለማስተካከል መርሐግብሩን ይጫኑ። " : ""}
          የማረፊያ ቁጥሮቹ በካርታው ላይ በሚታዩት መርሐግብሮች የቀን ቅደም ተከተል ናቸው።
        </p>
        {canEdit && (
          <Link href="/admin/events/new" className={styles.add}>
            + አዲስ መርሐግብር ጨምር
          </Link>
        )}
        <ul className={styles.list}>
          {events.map(({ event: e, stop, rsvps, photos }) => (
            <li key={e.id}>
              <Row href={canEdit ? `/admin/events/${e.slug}` : null}>
                <span className={styles.num}>{stop === null ? "—" : gz(stop)}</span>
                <span className={styles.itemText}>
                  <b>{e.shortTitle}</b>
                  <span>
                    {eventDateWeekday({
                      startsAt: e.startsAt.getTime(),
                      endDate: e.endDate && dateColumnToGregorian(e.endDate),
                    })}
                  </span>
                  {(rsvps > 0 || photos > 0) && (
                    <span>
                      {[rsvps > 0 ? `«እገኛለሁ» ${rsvps}` : null, photos > 0 ? `ፎቶዎች ${photos}` : null].filter(Boolean).join(" · ")}
                    </span>
                  )}
                  {(!e.startTimeConfirmed || !e.venue || !e.published) && (
                    <span className={styles.badges}>
                      {!e.published && <span className={`${styles.badge} ${styles.badgeOff}`}>በካርታው ላይ አይታይም</span>}
                      {!e.startTimeConfirmed && <span className={styles.badge}>ሰዓት አልተረጋገጠም</span>}
                      {!e.venue && <span className={styles.badge}>ቦታ አልተረጋገጠም</span>}
                    </span>
                  )}
                </span>
                {canEdit && (
                  <span className={styles.chev} aria-hidden>
                    ›
                  </span>
                )}
              </Row>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}

/** A program row: a link for admins who may edit, otherwise just the details. */
function Row({ href, children }: { href: string | null; children: React.ReactNode }) {
  if (href)
    return (
      <Link href={href} className={styles.item}>
        {children}
      </Link>
    );
  return <div className={styles.item}>{children}</div>;
}

export default function AdminHome({ searchParams }: PageProps<"/admin">) {
  return (
    <Suspense fallback={<AdminLoading />}>
      <ProgramList searchParams={searchParams as Promise<{ denied?: string }>} />
    </Suspense>
  );
}
