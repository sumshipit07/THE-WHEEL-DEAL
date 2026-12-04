import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/server/currentUser";
import { DASHBOARD_LABELS } from "@/lib/server/dashboardAccess";
import LogoutButton from "@/components/dashboard/LogoutButton";

export const metadata: Metadata = {
  title: "Dashboard | The Wheel Deal",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  // 1. Ask the backend who is logged in (using the HttpOnly cookie).
  const result = await getCurrentUser();

  // 2. Not logged in, or the session is invalid: go to the login page.
  if (result.state === "signed-out") {
    redirect("/login?next=/dashboard");
  }

  // 3. Backend unreachable: show a basic error state.
  if (result.state === "unavailable") {
    return (
      <main className="flex min-h-[60vh] items-center justify-center bg-[var(--paper)] px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-7 text-center shadow-sm">
          <h1 className="font-display text-3xl font-bold text-[var(--ink)]">
            Dashboard unavailable
          </h1>
          <p className="mt-3 text-sm leading-6 text-[var(--ink-muted)]">
            We can&apos;t load your account right now. Please refresh the page in a moment.
          </p>
        </div>
      </main>
    );
  }

  const user = result.user;

  // 4. Role switch: only shown when the user has more than one dashboard.
  const switchLinks = [];
  if (user.dashboards.length > 1) {
    for (const dashboard of user.dashboards) {
      const label = DASHBOARD_LABELS[dashboard];
      if (label) {
        switchLinks.push(
          <Link
            key={dashboard}
            href={"/dashboard/" + dashboard}
            className="rounded-md border border-[var(--border)] px-4 py-2 text-sm font-medium transition-colors hover:bg-[var(--paper)]"
          >
            {label}
          </Link>
        );
      }
    }
  }

  let displayName = user.fullName;
  if (!displayName) {
    displayName = user.email;
  }

  return (
    <div className="min-h-screen bg-[var(--paper)]">
      <div className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-5 py-4 md:px-8">
          <p className="font-semibold text-[var(--ink)]">{displayName}</p>

          <div className="flex flex-wrap items-center gap-2">
            {switchLinks}
            <LogoutButton />
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1200px] px-5 py-8 md:px-8">{children}</div>
    </div>
  );
}