import { LoginForm } from "@/components/auth/login-form";
import styles from "@/app/login/login.module.scss";

export default function LoginPage() {
  return (
    <main className={styles.loginPage}>
      <section className={styles.loginCard}>
        <div className={styles.header}>
          <h1>StockFlow</h1>
          <p>Sign in to your company workspace</p>
        </div>
        <LoginForm />
      </section>
    </main>
  );
}
