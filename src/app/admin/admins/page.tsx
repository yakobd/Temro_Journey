import { Suspense } from "react";
import { adminIdsFromEnv } from "@/lib/admin-ids";
import { requirePage } from "@/lib/admin/auth";
import { adminsPage, normaliseQuery } from "@/lib/admin/people-data";
import { FLAG_LABELS } from "@/lib/admin/permissions";
import { formatEthiopianLong } from "@/lib/ethiopian-date";
import { ActivityLog } from "../ActivityLog";
import { AdminHeader, AdminLoading } from "../AdminHeader";
import { addAdmin, removeAdmin, saveAdminPermissions } from "../team-actions";
import styles from "../admin.module.css";

type Search = { q?: string; done?: string };

const DONE: Record<string, { text: string; ok: boolean }> = {
  added: { text: "አስተዳዳሪ ተጨምሯል። አሁን በቴሌግራም /admin ብለው መግባት ይችላሉ።", ok: true },
  saved: { text: "ፈቃዶቹ ተቀምጠዋል።", ok: true },
  removed: { text: "ተወግደዋል። ከእንግዲህ የአስተዳዳሪውን ገጽ መክፈት አይችሉም።", ok: true },
  unchanged: { text: "ምንም ለውጥ የለም።", ok: true },
  exists: { text: "ይህ ሰው አስተዳዳሪ ነው።", ok: false },
  owner: { text: "ይህ ሰው ባለቤት ነው፤ ሙሉ ፈቃድ አለው።", ok: false },
  missing: { text: "አልተገኘም። ገጹን አድሰው እንደገና ይሞክሩ።", ok: false },
};

const FLAGS = ["canEditPrograms", "canSendMessages", "receivesSummaries"] as const;

async function Admins({ searchParams }: { searchParams: Promise<Search> }) {
  const admin = await requirePage("/admin/admins");
  const params = await searchParams;
  const q = normaliseQuery(params.q);
  const done = params.done ? DONE[params.done] : undefined;
  const data = await adminsPage(adminIdsFromEnv(), q);

  return (
    <>
      <AdminHeader admin={admin} current="admins" />
      <main className={styles.wrap}>
        <h1 className={styles.h1}>አስተዳዳሪዎች</h1>
        {done && (
          <p className={`${styles.status} ${done.ok ? styles.ok : styles.bad}`} role={done.ok ? "status" : "alert"}>
            {done.text}
          </p>
        )}

        <h2 className={styles.h2}>ባለቤቶች</h2>
        <p className={styles.muted}>ባለቤቶች ሙሉ ፈቃድ አላቸው። ከአገልጋዩ ቅንብር ይመጣሉ፤ ማንም እንዳይዘጋበት ከዚህ ገጽ ሊወገዱ አይችሉም።</p>
        <ul className={styles.list}>
          {data.owners.map((o) => (
            <li key={o.telegramUserId} className={styles.person}>
              <b>{o.name ?? "ገና በቴሌግራም /start አላሉም"}</b>
              <span className={styles.hint}>የቴሌግራም መለያ፦ {o.telegramUserId}</span>
            </li>
          ))}
        </ul>

        <h2 className={styles.h2}>ከዚህ ገጽ የተጨመሩ</h2>
        {data.admins.length === 0 && <p className={styles.muted}>እስካሁን አልተጨመረም።</p>}
        <ul className={styles.list}>
          {data.admins.map((a) => (
            <li key={a.id} className={styles.person}>
              <b>{a.name}</b>
              <span className={styles.hint}>
                የቴሌግራም መለያ፦ {a.telegramUserId} · የጨመረው፦ {a.addedByName} · {formatEthiopianLong(a.createdAt)}
              </span>
              <form action={saveAdminPermissions} className={styles.personForm}>
                <input type="hidden" name="adminId" value={a.id} />
                {FLAGS.map((f) => (
                  <label key={f} className={styles.check}>
                    <input type="checkbox" name={f} defaultChecked={a[f]} />
                    <span>
                      {FLAG_LABELS[f].label}
                      <small>{FLAG_LABELS[f].hint}</small>
                    </span>
                  </label>
                ))}
                <button type="submit" className={styles.btn}>
                  ፈቃዶቹን አስቀምጥ
                </button>
              </form>
              <details className={styles.danger}>
                <summary>አስወግድ…</summary>
                <form action={removeAdmin}>
                  <input type="hidden" name="adminId" value={a.id} />
                  <p className={styles.hint}>{a.name} የአስተዳዳሪውን ገጽ መክፈት አይችሉም፤ ተመዝጋቢነታቸው ግን ይቀጥላል።</p>
                  <button type="submit" className={styles.dangerBtn}>
                    አዎ፣ አስወግድ
                  </button>
                </form>
              </details>
            </li>
          ))}
        </ul>

        <h2 className={styles.h2} id="add">
          አስተዳዳሪ ጨምር
        </h2>
        <p className={styles.muted}>
          በስም ወይም በ@የተጠቃሚ ስም ይፈልጉ። የሚጨመረው ሰው መጀመሪያ በቴሌግራም /start ማለት አለበት። አዲስ አስተዳዳሪ መርሐግብሮችን ማስተካከል ይችላል፤ ሌሎቹን ፈቃዶች ከጨመሩ በኋላ ይስጡ።
        </p>
        <form method="get" action="/admin/admins#add" className={styles.search}>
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
        {data.candidates && data.candidates.length === 0 && <p className={styles.muted}>«{q}» የሚል ተመዝጋቢ አልተገኘም።</p>}
        {data.candidates && data.candidates.length > 0 && (
          <ul className={styles.list}>
            {data.candidates.map((c) => (
              <li key={c.subscriberId} className={`${styles.person} ${styles.personRow}`}>
                <span>
                  <b>{c.name}</b>
                  <span className={styles.hint}>
                    {" "}
                    · የተመዘገበው፦ {formatEthiopianLong(c.joinedAt)}
                    {!c.active && " · ማሳሰቢያ አቁሟል"}
                  </span>
                </span>
                <form action={addAdmin}>
                  <input type="hidden" name="subscriberId" value={c.subscriberId} />
                  <button type="submit" className={styles.btn}>
                    አስተዳዳሪ አድርግ
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}

        <h2 className={styles.h2}>የቅርብ ጊዜ ለውጦች</h2>
        <ActivityLog entries={data.activity} />
      </main>
    </>
  );
}

export default function AdminsPage({ searchParams }: PageProps<"/admin/admins">) {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Admins searchParams={searchParams as Promise<Search>} />
    </Suspense>
  );
}
