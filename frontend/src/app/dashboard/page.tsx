import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/server/currentUser";
import { DASHBOARD_LABELS, authorisedDashboardPath } from "@/lib/server/dashboardAccess";

// /dashboard: sends single-role users to their dashboard,
// and shows a simple selection for users with both roles.
export default async function DashboardHomePage() {
  const result = await getCurrentUser();

  if (result.state === "signed-out") {
    redirect("/login?next=/dashboard");
  }
  if (result.state === "unavailable") {
    return null; // the layout already shows the error state
  }

  const user = result.user;
  const hasOwner = user.dashboards.includes("owner");
  const hasRenter = user.dashboards.includes("renter");

  // 1. Only one role: go straight to that dashboard.
  if (hasOwner !== hasRenter) {
    redirect(authorisedDashboardPath(user));
  }

  // 2. No owner or renter role (should not happen for normal accounts).
  if (!hasOwner && !hasRenter) {
    return (
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-7">
        <h1 className="font-display text-3xl font-bold text-[var(--ink)]">No dashboard available</h1>
        <p className="mt-3 text-sm leading-6 text-[var(--ink-muted)]">
          Your account doesn&apos;t have an Owner or Renter role. Please contact support.
        </p>
      </div>
    );
  }

  // 3. Both roles: simple selection.
  const choices = ["owner", "renter"];
  const buttons = [];
  for (const dashboard of choices) {
    buttons.push(
      <Link
        key={dashboard}
        href={"/dashboard/" + dashboard}
        className="block rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-7 text-center shadow-sm transition hover:border-[var(--teal)]"
      >
        <span className="font-display text-2xl font-bold text-[var(--ink)]">
          {DASHBOARD_LABELS[dashboard]}
        </span>
      </Link>
    );
  }

  return (
    <div>
      <h1 className="font-display text-4xl font-bold tracking-wide text-[var(--ink)]">
        Choose a dashboard
      </h1>
      <div className="mt-6 grid gap-4 md:grid-cols-2">{buttons}</div>
    </div>
  );
}