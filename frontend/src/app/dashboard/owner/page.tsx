import RoleDashboard from "@/components/dashboard/RoleDashboard";

// /dashboard/owner: owners only. All checks happen inside RoleDashboard.
export default function OwnerDashboardPage() {
  return <RoleDashboard role="owner" />;
}