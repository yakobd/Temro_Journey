import { redirect } from "next/navigation";
import { Suspense } from "react";
import { login } from "../actions";
import { AdminLoading } from "../AdminHeader";
import styles from "../admin.module.css";

/**
 * The page a login link from the bot opens. The token is only used when the
 * button is pressed (a POST), so Telegram's link preview or a browser's
 * prefetch cannot use it up.
 */
async function Login({ searchParams }: PageProps<"/admin/login">) {
  const token = (await searchParams).token;
  if (typeof token !== "string" || !token) redirect("/admin/signin?r=invalid");
  return (
    <main className={styles.center}>
      <form className={styles.box} action={login}>
        <h1>የአስተዳዳሪ ገጽ</h1>
        <p>ለመግባት ከታች ያለውን ቁልፍ ይጫኑ።</p>
        <input type="hidden" name="token" value={token} />
        <button type="submit" className={styles.primary}>
          ግባ
        </button>
      </form>
    </main>
  );
}

export default function LoginPage(props: PageProps<"/admin/login">) {
  return (
    <Suspense fallback={<AdminLoading />}>
      <Login {...props} />
    </Suspense>
  );
}
