import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/server/currentUser";
import {
  DASHBOARD_LABELS,
  authorisedDashboardPath,
  checkDashboardAccess,
  type DashboardRole,
} from "@/lib/server/dashboardAccess";

// A small message card used for the placeholder and the error states.
function MessageCard({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-7 shadow-sm">
      <h1 className="font-display text-4xl font-bold tracking-wide text-[var(--ink)]">{title}</h1>
      <p className="mt-3 text-sm leading-6 text-[var(--ink-muted)]">{text}</p>
    </div>
  );
}

// Shared server component for /dashboard/owner and /dashboard/renter.
// Checks the session and the role on the server, calls the role's backend endpoint,
// then shows a placeholder. Dashboard content will be added later.
export default async function RoleDashboard({ role }: { role: DashboardRole }) {
  const loginPath = "/login?next=/dashboard/" + role;

  // 1. Who is logged in? (backend /auth/me, using the HttpOnly cookie)
  const current = await getCurrentUser();
  if (current.state === "signed-out") {
    redirect(loginPath);
  }
  if (current.state === "unavailable") {
    return null; // the dashboard layout already shows the error state
  }

  // 2. Wrong role: send the user to the dashboard they are allowed to open.
  if (!current.user.dashboards.includes(role)) {
    redirect(authorisedDashboardPath(current.user));
  }

  // 3. Call this role's backend endpoint. The backend checks the role again.
  const access = await checkDashboardAccess(role);

  if (access === "signed-out") {
    redirect(loginPath);
  }

  if (access === "forbidden") {
    return (
      <MessageCard
        title="Access denied"
        text="Your account doesn't have access to this dashboard."
      />
    );
  }

  if (access === "unavailable") {
    return (
      <MessageCard
        title="Dashboard unavailable"
        text="We can't load this dashboard right now. Please refresh the page in a moment."
      />
    );
  }

  // 4. Access confirmed: placeholder only.
  return (
    <MessageCard
      title={DASHBOARD_LABELS[role]}
      text={"You are signed in to the " + DASHBOARD_LABELS[role] + "."}
    />
  );
}