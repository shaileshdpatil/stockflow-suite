"use client";

import { useActionState } from "react";
import { loginAction, type LoginFormState } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import styles from "@/app/login/login.module.scss";

const initialState: LoginFormState = { error: null };

export function LoginForm() {
  const [state, formAction, isPending] = useActionState(
    loginAction,
    initialState
  );

  return (
    <form action={formAction} className={styles.form} noValidate>
      {state.error ? (
        <p role="alert" className={styles.error}>
          {state.error}
        </p>
      ) : null}

      <div className={styles.field}>
        <label htmlFor="email">Email</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="you@company.com"
        />
      </div>

      <div className={styles.field}>
        <label htmlFor="password">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          placeholder="••••••••"
        />
      </div>

      <Button
        type="submit"
        size="lg"
        disabled={isPending}
        className={styles.submitButton}
      >
        {isPending ? "Signing in..." : "Sign in"}
      </Button>
    </form>
  );
}
