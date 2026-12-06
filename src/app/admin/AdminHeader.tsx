import Link from "next/link";
import type { AdminSession } from "@/lib/admin/auth";
import { logout } from "./actions";
import styles from "./admin.module.css";

interface Props {
  admin: AdminSession;
  current: "events" | "months" | "stats";
}

export function AdminHeader({ admin, current }: Props) {
  return (
    <header className={styles.header}>
      <div className={styles.headerRow}>
        <div className={styles.brand}>
          የአስተዳዳሪ ገጽ
          <small>{admin.name}</small>
        </div>
        <form action={logout}>
          <button type="submit" className={styles.logout}>
            ውጣ
          </button>
        </form>
      </div>
      <nav className={styles.nav} aria-label="የአስተዳዳሪ ገጾች">
        <Link href="/admin" aria-current={current === "events" ? "page" : undefined}>
          መርሐግብሮች
        </Link>
        <Link href="/admin/months" aria-current={current === "months" ? "page" : undefined}>
          ወራት
        </Link>
        <Link href="/admin/stats" aria-current={current === "stats" ? "page" : undefined}>
          ቁጥሮች
        </Link>
      </nav>
    </header>
  );
}

export function AdminLoading() {
  return <p className={styles.loading}>በመጫን ላይ…</p>;
}
