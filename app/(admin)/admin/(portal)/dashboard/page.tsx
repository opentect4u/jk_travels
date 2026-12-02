import type { Metadata } from "next";
import { CalendarCheck, FileText, Truck, Users } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { StatCard } from "@/components/admin/ui/StatCard";
import { RoleGate } from "@/components/admin/dashboard/RoleGate";

export const metadata: Metadata = { title: "Dashboard" };

// Values are null until the dashboard API exists; StatCard renders "—".
const stats = [
  { label: "Today's bookings", value: null, icon: CalendarCheck },
  { label: "Open invoices", value: null, icon: FileText },
  { label: "Vehicles on duty", value: null, icon: Truck },
  { label: "Active customers", value: null, icon: Users },
];

export default function DashboardPage() {
  return (
    <RoleGate>
      <PageHeader title="Dashboard" description="Overview of today's operations" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => (
          <StatCard key={s.label} {...s} />
        ))}
      </div>
    </RoleGate>
  );
}
