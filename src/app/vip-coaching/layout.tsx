import Link from "next/link";
import styles from "./vip.module.css";
export const metadata = { title: "VIP Coaching | Elite Pocket PT", robots: { index: false, follow: false } };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.page}>
      <header>
        <Link href="/">Elite Pocket PT</Link>
        <Link href="/support">Get help</Link>
      </header>
      <main>{children}</main>
      <footer>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
        <a href="mailto:mike@elitepocketpt.com">Contact Coach Mike</a>
      </footer>
    </div>
  );
}
