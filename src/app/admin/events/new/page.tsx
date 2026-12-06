import Link from "next/link";
import { Suspense } from "react";
import { requirePage } from "@/lib/admin/auth";
import { newEventContext } from "@/lib/admin/data";
import { emptyNewEventForm } from "@/lib/admin/event-form";
import { AdminHeader, AdminLoading } from "../../AdminHeader";
import { EventForm } from "../../EventForm";
import styles from "../../admin.module.css";

/** Add a program. Its place on the route and its stop number follow from its date. */
async function NewProgram() {
  const admin = await requirePage("/admin/events/new");
  const { now } = await newEventContext();

  return (
    <>
      <AdminHeader admin={admin} current="events" />
      <main className={styles.wrap}>
        <Link href="/admin" className={styles.back}>
          ‹ ወደ መርሐግብሮቹ
        </Link>
        <h1 className={styles.h1}>አዲስ መርሐግብር</h1>
        <p className={styles.muted}>
          መርሐግብሩ በቀኑ መሠረት በካርታው መንገድ ላይ ቦታውን ይይዛል፤ የማረፊያ ቁጥሮቹም ራሳቸው ይስተካከላሉ። «በካርታው ላይ ይታይ» ከተመረጠ በካርታው፣ በቴሌግራምና
          ለሁሉም መርሐግብሮች በተመዘገቡት ማሳሰቢያዎች ውስጥ ወዲያው ይገኛል።
        </p>
        <EventForm mode="create" initial={emptyNewEventForm()} context={{ originalStartsAt: null, remindersSent: 0, now }} />
      </main>
    </>
  );
}

export default function NewProgramPage() {
  return (
    <Suspense fallback={<AdminLoading />}>
      <NewProgram />
    </Suspense>
  );
}
