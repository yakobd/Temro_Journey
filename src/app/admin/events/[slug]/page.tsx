import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requirePage } from "@/lib/admin/auth";
import { AUDIT_ENTRIES_SHOWN, eventForEdit } from "@/lib/admin/data";
import { formFromEvent } from "@/lib/admin/event-form";
import { galleryOpen } from "@/lib/admin/gallery-rules";
import { gz } from "@/lib/geez";
import { eventPath } from "@/lib/links";
import { AdminHeader, AdminLoading } from "../../AdminHeader";
import { AuditLog } from "../../AuditLog";
import { EventForm } from "../../EventForm";
import { GalleryManager } from "../../GalleryManager";
import styles from "../../admin.module.css";

async function EditProgram({ params, searchParams }: PageProps<"/admin/events/[slug]">) {
  const admin = await requirePage("/admin/events/[slug]");
  const { slug } = await params;
  const { created } = await searchParams;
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
          {data.stop === null ? "በካርታው ላይ አይታይም" : `ማረፊያ ${gz(data.stop)}`} · {event.shortTitle}
        </h1>
        <p className={styles.muted}>«እገኛለሁ»፦ {data.rsvps} ሰዎች · ፎቶዎች፦ {data.photos.length}</p>
        {event.published && (
          <a href={eventPath(event.slug)} className={styles.viewLink} target="_blank" rel="noopener">
            የመርሐግብሩን ገጽ ይመልከቱ ›
          </a>
        )}
        {created === "1" && (
          <p className={`${styles.status} ${styles.ok}`} role="status">
            {event.published
              ? "አዲሱ መርሐግብር ተጨምሯል። በካርታው፣ በቴሌግራምና ለሁሉም መርሐግብሮች በተመዘገቡት ማሳሰቢያዎች ውስጥ አሁኑኑ ይገኛል።"
              : "አዲሱ መርሐግብር ተጨምሯል፤ «በካርታው ላይ ይታይ» እስኪመረጥ ድረስ ግን አይታይም።"}
          </p>
        )}
        <EventForm
          mode="edit"
          slug={event.slug}
          initial={formFromEvent(event)}
          version={event.updatedAt.toISOString()}
          context={{
            originalStartsAt: event.startsAt.getTime(),
            remindersSent: data.remindersSent,
            now: data.now,
          }}
          rsvpCount={data.rsvps}
        />
        <GalleryManager slug={event.slug} photos={data.photos} open={galleryOpen(event, data.now)} published={event.published} />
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
