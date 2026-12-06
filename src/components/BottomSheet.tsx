"use client";

import Image from "next/image";
import { useRef, type PointerEvent as ReactPointerEvent, type ReactNode, type Ref } from "react";
import { daysUntil } from "@/lib/ethiopian-date";
import { eventDateGregorian, eventDateShort } from "@/lib/event-display";
import type { EventStatus, JubileeEvent } from "@/lib/events";
import { gz } from "@/lib/geez";
import { MAP_DRAG_THRESHOLD_PX, handleDragOutcome, peekSwipeOutcome } from "@/lib/sheet-visibility";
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
  /** Phones: down to the slim peek bar while the map is being moved (see lib/sheet-visibility). */
  hidden: boolean;
  /** The handle was tapped or dragged down. */
  onHide: () => void;
  /** The peek bar was tapped or swiped up. */
  onShow: () => void;
  /** Extra content at the bottom (the demo date slider). */
  children?: ReactNode;
  ref?: Ref<HTMLElement>;
  peekRef?: Ref<HTMLDivElement>;
}

interface Drag {
  id: number;
  y0: number;
  dy: number;
  /** Last two samples, for the release speed. */
  t: number;
  lastY: number;
  speed: number;
  moved: boolean;
}

/** Brand, journey progress, actions and the full program list. */
export function BottomSheet({
  events,
  statuses,
  now,
  listOpen,
  onToggleList,
  onSelect,
  onRemind,
  hidden,
  onHide,
  onShow,
  children,
  ref,
  peekRef,
}: Props) {
  const finale = events[events.length - 1];
  const done = statuses ? statuses.filter((s) => s === "past").length : 0;
  const daysToFinale = now === null ? null : daysUntil(finale.startsAt, now);
  const progress = `${(done / events.length) * 100}%`;

  const drag = useRef<Drag | null>(null);
  /** The click that ends a drag of the handle must not also toggle. */
  const suppressClick = useRef(false);

  const start = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    drag.current = { id: e.pointerId, y0: e.clientY, dy: 0, t: e.timeStamp, lastY: e.clientY, speed: 0, moved: false };
    suppressClick.current = false;
  };
  const track = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    d.dy = e.clientY - d.y0;
    const dt = e.timeStamp - d.t;
    if (dt > 0) d.speed = (e.clientY - d.lastY) / dt;
    d.t = e.timeStamp;
    d.lastY = e.clientY;
    if (Math.abs(d.dy) > MAP_DRAG_THRESHOLD_PX) d.moved = true;
  };

  // The sheet (the handle's parent) follows the finger down while its handle is dragged.
  const onHandleMove = (e: ReactPointerEvent<HTMLElement>) => {
    track(e);
    const d = drag.current;
    const sheet = e.currentTarget.parentElement;
    if (d?.moved && sheet) {
      sheet.setAttribute("data-dragging", "");
      sheet.style.transform = `translateY(${Math.max(0, d.dy)}px)`;
    }
  };
  const onHandleUp = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    drag.current = null;
    const sheet = e.currentTarget.parentElement;
    if (sheet) {
      sheet.removeAttribute("data-dragging");
      sheet.style.transform = "";
    }
    if (!d?.moved) return; // a tap: the click handler hides it
    suppressClick.current = true;
    if (handleDragOutcome(d.dy, d.speed) === "hide") onHide();
  };

  const onPeekUp = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId || !d.moved) return; // a tap: the buttons' clicks handle it
    suppressClick.current = true;
    if (peekSwipeOutcome(d.dy) === "show") onShow();
  };

  return (
    <>
      <section ref={ref} className={styles.sheet} data-hidden={hidden ? "" : undefined} inert={hidden}>
        <button
          type="button"
          className={styles.grab}
          aria-label="ዝርዝሩን ደብቅ"
          onPointerDown={(e) => {
            // Keep the drag when the finger leaves the small handle.
            e.currentTarget.setPointerCapture(e.pointerId);
            start(e);
          }}
          onPointerMove={onHandleMove}
          onPointerUp={onHandleUp}
          onPointerCancel={onHandleUp}
          onClick={() => {
            if (suppressClick.current) suppressClick.current = false;
            else onHide();
          }}
        >
          <span className={styles.hdl} />
        </button>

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
            <i style={{ width: progress }} />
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
                  መድረሻ፦ <b>{eventDateShort(finale)}</b> · በ{daysToFinale} ቀን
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
                    {eventDateShort(e)} · {eventDateGregorian(e)}
                  </span>
                </span>
                <span className={styles.st}>{listStatusText(status)}</span>
              </button>
            );
          })}
        </div>

        {children}
      </section>

      {/* Phones: what is left of the sheet while the map is being moved. No pointer capture
          here: it would send the buttons' clicks to this container (touch captures to the
          pressed button by itself, and its moves bubble up to here). */}
      <div
        ref={peekRef}
        className={styles.peek}
        data-peek=""
        data-shown={hidden ? "" : undefined}
        inert={!hidden}
        onPointerDown={start}
        onPointerMove={track}
        onPointerUp={onPeekUp}
        onPointerCancel={onPeekUp}
      >
        <button
          type="button"
          className={styles.peekShow}
          aria-label="ዝርዝሩን አሳይ"
          onClick={() => {
            if (suppressClick.current) suppressClick.current = false;
            else onShow();
          }}
        >
          <span className={styles.hdl} />
          <span className={styles.peekProg}>
            <span className={styles.bar}>
              <i style={{ width: progress }} />
            </span>
            <span className={styles.peekCount}>
              {done}/{events.length}
            </span>
          </span>
        </button>
        <button
          type="button"
          className={styles.bell}
          aria-label="አስታውሰኝ"
          onClick={() => {
            if (suppressClick.current) suppressClick.current = false;
            else onRemind();
          }}
        >
          <BellIcon />
        </button>
      </div>
    </>
  );
}
