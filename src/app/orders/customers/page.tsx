import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CustomerForm } from "@/components/orders/customer-form";
import { AppShell } from "@/components/shell/app-shell";
import { Button } from "@/components/ui/button";
import { getCustomersPageData } from "@/lib/orders/queries";
import { getShellContext } from "@/lib/shell-context";
import styles from "@/app/orders/orders.module.scss";

interface CustomersPageProps {
  searchParams: Promise<{ search?: string; page?: string }>;
}

export default async function CustomersPage({
  searchParams,
}: CustomersPageProps) {
  const { user, companyName } = await getShellContext();
  const params = await searchParams;
  const search = params.search ?? "";
  const page = Math.max(Number.parseInt(params.page ?? "1", 10) || 1, 1);

  const data = await getCustomersPageData({
    companyId: user.companyId,
    search,
    page,
    pageSize: 20,
  });

  const canManageCustomers = user.role === "ADMIN" || user.role === "SALES";

  return (
    <AppShell
      title="Customers"
      userName={user.name || user.email}
      role={user.role}
      companyName={companyName}
    >
      <div className={styles.pageHeader}>
        <div>
          <h2>Customers</h2>
          <p>Retail stores for {companyName}</p>
        </div>
        <div className={styles.headerActions}>
          <Link href="/orders">
            <Button type="button" variant="outline" size="sm">
              <ArrowLeft size={15} aria-hidden="true" />
              Back to Orders
            </Button>
          </Link>
        </div>
      </div>

      {canManageCustomers ? <CustomerForm /> : null}

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Code</th>
              <th>Store Name</th>
              <th>Email</th>
              <th>Phone</th>
              <th>Address</th>
            </tr>
          </thead>
          <tbody>
            {data.items.length === 0 ? (
              <tr>
                <td colSpan={5} className={styles.emptyRow}>
                  No customers found.
                </td>
              </tr>
            ) : (
              data.items.map((c) => (
                <tr key={c.id}>
                  <td className="font-semibold text-accent">{c.code}</td>
                  <td>{c.name}</td>
                  <td>{c.email || "—"}</td>
                  <td>{c.phone || "—"}</td>
                  <td>{c.address || "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
