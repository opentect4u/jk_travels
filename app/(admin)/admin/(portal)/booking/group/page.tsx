import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { GroupBooking } from "@/components/admin/booking/group/GroupBooking";

export const metadata: Metadata = { title: "Group Booking" };

export default function Page() {
  return (
    <>
      <PageHeader title="Group booking" description="Create a group for an event, download the Excel sheet, fill it in, check every row and upload the bookings." />
      <GroupBooking />
    </>
  );
}
