import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { adminIdsFromEnv } from "@/lib/admin-ids";
import { requirePage } from "@/lib/admin/auth";
import { composeHref } from "@/lib/admin/compose-link";
import { programsText, subscriberDetail } from "@/lib/admin/people-data";
import { can, ROLE_LABELS } from "@/lib/admin/permissions";
import { formatEthiopianLong } from "@/lib/ethiopian-date";
import { REMINDER_OFFSET_LABELS } from "@/lib/reminders";
import { when } from "../../AuditLog";
import { AdminHeader, AdminLoading } from "../../AdminHeader";
import { addAdmin } from "../../team-actions";
import styles from "../../admin.module.css";

async function Subscriber({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requirePage("/admin/subscribers/[id]");
  const { id: raw } = await params;
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const s = await subscriberDetail(id, can(admin.role, "seeTelegramIds"), adminIdsFromEnv());
  if (!s) notFound();

  const canMessage = can(admin.role, "sendMessages");
  const canManage = can(admin.role, "manageAdmins");

  return (
    <>
      <AdminHeader admin={admin} current="subscribers" />
      <main className={styles.wrap}>
        <Link href="/admin/subscribers" className={styles.back}>
          ‹ ተመዝጋቢዎች
        </Link>
        <h1 className={styles.h1}>{s.firstName}</h1>

        <dl className={styles.facts}>
          <dt>የተጠቃሚ ስም</dt>
          <dd>{s.username ? `@${s.username}` : "የለም"}</dd>
          <dt>የተመዘገበው</dt>
          <dd>{formatEthiopianLong(s.joinedAt)}</dd>
          <dt>ሁኔታ</dt>
          <dd>{s.active ? "ንቁ" : "አቁመዋል (/stop ብለዋል ወይም መልእክቶቻችንን አግደዋል)"}</dd>
          <dt>መርሐግብሮች</dt>
          <dd>{programsText(s)}</dd>
          <dt>የደረሳቸው መልእክት</dt>
          <dd>{s.messagesReceived}</dd>
          {s.adminRole && (
            <>
              <dt>አስተዳዳሪነት</dt>
              <dd>{ROLE_LABELS[s.adminRole]}</dd>
            </>
          )}
          {s.telegramUserId && (
            <>
              <dt>የቴሌግራም መለያ</dt>
              <dd>{s.telegramUserId}</dd>
            </>
          )}
        </dl>

        {canMessage &&
          (s.active ? (
            <Link href={composeHref({ to: "person", person: s.id })} className={styles.add}>
              ለዚህ ሰው መልእክት ላክ
            </Link>
          ) : (
            <p className={styles.muted}>ማሳሰቢያ ስላቆሙ መልእክት አይደርሳቸውም።</p>
          ))}

        {canManage && !s.adminRole && (
          <form action={addAdmin}>
            <input type="hidden" name="subscriberId" value={s.id} />
            <button type="submit" className={styles.btn}>
              አስተዳዳሪ አድርግ
            </button>
          </form>
        )}

        <h2 className={styles.h2}>የደረሷቸው ማሳሰቢያዎች ({s.remindersReceived})</h2>
        {s.reminders.length === 0 ? (
          <p className={styles.muted}>እስካሁን ማሳሰቢያ አልደረሳቸውም።</p>
        ) : (
          <ul className={styles.audit}>
            {s.reminders.map((r) => (
              <li key={`${r.shortTitle}-${r.offsetDays}-${r.sentAt}`}>
                <b>{r.shortTitle}</b> · {REMINDER_OFFSET_LABELS[r.offsetDays]}
                <div className={styles.auditWho}>{when(r.sentAt)}</div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}

export default function SubscriberPage({ params }: PageProps<"/admin/subscribers/[id]">) {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Subscriber params={params} />
    </Suspense>
  );
}
