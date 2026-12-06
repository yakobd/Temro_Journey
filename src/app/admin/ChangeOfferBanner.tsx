"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { composeHref } from "@/lib/admin/compose-link";
import type { ChangeOffer } from "./save-state";
import styles from "./admin.module.css";

/**
 * After saving a change subscribers should hear about: offer a prefilled message. Nothing is
 * sent from here; "send" opens the message page (preview, recipient count, confirm).
 */
export function ChangeOfferBanner({ offer, onDismiss }: { offer: ChangeOffer; onDismiss: () => void }) {
  const router = useRouter();
  const [text, setText] = useState(offer.text);

  return (
    <section className={styles.offer} aria-labelledby="offer-title">
      <h2 id="offer-title" className={styles.offerTitle}>
        ይህ ለውጥ ለ{offer.count} ተመዝጋቢዎች ይነገር?
      </h2>
      {offer.canSend ? (
        <>
          <label className={styles.field}>
            <span className={styles.hint}>መልእክቱን ማስተካከል ይችላሉ፤ ከመላኩ በፊት ቅድመ እይታውን ያያሉ።</span>
            <textarea className={`${styles.textarea} ${styles.offerText}`} value={text} onChange={(e) => setText(e.target.value)} rows={6} />
          </label>
          <div className={styles.offerButtons}>
            <button
              type="button"
              className={styles.primary}
              onClick={() => router.push(composeHref({ to: "event", event: offer.slug, button: offer.button, slug: offer.slug, text }))}
            >
              ቅድመ እይታና ላክ
            </button>
            <button type="button" className={styles.btn} onClick={onDismiss}>
              ተወው
            </button>
          </div>
        </>
      ) : (
        <>
          <p className={styles.hint}>መልእክት የመላክ ፈቃድ የለዎትም። ፈቃድ ያለውን አስተዳዳሪ ወይም ባለቤቱን ይጠይቁ፤ ይህን ጽሑፍ መጠቀም ይችላሉ፦</p>
          <p className={styles.offerQuote}>{offer.text}</p>
          <button type="button" className={styles.btn} onClick={onDismiss}>
            ዝጋ
          </button>
        </>
      )}
    </section>
  );
}
