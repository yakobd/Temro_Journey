import Image from "next/image";
import type { ReactNode, Ref } from "react";
import { daysUntil, formatEthiopianMonthDay, formatGregorianShort } from "@/lib/ethiopian-date";
import type { EventStatus, JubileeEvent } from "@/lib/events";
import { gz } from "@/lib/geez";
import { BellIcon, ListIcon } from "./icons";
import styles from "./BottomSheet.module.css";

function listStatusText(status: EventStatus): string {
  switch (status) {
    case "past":
      return "✓ ተጠናቋል";
    case "live":
      return "ዛሬ";
    case "next":
      return "ቀጣይ";
    default:
      return "";
  }
}

interface Props {
  events: readonly JubileeEvent[];
  statuses: readonly EventStatus[] | null;
  now: number | null;
  listOpen: boolean;
  onToggleList: () => void;
  onSelect: (slug: string) => void;
  onRemind: () => void;
  /** Extra content at the bottom (the demo date slider). */
  children?: ReactNode;
  ref?: Ref<HTMLElement>;
}

/** Brand, journey progress, actions and the full program list. */
export function BottomSheet({ events, statuses, now, listOpen, onToggleList, onSelect, onRemind, children, ref }: Props) {
  const finale = events[events.length - 1];
  const done = statuses ? statuses.filter((s) => s === "past").length : 0;
  const daysToFinale = now === null ? null : daysUntil(finale.startsAt, now);

  return (
    <section ref={ref} className={styles.sheet}>
      <div className={styles.hdl} />

      <div className={styles.brand}>
        <Image src="/images/temro-logo.png" alt="የተምሮ ማስተማር አርማ" width={44} height={44} preload />
        <Image src="/images/jubilee-80-logo.png" alt="80ኛ ዓመት አርማ" width={44} height={44} preload />
        <div>
          <b>ተምሮ ማስተማር ሰንበት ትምህርት ቤት</b>
          <span>የ80ኛ ዓመት በዓል ጉዞ · ምስካየ ኅዙናን መድኃኔዓለም ገዳም</span>
        </div>
      </div>

      <div className={styles.prog}>
        <div className={styles.bar}>
          <i style={{ width: `${(done / events.length) * 100}%` }} />
        </div>
        <div className={styles.pl}>
          <span>
            <b>
              {done}/{events.length}
            </b>{" "}
            ማረፊያዎች ተጠናቀዋል
          </span>
          <span>
            {daysToFinale === null ? null : daysToFinale > 0 ? (
              <>
                መድረሻ፦ <b>{formatEthiopianMonthDay(finale.ec)}</b> · በ{daysToFinale} ቀን
              </>
            ) : (
              "መድረሻው ደርሰናል"
            )}
          </span>
        </div>
      </div>

      <div className={styles.acts}>
        <button type="button" className={styles.pri} onClick={onRemind}>
          <BellIcon />
          አስታውሰኝ
        </button>
        <button type="button" onClick={onToggleList} aria-expanded={listOpen}>
          <ListIcon />
          <span>{listOpen ? "ዝርዝሩን ዝጋ" : "ሁሉም መርሐግብሮች"}</span>
        </button>
      </div>

      <div className={styles.list} hidden={!listOpen}>
        {events.map((e, i) => {
          const status = statuses?.[i] ?? "upcoming";
          const look = status === "live" ? styles.next : status === "upcoming" ? "" : styles[status];
          return (
            <button key={e.slug} type="button" className={`${styles.li} ${look}`} onClick={() => onSelect(e.slug)}>
              <span className={styles.num}>{gz(e.order)}</span>
              <span>
                <span className={styles.tt}>{e.title}</span>
                <br />
                <span className={styles.dd}>
                  {formatEthiopianMonthDay(e.ec)} · {formatGregorianShort(e.startsAt)}
                </span>
              </span>
              <span className={styles.st}>{listStatusText(status)}</span>
            </button>
          );
        })}
      </div>

      {children}
    </section>
  );
}
