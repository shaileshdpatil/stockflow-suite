import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { getShellContext } from "@/lib/shell-context";

export default async function InventoryLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { user, companyName } = await getShellContext();

  return (
    <AppShell
      title="Inventory"
      userName={user.name || user.email}
      role={user.role}
      companyName={companyName}
    >
      {children}
    </AppShell>
  );
}
