import { percentages } from "@/lib/admin/chart-scale";
import type { VisitStats } from "@/lib/admin/data";
import { ethiopianDateAt, formatEthiopianMonthDay } from "@/lib/ethiopian-date";
import { ColumnChart, type Column } from "./ColumnChart";
import styles from "./charts.module.css";

const dayLabel = (noon: number) => formatEthiopianMonthDay(ethiopianDateAt(noon));

/** Visits per day, where they come from, the most viewed program pages, and subscriber growth. */
export function VisitCharts({ v }: { v: VisitStats }) {
  const visits: Column[] = v.days.map((d) => ({
    key: d.key,
    label: dayLabel(d.noon),
    value: d.views,
    details: [`ልዩ ጎብኚዎች፦ ${d.uniques}`, `ከቴሌግራም ውስጥ፦ ${d.telegramViews}`],
  }));
  const growth: Column[] = v.days.map((d) => ({
    key: d.key,
    label: dayLabel(d.noon),
    value: d.joined,
    details: [`በዕለቱ መጨረሻ ጠቅላላ፦ ${d.totalSubscribers}`],
  }));
  const browser = v.views - v.telegramViews;
  const [tgShare, browserShare] = percentages([v.telegramViews, browser]);
  const topMax = Math.max(1, ...v.topPrograms.map((p) => p.views));
  const joined = v.days.reduce((a, d) => a + d.joined, 0);

  return (
    <>
      <ColumnChart title="የገጽ እይታዎች በቀን (ያለፉት 30 ቀናት)" valueName="እይታዎች" columns={visits} />

      <figure className={styles.figure}>
        <figcaption className={styles.title}>ከቴሌግራም ውስጥ ወይስ ከማሰሻ (ያለፉት 30 ቀናት)</figcaption>
        {v.views === 0 ? (
          <p className={styles.legend}>እስካሁን የተቆጠረ እይታ የለም።</p>
        ) : (
          <>
            <div className={styles.segmented} role="img" aria-label={`ከቴሌግራም ውስጥ ${v.telegramViews} (${tgShare}%)፣ ከማሰሻ ${browser} (${browserShare}%)`}>
              {v.telegramViews > 0 && (
                <div className={`${styles.part} ${styles.part1}`} style={{ flex: v.telegramViews }}>
                  {tgShare >= 12 && `${tgShare}%`}
                </div>
              )}
              {browser > 0 && (
                <div className={`${styles.part} ${styles.part2}`} style={{ flex: browser }}>
                  {browserShare >= 12 && `${browserShare}%`}
                </div>
              )}
            </div>
            <div className={styles.legend}>
              <span>
                <i className={`${styles.swatch} ${styles.swatch1}`} aria-hidden />
                ከቴሌግራም ውስጥ፦ {v.telegramViews} ({tgShare}%)
              </span>
              <span>
                <i className={`${styles.swatch} ${styles.swatch2}`} aria-hidden />
                ከማሰሻ፦ {browser} ({browserShare}%)
              </span>
            </div>
          </>
        )}
      </figure>

      <figure className={styles.figure}>
        <figcaption className={styles.title}>በብዛት የታዩ የመርሐግብር ገጾች (ያለፉት 30 ቀናት)</figcaption>
        <p className={styles.legend}>የካርታው ገጽ፦ {v.mapViews} እይታዎች</p>
        {v.topPrograms.length === 0 ? (
          <p className={styles.legend}>እስካሁን የታየ የመርሐግብር ገጽ የለም።</p>
        ) : (
          <ol className={styles.bars}>
            {v.topPrograms.map((p) => (
              <li key={p.slug} className={styles.barRow}>
                <span>{p.shortTitle}</span>
                <span className={styles.barTrack}>
                  <span className={styles.bar} style={{ width: `${(p.views / topMax) * 85}%` }} />
                  <span className={styles.barValue}>{p.views}</span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </figure>

      <ColumnChart title={`አዲስ ተመዝጋቢዎች በቀን (ያለፉት 30 ቀናት፦ ${joined})`} valueName="አዲስ" columns={growth} />
    </>
  );
}
