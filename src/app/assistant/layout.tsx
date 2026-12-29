import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { getShellContext } from "@/lib/shell-context";

export default async function AssistantLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { user, companyName } = await getShellContext();

  return (
    <AppShell
      title="AI Assistant"
      userName={user.name || user.email}
      role={user.role}
      companyName={companyName}
    >
      {children}
    </AppShell>
  );
}
