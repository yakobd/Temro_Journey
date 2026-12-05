import type { Metadata } from "next";
import styles from "./admin.module.css";

export const metadata: Metadata = {
  title: "አስተዳዳሪ · ተምሮ 80",
  robots: { index: false, follow: false },
};

/** Admin pages scroll inside this box (the map keeps <body> from scrolling). */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return <div className={styles.page}>{children}</div>;
}
