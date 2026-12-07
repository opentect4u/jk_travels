import type { ReactNode } from "react";
import { FiltersKeeper } from "@/components/admin/booking/upcoming/FiltersKeeper";

export default function Layout({ children }: { children: ReactNode }) {
  return <FiltersKeeper>{children}</FiltersKeeper>;
}
