import Link from "next/link";
import { Suspense } from "react";
import { requirePage } from "@/lib/admin/auth";
import { composeContext } from "@/lib/admin/people-data";
import { inQuietHours } from "@/lib/broadcast";
import { AdminHeader, AdminLoading } from "../../AdminHeader";
import { ComposeForm, type ComposeInitial } from "./ComposeForm";
import styles from "../../admin.module.css";

type Search = { to?: string; event?: string; person?: string; button?: string; page?: string };

async function Compose({ searchParams }: { searchParams: Promise<Search> }) {
  const admin = await requirePage("/admin/messages/new");
  const params = await searchParams;
  const personId = Number(params.person);
  const ctx = await composeContext(Number.isSafeInteger(personId) && personId > 0 ? personId : null);

  const event = ctx.events.find((e) => e.slug === params.event);
  const page = ctx.events.find((e) => e.slug === params.page && e.published);
  // No audience is chosen for the admin unless the link says so: never "everyone" by default.
  const to: ComposeInitial["to"] = params.to === "person" && ctx.person ? "person" : params.to === "event" && event ? "event" : params.to === "all" ? "all" : null;
  const button: ComposeInitial["button"] = params.button === "map" ? "map" : params.button === "event" && page ? "event" : "none";

  return (
    <>
      <AdminHeader admin={admin} current="messages" />
      <main className={styles.wrap}>
        <Link href="/admin/messages" className={styles.back}>
          ‹ መልእክቶች
        </Link>
        <h1 className={styles.h1}>አዲስ መልእክት</h1>
        <ComposeForm
          ctx={ctx}
          initial={{ to, eventId: event?.id ?? null, button, pageSlug: page?.slug ?? null }}
          quietNow={inQuietHours(ctx.now)}
          buttonsWork={(process.env.WEBAPP_URL ?? "").startsWith("https://")}
        />
      </main>
    </>
  );
}

export default function NewMessagePage({ searchParams }: PageProps<"/admin/messages/new">) {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Compose searchParams={searchParams as Promise<Search>} />
    </Suspense>
  );
}
