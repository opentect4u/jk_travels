import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { AuthGuard } from "@/components/admin/auth/AuthGuard";
import { AdminShell } from "@/components/admin/layout/AdminShell";

// proxy.ts redirects requests with no session cookie; AuthGuard then asks the backend whether the session is valid.
// Suspense: the shell reads the URL (usePathname) and pages under dynamic routes (e.g. /[id]/edit) read their params on the client.
export default function PortalLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-screen place-items-center">
          <Loader2 className="size-8 animate-spin text-brand" aria-label="Loading" />
        </div>
      }
    >
      <AuthGuard>
        <AdminShell>{children}</AdminShell>
      </AuthGuard>
    </Suspense>
  );
}
