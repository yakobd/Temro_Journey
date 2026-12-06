import Link from "next/link";
import { Suspense } from "react";
import { requirePage } from "@/lib/admin/auth";
import { normaliseQuery, programsText, searchSubscribers } from "@/lib/admin/people-data";
import { can } from "@/lib/admin/permissions";
import { formatEthiopianLong } from "@/lib/ethiopian-date";
import { AdminHeader, AdminLoading } from "../AdminHeader";
import styles from "../admin.module.css";

type Search = { q?: string; p?: string };

function pageHref(q: string, p: number): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (p > 1) params.set("p", String(p));
  const s = params.toString();
  return `/admin/subscribers${s ? `?${s}` : ""}`;
}

async function Subscribers({ searchParams }: { searchParams: Promise<Search> }) {
  const admin = await requirePage("/admin/subscribers");
  const params = await searchParams;
  const q = normaliseQuery(params.q);
  const showIds = can(admin.role, "seeTelegramIds");
  const result = await searchSubscribers(q, Number(params.p) || 1, showIds);

  return (
    <>
      <AdminHeader admin={admin} current="subscribers" />
      <main className={styles.wrap}>
        <h1 className={styles.h1}>ተመዝጋቢዎች</h1>
        <p className={styles.muted}>
          የተመዝጋቢዎች መረጃ ለኮሚቴው ሥራ ብቻ ነው፤ አይቅዱት፣ ለሌላ አያጋሩት። ተመዝጋቢዎች በ/forget መረጃቸውን ማጥፋት ይችላሉ።
        </p>
        <form method="get" action="/admin/subscribers" className={styles.search}>
          <input
            type="search"
            name="q"
            defaultValue={q}
            className={styles.input}
            placeholder="ስም ወይም @የተጠቃሚ ስም"
            aria-label="ስም ወይም @የተጠቃሚ ስም"
            autoComplete="off"
          />
          <button type="submit" className={styles.btn}>
            ፈልግ
          </button>
        </form>
        <p className={styles.muted}>{q ? `«${q}»፦ ${result.total} ተመዝጋቢዎች` : `${result.total} ተመዝጋቢዎች`}</p>

        <ul className={styles.list}>
          {result.rows.map((s) => (
            <li key={s.id}>
              <Link href={`/admin/subscribers/${s.id}`} className={styles.item}>
                <span className={`${styles.itemText} ${styles.stack}`}>
                  <b>
                    {s.firstName}
                    {s.username && <span className={styles.username}> @{s.username}</span>}
                  </b>
                  <span>የተመዘገበው፦ {formatEthiopianLong(s.joinedAt)}</span>
                  <span>{programsText(s)}</span>
                  <span>
                    የደረሳቸው ማሳሰቢያ፦ {s.remindersReceived}
                    {s.telegramUserId && ` · የቴሌግራም መለያ፦ ${s.telegramUserId}`}
                  </span>
                  <span className={styles.badges}>
                    {s.active ? (
                      <span className={`${styles.badge} ${styles.badgeOn}`}>ንቁ</span>
                    ) : (
                      <span className={`${styles.badge} ${styles.badgeOff}`}>አቁሟል</span>
                    )}
                  </span>
                </span>
                <span className={styles.chev} aria-hidden>
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>

        {result.pages > 1 && (
          <nav className={styles.pager} aria-label="ገጾች">
            {result.page > 1 ? (
              <Link href={pageHref(q, result.page - 1)} className={styles.btn}>
                ‹ ቀዳሚ
              </Link>
            ) : (
              <span />
            )}
            <span>
              {result.page} / {result.pages}
            </span>
            {result.page < result.pages ? (
              <Link href={pageHref(q, result.page + 1)} className={styles.btn}>
                ቀጣይ ›
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </main>
    </>
  );
}

export default function SubscribersPage({ searchParams }: PageProps<"/admin/subscribers">) {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Subscribers searchParams={searchParams as Promise<Search>} />
    </Suspense>
  );
}
