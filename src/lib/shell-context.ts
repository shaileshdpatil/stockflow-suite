import { requireRole, type AuthenticatedUser } from "@/lib/auth-guard";
import { connectDB } from "@/lib/db";
import { Company } from "@/models/Company";

export interface ShellContext {
  user: AuthenticatedUser;
  companyName: string;
}

/**
 * Loads the authenticated user via requireRole and resolves their company name
 * using the server-side session companyId.
 */
export async function getShellContext(): Promise<ShellContext> {
  const user = await requireRole("ADMIN", "SALES", "WAREHOUSE");

  await connectDB();
  const company = await Company.findById(user.companyId)
    .select("name")
    .lean();

  return {
    user,
    companyName: company?.name ?? "Company",
  };
}
