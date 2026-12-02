import type { Metadata } from "next";
import { Suspense } from "react";
import { UserList } from "@/components/admin/users/UserList";

export const metadata: Metadata = { title: "User Management" };

// Suspense: the table reads its state (page, sort, search) from the URL on the client.
export default function UsersPage() {
  return (
    <Suspense>
      <UserList />
    </Suspense>
  );
}
