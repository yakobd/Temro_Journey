import Link from "next/link";
import styles from "./not-found.module.css";

/** 404 in Amharic: an unknown address, or a program that is not (or no longer) on the map. */
export default function NotFound() {
  return (
    <main className={styles.wrap}>
      <div className={styles.box}>
        <h1>ገጹ አልተገኘም</h1>
        <p>የፈለጉት ገጽ የለም፤ መርሐግብሩ ተሰርዞ ወይም አድራሻው ተሳስቶ ሊሆን ይችላል።</p>
        <Link href="/" className={styles.back}>
          ወደ ካርታው ተመለስ
        </Link>
      </div>
    </main>
  );
}
