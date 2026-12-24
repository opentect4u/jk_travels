import type { Metadata } from "next";
import { RoleGate } from "@/components/admin/dashboard/RoleGate";
import { Dashboard } from "@/components/admin/dashboard/Dashboard";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <RoleGate>
      <Dashboard />
    </RoleGate>
  );
}
