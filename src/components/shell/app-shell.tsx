"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Boxes,
  History,
  LayoutDashboard,
  Menu,
  Package,
  ShoppingCart,
  Sparkles,
  Store,
  X,
} from "lucide-react";
import { LogoutButton } from "@/components/auth/logout-button";
import type { Role } from "@/models/User";
import styles from "@/components/shell/app-shell.module.scss";

interface AppShellProps {
  title: string;
  userName: string;
  role: Role;
  companyName: string;
  children: ReactNode;
}

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/inventory", label: "Inventory", icon: Package },
  { href: "/inventory/history", label: "Stock History", icon: History },
  { href: "/orders", label: "Orders", icon: ShoppingCart },
  { href: "/assistant", label: "AI Assistant", icon: Sparkles },
  { href: "/brand", label: "Brand page", icon: Store },
];

export function AppShell({
  title,
  userName,
  role,
  companyName,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className={styles.shell}>
      {mobileOpen ? (
        <div
          className={styles.backdrop}
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      <aside className={`${styles.sidebar} ${mobileOpen ? styles.open : ""}`}>
        <div className={styles.brandRow}>
          <Link
            href="/dashboard"
            className={styles.brandLink}
            onClick={() => setMobileOpen(false)}
          >
            <span className={styles.brandIcon}>
              <Boxes size={18} aria-hidden="true" />
            </span>
            <span>StockFlow</span>
          </Link>
          <button
            type="button"
            className={styles.closeButton}
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav className={styles.navSection} aria-label="Apps">
          <span className={styles.navLabel}>Apps</span>
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const isActive =
              href === "/inventory"
                ? pathname === "/inventory"
                : pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                className={`${styles.navLink} ${isActive ? styles.active : ""}`}
                onClick={() => setMobileOpen(false)}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className={styles.mainColumn}>
        <header className={styles.topBar}>
          <div className={styles.topBarLeft}>
            <button
              type="button"
              className={styles.menuButton}
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={18} />
            </button>
            <h1 className={styles.pageTitle}>{title}</h1>
          </div>

          <div className={styles.topBarRight}>
            <div className={styles.userMeta}>
              <span className={styles.userName}>{userName}</span>
              <span className={styles.companyLine}>{companyName}</span>
            </div>
            <span className={styles.roleBadge}>{role}</span>
            <LogoutButton />
          </div>
        </header>

        <main className={styles.content}>{children}</main>
      </div>
    </div>
  );
}
