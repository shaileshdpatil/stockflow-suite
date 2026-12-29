"use server";

import { AuthError } from "next-auth";
import { z } from "zod";
import { signIn, signOut } from "@/auth";

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export interface LoginFormState {
  error: string | null;
}

const GENERIC_AUTH_ERROR = "Invalid email or password.";

/**
 * Authenticates a user with email and password via NextAuth Credentials.
 */
export async function loginAction(
  _prevState: LoginFormState,
  formData: FormData
): Promise<LoginFormState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: GENERIC_AUTH_ERROR };
  }

  try {
    await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirectTo: "/dashboard",
    });
    return { error: null };
  } catch (error) {
    if (error instanceof AuthError) {
      return { error: GENERIC_AUTH_ERROR };
    }
    throw error;
  }
}

/**
 * Signs the current user out and redirects to the login page.
 */
export async function logoutAction(): Promise<void> {
  await signOut({ redirectTo: "/login" });
}
