import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/admin/auth";
import { AUDIT_ENTRIES_SHOWN, eventForEdit } from "@/lib/admin/data";
import { formFromEvent } from "@/lib/admin/event-form";
import { gz } from "@/lib/geez";
import { AdminHeader, AdminLoading } from "../../AdminHeader";
import { AuditLog } from "../../AuditLog";
import { EventForm } from "../../EventForm";
import styles from "../../admin.module.css";

async function EditProgram({ params }: PageProps<"/admin/events/[slug]">) {
  const admin = await requireAdmin();
  const { slug } = await params;
  const data = await eventForEdit(slug);
  if (!data) notFound();
  const { event } = data;

  return (
    <>
      <AdminHeader admin={admin} current="events" />
      <main className={styles.wrap}>
        <Link href="/admin" className={styles.back}>
          ‹ ወደ መርሐግብሮቹ
        </Link>
        <h1 className={styles.h1}>
          ማረፊያ {gz(event.order)} · {event.shortTitle}
        </h1>
        <EventForm
          slug={event.slug}
          initial={formFromEvent(event)}
          version={event.updatedAt.toISOString()}
          context={{
            originalStartsAt: event.startsAt.getTime(),
            remindersSent: data.remindersSent,
            previous: data.previous,
            next: data.next,
            now: data.now,
          }}
        />
        <h2 className={styles.h2}>የቅርብ ጊዜ ለውጦች</h2>
        {data.audits.length === AUDIT_ENTRIES_SHOWN && <p className={styles.muted}>የመጨረሻዎቹ ለውጦች ብቻ ይታያሉ።</p>}
        <AuditLog entries={data.audits} />
      </main>
    </>
  );
}

export default function EditProgramPage(props: PageProps<"/admin/events/[slug]">) {
  return (
    <Suspense fallback={<AdminLoading />}>
      <EditProgram {...props} />
    </Suspense>
  );
}
