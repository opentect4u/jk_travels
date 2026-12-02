import type { Metadata } from "next";
import { PermissionEditorPage } from "@/components/admin/users/PermissionEditor";

export const metadata: Metadata = { title: "User Permissions" };

export default function Page() {
  return <PermissionEditorPage />;
}
