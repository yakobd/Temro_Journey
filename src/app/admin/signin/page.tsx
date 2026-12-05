import Link from "next/link";
import { Suspense } from "react";
import { adminConfigured, getAdmin } from "@/lib/admin/auth";
import { AdminLoading } from "../AdminHeader";
import styles from "../admin.module.css";

/** Where everyone without a session lands. Shows nothing about the programs or the bot's commands. */
const REASONS: Record<string, string> = {
  expired: "የመግቢያ አገናኙ ጊዜው አልፏል (አገናኙ ለአሥር ደቂቃ ብቻ ያገለግላል)። በቴሌግራም አዲስ አገናኝ ይጠይቁ።",
  used: "ይህ የመግቢያ አገናኝ አስቀድሞ ተሠርቶበታል። በቴሌግራም አዲስ አገናኝ ይጠይቁ።",
  invalid: "የመግቢያ አገናኙ ትክክል አይደለም። በቴሌግራም አዲስ አገናኝ ይጠይቁ።",
  "not-admin": "ይህ ገጽ ለኮሚቴው አባላት ብቻ ነው።",
  "signed-out": "ወጥተዋል። እንደገና ለመግባት በቴሌግራም አዲስ አገናኝ ይጠይቁ።",
};
const DEFAULT = "ይህ ገጽ ለኮሚቴው አባላት ብቻ ነው። ለመግባት በቴሌግራም የመግቢያ አገናኝ ይጠይቁ።";

async function SignIn({ searchParams }: PageProps<"/admin/signin">) {
  if (!adminConfigured()) {
    return <Box title="የአስተዳዳሪ ገጽ" text="የአስተዳዳሪ ገጹ ገና አልተዘጋጀም።" />;
  }
  const admin = await getAdmin();
  if (admin) {
    return (
      <Box title="የአስተዳዳሪ ገጽ" text={`እንደ ${admin.name} ገብተዋል።`}>
        <Link href="/admin" className={styles.primary} style={{ display: "grid", placeItems: "center", textDecoration: "none" }}>
          ወደ መርሐግብሮቹ
        </Link>
      </Box>
    );
  }
  const r = (await searchParams).r;
  const reason = typeof r === "string" ? REASONS[r] : undefined;
  return <Box title="የአስተዳዳሪ ገጽ" text={reason ?? DEFAULT} />;
}

function Box({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <main className={styles.center}>
      <div className={styles.box}>
        <h1>{title}</h1>
        <p>{text}</p>
        {children}
      </div>
    </main>
  );
}

export default function SignInPage(props: PageProps<"/admin/signin">) {
  return (
    <Suspense fallback={<AdminLoading />}>
      <SignIn {...props} />
    </Suspense>
  );
}
