import type { Metadata } from "next";
import { AuthBackground } from "@/components/admin/auth/AuthShowcase";
import { AuthGuard } from "@/components/admin/auth/AuthGuard";
import { ScopeChooser } from "@/components/admin/auth/ScopeChooser";
import { BrandLogo } from "@/components/admin/ui/BrandLogo";

export const metadata: Metadata = { title: "Choose branch" };

export default function SelectScopePage() {
  return (
    <main className="relative min-h-screen overflow-hidden">
      <AuthBackground />
      <div className="relative z-10 flex min-h-screen items-center justify-center px-6 py-12">
        <div className="w-full max-w-lg">
          <div className="auth-rise mb-8 flex items-center gap-3">
            <BrandLogo onDark priority />
          </div>
          {/* requireScope=false: this IS the page where the scope gets chosen */}
          <AuthGuard requireScope={false}>
            <ScopeChooser />
          </AuthGuard>
        </div>
      </div>
    </main>
  );
}
