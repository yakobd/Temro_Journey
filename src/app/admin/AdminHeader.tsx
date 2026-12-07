import Link from "next/link";
import type { AdminContext } from "@/lib/admin/auth";
import { canOpen, ROLE_LABELS, type AdminPage } from "@/lib/admin/permissions";
import { logout } from "./actions";
import styles from "./admin.module.css";

export type AdminSection = "events" | "months" | "subscribers" | "messages" | "inbox" | "admins" | "stats";

const LINKS: { section: AdminSection; href: AdminPage; label: string }[] = [
  { section: "events", href: "/admin", label: "መርሐግብሮች" },
  { section: "months", href: "/admin/months", label: "ወራት" },
  { section: "subscribers", href: "/admin/subscribers", label: "ተመዝጋቢዎች" },
  { section: "messages", href: "/admin/messages", label: "መልእክቶች" },
  { section: "inbox", href: "/admin/inbox", label: "ገቢ መልእክቶች" },
  { section: "admins", href: "/admin/admins", label: "አስተዳዳሪዎች" },
  { section: "stats", href: "/admin/stats", label: "ቁጥሮች" },
];

interface Props {
  admin: AdminContext;
  current: AdminSection;
}

/** Only the pages this admin may open are linked (each page checks again on every request). */
export function AdminHeader({ admin, current }: Props) {
  const links = LINKS.filter((l) => canOpen(admin.role, l.href));
  return (
    <header className={styles.header}>
      <div className={styles.headerRow}>
        <div className={styles.brand}>
          የአስተዳዳሪ ገጽ
          <small>
            {admin.name} · {ROLE_LABELS[admin.role.kind]}
          </small>
        </div>
        <form action={logout}>
          <button type="submit" className={styles.logout}>
            ውጣ
          </button>
        </form>
      </div>
      <nav className={styles.nav} aria-label="የአስተዳዳሪ ገጾች">
        {links.map((l) => (
          <Link key={l.section} href={l.href} aria-current={current === l.section ? "page" : undefined}>
            {l.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}

export function AdminLoading() {
  return <p className={styles.loading}>በመጫን ላይ…</p>;
}
