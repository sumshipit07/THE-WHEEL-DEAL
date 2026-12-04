import "server-only";
import { backendGet, type CurrentUser } from "./currentUser";

// The two role dashboards this phase supports.
export type DashboardRole = "owner" | "renter";

// Display names, used by the role switch and the placeholder pages.
export const DASHBOARD_LABELS: Record<string, string> = {
  owner: "Owner Dashboard",
  renter: "Renter Dashboard",
};

// Backend endpoint for each dashboard.
const DASHBOARD_ENDPOINTS: Record<DashboardRole, string> = {
  owner: "/dashboard/owner",
  renter: "/dashboard/renter",
};

// Result of trying to open one role's dashboard.
//   "ok"           backend confirmed access (its data is not used in this phase)
//   "signed-out"   backend says the session is invalid or expired (401)
//   "forbidden"    backend refused this role (403)
//   "unavailable"  backend down or unexpected reply
export type DashboardAccess = "ok" | "signed-out" | "forbidden" | "unavailable";

// Where to send a user who opened a dashboard they don't have.
export function authorisedDashboardPath(user: CurrentUser): string {
  if (user.dashboards.includes("owner") && user.dashboards.includes("renter")) {
    return "/dashboard"; // both roles: the selection page
  }
  if (user.dashboards.includes("owner")) {
    return "/dashboard/owner";
  }
  if (user.dashboards.includes("renter")) {
    return "/dashboard/renter";
  }
  return "/dashboard";
}

// Ask the backend for this role's dashboard. The backend checks the role itself.
// Only the status is used now; the dashboard content will be designed later.
export async function checkDashboardAccess(role: DashboardRole): Promise<DashboardAccess> {
  const result = await backendGet(DASHBOARD_ENDPOINTS[role]);

  if (result.status === 200) {
    return "ok";
  }
  if (result.status === 401) {
    return "signed-out";
  }
  if (result.status === 403) {
    return "forbidden";
  }
  return "unavailable";
}