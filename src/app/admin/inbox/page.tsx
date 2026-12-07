import Link from "next/link";
import { Suspense } from "react";
import { requirePage } from "@/lib/admin/auth";
import { can } from "@/lib/admin/permissions";
import { inboxPage, type InboxRow } from "@/lib/admin/people-data";
import { inQuietHours, QUIET_HOURS_TEXT } from "@/lib/broadcast";
import { MAX_REPLY_TEXT, REPLY_STATUS_LABELS } from "@/lib/inbox";
import { ActivityLog } from "../ActivityLog";
import { AdminHeader, AdminLoading } from "../AdminHeader";
import { when } from "../AuditLog";
import { replyToInbox, setInboxDone, setInboxEnabled } from "../inbox-actions";
import styles from "../admin.module.css";

type Search = { done?: string };

const DONE: Record<string, { text: string; ok: boolean }> = {
  on: { text: "ከአሁን ጀምሮ ለቦቱ የሚላኩ ጽሑፍ መልእክቶች እዚህ ይቀመጣሉ።", ok: true },
  off: { text: "መልእክት መቀበል ቆሟል፤ ቦቱ እንደቀድሞው የትእዛዞቹን ዝርዝር ይመልሳል። የተቀመጡት መልእክቶች እንዳሉ ናቸው።", ok: true },
  same: { text: "ምንም ለውጥ የለም።", ok: true },
  replied: { text: "መልሱ ለመላክ ተሰልፏል፤ በአንድ ደቂቃ ውስጥ በቴሌግራም ይላካል።", ok: true },
  closed: { text: "መልእክቱ እንደተጠናቀቀ ተመዝግቧል።", ok: true },
  reopened: { text: "መልእክቱ እንደገና ተከፍቷል።", ok: true },
  empty: { text: "መልሱ ባዶ ነው።", ok: false },
  long: { text: "መልሱ ከአንድ ሺህ ፊደላት መብለጥ የለበትም።", ok: false },
  missing: { text: "መልእክቱ አልተገኘም (ምናልባት ላኪው መረጃውን አጥፍቷል)።", ok: false },
};

async function Inbox({ searchParams }: { searchParams: Promise<Search> }) {
  const admin = await requirePage("/admin/inbox");
  const params = await searchParams;
  const data = await inboxPage();
  const done = params.done ? DONE[params.done] : undefined;
  const isOwner = can(admin.role, "manageSettings");
  const quiet = inQuietHours(data.now);

  return (
    <>
      <AdminHeader admin={admin} current="inbox" />
      <main className={styles.wrap}>
        <h1 className={styles.h1}>ገቢ መልእክቶች</h1>
        {done && (
          <p className={`${styles.status} ${done.ok ? styles.ok : styles.bad}`} role={done.ok ? "status" : "alert"}>
            {done.text}
            {params.done === "replied" && quiet && ` አሁን ግን ${QUIET_HOURS_TEXT} መልእክት ስለማይላክ ጠዋት ይላካል።`}
          </p>
        )}

        <section className={styles.fieldset} aria-label="ከተመዝጋቢዎች መልእክት ተቀበል">
          <p className={styles.preview}>
            {data.enabled ? "✓ መልእክት መቀበል በርቷል" : "መልእክት መቀበል ጠፍቷል"}
            {data.updatedByName && <small className={styles.hint}> · የቀየረው፦ {data.updatedByName}</small>}
          </p>
          <p className={styles.muted}>
            ሲበራ ተመዝጋቢዎች ለቦቱ የሚልኩት ጽሑፍ እዚህ ይቀመጣል፤ ላኪው «መልእክትዎ ለኮሚቴው ደርሷል፤ እናመሰግናለን።» የሚል መልስ ያገኛል። መልእክቶች
            ከዘጠና ቀን በኋላ፣ ወይም ላኪው /forget ሲል፣ ይጠፋሉ። ሲጠፋ ቦቱ እንደቀድሞው የትእዛዞቹን ዝርዝር ይመልሳል።
          </p>
          {isOwner ? (
            <form action={setInboxEnabled} className={styles.inline}>
              <input type="hidden" name="enabled" value={data.enabled ? "off" : "on"} />
              <button type="submit" className={data.enabled ? styles.dangerBtn : styles.primary}>
                {data.enabled ? "መልእክት መቀበል አቁም" : "ከተመዝጋቢዎች መልእክት ተቀበል"}
              </button>
            </form>
          ) : (
            <p className={styles.hint}>ይህን የሚያበሩት ወይም የሚያጠፉት ባለቤቶች ብቻ ናቸው።</p>
          )}
        </section>

        <h2 className={styles.h2}>ያልተመለሱ ({data.open.length})</h2>
        {data.open.length === 0 && <p className={styles.muted}>ያልተመለሰ መልእክት የለም።</p>}
        <ul className={styles.list}>
          {data.open.map((m) => (
            <MessageItem key={m.id} m={m} />
          ))}
        </ul>

        {data.done.length > 0 && (
          <>
            <h2 className={styles.h2}>የተጠናቀቁ</h2>
            <ul className={styles.list}>
              {data.done.map((m) => (
                <MessageItem key={m.id} m={m} />
              ))}
            </ul>
          </>
        )}

        <h2 className={styles.h2}>የቅርብ ጊዜ ለውጦች</h2>
        <ActivityLog entries={data.activity} />
      </main>
    </>
  );
}

function MessageItem({ m }: { m: InboxRow }) {
  return (
    <li className={styles.person} id={`m${m.id}`}>
      <div className={styles.personRow}>
        <b>
          #{m.id} · <Link href={`/admin/subscribers/${m.subscriberId}`}>{m.from}</Link>
        </b>
        {m.doneAt !== null && <span className={`${styles.badge} ${styles.badgeOn}`}>ተጠናቋል</span>}
      </div>
      <span className={styles.hint}>
        {when(m.createdAt)}
        {m.doneAt !== null && ` · ያጠናቀቀው፦ ${m.doneByName ?? ""} ${when(m.doneAt)}`}
      </span>
      <p className={styles.offerQuote}>{m.text}</p>
      {m.replies.map((r) => (
        <div key={r.id} className={styles.reply}>
          <span className={styles.hint}>
            መልስ · {r.createdByName} · {when(r.createdAt)} · {REPLY_STATUS_LABELS[r.status] ?? r.status}
          </span>
          <p>{r.text}</p>
        </div>
      ))}
      <details>
        <summary className={styles.summaryLink}>{m.replies.length > 0 ? "እንደገና መልስ" : "መልስ ጻፍ"}</summary>
        <form action={replyToInbox} className={styles.form}>
          <input type="hidden" name="messageId" value={m.id} />
          <textarea className={styles.textarea} name="text" maxLength={MAX_REPLY_TEXT} required aria-label="መልስ" />
          <span className={styles.hint}>በቴሌግራም ለላኪው ብቻ ይላካል፤ {QUIET_HOURS_TEXT} አይላክም።</span>
          <button type="submit" className={styles.primary}>
            መልስ ላክ
          </button>
        </form>
      </details>
      <form action={setInboxDone}>
        <input type="hidden" name="messageId" value={m.id} />
        <input type="hidden" name="done" value={m.doneAt === null ? "1" : "0"} />
        <button type="submit" className={styles.btn}>
          {m.doneAt === null ? "✓ እንደተጠናቀቀ ምልክት አድርግ" : "እንደገና ክፈት"}
        </button>
      </form>
    </li>
  );
}

export default function InboxPage({ searchParams }: PageProps<"/admin/inbox">) {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Inbox searchParams={searchParams as Promise<Search>} />
    </Suspense>
  );
}
