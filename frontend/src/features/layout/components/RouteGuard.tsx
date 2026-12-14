"use client";

import { ShieldOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { useAppSelector } from "@/lib/hooks";

// Page address prefix -> permission needed to open it. Matches the sidebar.
// The server enforces the same rules; this only avoids showing empty pages.
const ROUTE_PERMISSIONS: [string, string][] = [
  ["/start-job", "job_cards.create"],
  ["/job-cards", "job_cards.read"],
  ["/performas", "performa.read"],
  ["/invoices", "invoices.read"],
  ["/owners", "job_cards.read"],
  ["/vehicles", "job_cards.read"],
  ["/history", "job_cards.read"],
  ["/employees", "hr.read"],
  ["/inventory", "inventory.read"],
  ["/tools", "tools.read"],
  ["/users", "users.read"],
  ["/roles", "roles.read"],
  ["/audit-logs", "audit.read"],
  ["/settings", "settings.read"],
];

export function RouteGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { isSuperAdmin, permissions } = useAppSelector((s) => s.auth);
  const t = useTranslations("common");

  const rule = ROUTE_PERMISSIONS.find(
    ([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  if (!rule || isSuperAdmin || permissions[rule[1]]) {
    return <>{children}</>;
  }

  return (
    <div className="mx-auto mt-20 flex max-w-md flex-col items-center gap-3 text-center">
      <ShieldOff className="h-10 w-10 text-muted-foreground" />
      <h1 className="text-lg font-semibold">{t("noAccessTitle")}</h1>
      <p className="text-sm text-muted-foreground">{t("noAccessBody")}</p>
      <Link href="/" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
        {t("backToDashboard")}
      </Link>
    </div>
  );
}
