import RoleDashboard from "@/components/dashboard/RoleDashboard";

// /dashboard/renter: renters only. All checks happen inside RoleDashboard.
export default function RenterDashboardPage() {
  return <RoleDashboard role="renter" />;
}