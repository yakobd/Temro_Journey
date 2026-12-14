import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type CSSProperties } from "react";
import { EventActions } from "@/components/EventActions";
import { Gallery } from "@/components/Gallery";
import { VisitBeacon } from "@/components/VisitBeacon";
import { Poster } from "@/components/Poster";
import { ProgramArt } from "@/components/ProgramArt";
import { CalendarIcon, ClockIcon, PlaceIcon } from "@/components/icons";
import { eventDateGregorian, eventDateLong, eventDateShort, eventTimeText, eventVenueText } from "@/lib/event-display";
import { DETAILS_TBA, eventPageData, eventPageDescription, eventPageTitle } from "@/lib/event-page";
import { gz } from "@/lib/geez";
import { getJourney } from "@/lib/journey-data";
import { eventPath } from "@/lib/links";
import { programLook } from "@/lib/program-look";
import { SITE_TITLE } from "@/lib/site";
import styles from "./event.module.css";

/** Every published program has a page; programs added later are rendered on their first visit. */
export async function generateStaticParams() {
  const { events } = await getJourney();
  return events.map((e) => ({ slug: e.slug }));
}

export async function generateMetadata({ params }: PageProps<"/events/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const { events, themes } = await getJourney();
  const data = eventPageData(events, themes, slug);
  if (!data) return { title: SITE_TITLE };
  const title = eventPageTitle(data.event);
  const description = eventPageDescription(data.event, themes);
  // The share image is ./opengraph-image.tsx; Next.js adds og:image for it.
  return {
    title,
    description,
    alternates: { canonical: eventPath(slug) },
    openGraph: { type: "website", locale: "am_ET", siteName: SITE_TITLE, title, description, url: eventPath(slug) },
    twitter: { card: "summary_large_image", title, description },
  };
}

/**
 * The slug is read inside <Suspense> (as Cache Components with partial prefetching expects):
 * the programs listed by generateStaticParams are still fully prerendered, and a program
 * added later, or a page expired by an admin save, renders its page in the background behind
 * the shared fallback instead of failing.
 */
export default function EventPage({ params }: PageProps<"/events/[slug]">) {
  return (
    <Suspense fallback={<ProgramPageFallback />}>
      <ProgramPage params={params} />
    </Suspense>
  );
}

/** Shown only for a moment, while a page that is not prerendered yet renders. */
function ProgramPageFallback() {
  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <p className={styles.tba}>በመጫን ላይ…</p>
        <Link href="/" className={styles.back}>
          ወደ ካርታው ተመለስ
        </Link>
      </main>
    </div>
  );
}

async function ProgramPage({ params }: Pick<PageProps<"/events/[slug]">, "params">) {
  const { slug } = await params;
  const { events, themes } = await getJourney();
  // Unknown or unpublished programs have no page.
  const data = eventPageData(events, themes, slug);
  if (!data) notFound();
  const { event: e, total, previous, next, ribbon, hasDetails } = data;
  const look = programLook(e.slug);

  return (
    <div className={styles.page} style={{ "--accent": look.accent } as CSSProperties}>
      <header className={styles.ribbon}>
        <div className={styles.inner}>
          <b>{ribbon.title}</b>
          {ribbon.purpose && <span>{ribbon.purpose}</span>}
        </div>
      </header>

      <section className={styles.hero}>
        <div className={styles.inner}>
          {look.poster ? (
            <Poster poster={look.poster} />
          ) : (
            <ProgramArt art={look.art} className={styles.art} />
          )}
          <span className={styles.stop}>
            ማረፊያ {gz(e.order)} ከ{gz(total)}
          </span>
          <h1 className={styles.title}>{e.title}</h1>
          {e.parts.length > 0 && (
            <p className={styles.parts}>
              {e.parts.map((part, i) => (
                <span key={part}>
                  {i > 0 && <br />}
                  {part}
                </span>
              ))}
            </p>
          )}
        </div>
      </section>

      <main className={styles.main}>
        <section className={styles.card} aria-label="ቀን፣ ሰዓትና ቦታ">
          <div className={styles.row}>
            <span className={styles.icon}>
              <CalendarIcon />
            </span>
            <div>
              <small>ቀን</small>
              <b>{eventDateLong(e)}</b>
              <small>{eventDateGregorian(e)}</small>
            </div>
          </div>
          <div className={styles.row}>
            <span className={styles.icon}>
              <ClockIcon />
            </span>
            <div>
              <small>ሰዓት</small>
              <b>{eventTimeText(e)}</b>
            </div>
          </div>
          <div className={styles.row}>
            <span className={styles.icon}>
              <PlaceIcon />
            </span>
            <div>
              <small>ቦታ</small>
              <b>{eventVenueText(e)}</b>
            </div>
          </div>
        </section>

        <EventActions event={e} />

        {(e.topic || e.speaker) && (
          <section className={styles.card}>
            {e.topic && (
              <p className={styles.topic}>
                <small>ርዕስ</small>
                <b>{e.topic}</b>
                {e.topicSubtitle && <span>{e.topicSubtitle}</span>}
              </p>
            )}
            {e.speaker && (
              <div className={styles.speaker}>
                {e.speaker.photo && (
                  // Uploads are already 480×480 WebP and served by Nginx, outside Next.js.
                  <Image src={e.speaker.photo} alt="" width={84} height={84} unoptimized={e.speaker.photo.startsWith("/uploads/")} />
                )}
                <div>
                  <small>በ{e.speaker.title}</small>
                  <b>{e.speaker.name}</b>
                </div>
              </div>
            )}
          </section>
        )}

        <section className={styles.card}>
          {hasDetails ? (
            <>
              {e.intro && <p className={styles.intro}>{e.intro}</p>}
              {e.content.length > 0 && (
                <>
                  <h2 className={styles.h2}>ይዘት</h2>
                  <ul className={styles.list}>
                    {e.content.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </>
              )}
              {e.goals.length > 0 && (
                <>
                  <h2 className={styles.h2}>ዓላማ</h2>
                  <ul className={`${styles.list} ${styles.goals}`}>
                    {e.goals.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </>
              )}
            </>
          ) : (
            <p className={styles.tba}>{DETAILS_TBA}</p>
          )}
        </section>

        {e.photos.length > 0 && (
          <section className={styles.card} id="photos" aria-labelledby="photos-title">
            <h2 className={styles.h2} id="photos-title">
              ፎቶዎች
            </h2>
            <Gallery photos={e.photos} title={e.shortTitle} />
          </section>
        )}

        {(previous || next) && (
          <nav className={styles.pager} aria-label="ሌሎች መርሐግብሮች">
            {previous ? (
              <Link href={eventPath(previous.slug)} className={styles.pagerLink}>
                <small>‹ ቀዳሚው መርሐግብር</small>
                <b>{previous.shortTitle}</b>
                <span>{eventDateShort(previous)}</span>
              </Link>
            ) : (
              <span />
            )}
            {next ? (
              <Link href={eventPath(next.slug)} className={`${styles.pagerLink} ${styles.pagerNext}`}>
                <small>ቀጣዩ መርሐግብር ›</small>
                <b>{next.shortTitle}</b>
                <span>{eventDateShort(next)}</span>
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}

        <Link href="/" className={styles.back}>
          ወደ ካርታው ተመለስ
        </Link>
      </main>
      <VisitBeacon />
    </div>
  );
}
