import Link from "next/link";
import { Boxes } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";
import styles from "@/app/login/login.module.scss";

export default function LoginPage() {
  return (
    <main className={styles.loginPage}>
      <section className={styles.brandPanel}>
        <div className={styles.brandContent}>
          <div className={styles.brandBadge}>
            <Boxes size={16} aria-hidden="true" />
            <span>Retail Operations Suite</span>
          </div>
          <h1 className={styles.brandTitle}>StockFlow</h1>
          <p className={styles.brandSubtitle}>
            Manage inventory levels, track incoming orders, and coordinate
            warehouse operations from one place.
          </p>
          <div className="mt-5">
            <Link
              href="/brand"
              className="text-sm font-medium text-accent hover:underline"
            >
              View our brand page
            </Link>
          </div>
        </div>
      </section>

      <section className={styles.formPanel}>
        <div className={styles.loginCard}>
          <div className={styles.header}>
            <h2>Sign in</h2>
            <p>Enter your work email and password to continue</p>
          </div>
          <LoginForm />
        </div>
      </section>
    </main>
  );
}
