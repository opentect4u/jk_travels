import type { Metadata } from "next";
import { GroupBooking } from "@/components/admin/booking/group/GroupBooking";

export const metadata: Metadata = { title: "Group Booking" };

export default function Page() {
  return <GroupBooking />;
}
