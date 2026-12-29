import { redirect } from "next/navigation";
import { auth } from "@/auth";
import type { Role } from "@/models/User";

export interface AuthenticatedUser {
  userId: string;
  companyId: string;
  role: Role;
  name: string;
  email: string;
}

/**
 * Server-side authorization guard.
 * Reads the current NextAuth session, redirects unauthenticated users to /login,
 * and enforces that the user holds one of the allowed roles.
 * Always derives companyId from the server session.
 */
export async function requireRole(
  ...roles: Role[]
): Promise<AuthenticatedUser> {
  const session = await auth();

  if (!session?.user?.userId || !session.user.companyId || !session.user.role) {
    redirect("/login");
  }

  if (roles.length > 0 && !roles.includes(session.user.role)) {
    throw new Error("Forbidden: insufficient permissions");
  }

  return {
    userId: session.user.userId,
    companyId: session.user.companyId,
    role: session.user.role,
    name: session.user.name ?? "",
    email: session.user.email ?? "",
  };
}
