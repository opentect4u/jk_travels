import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthBackground, AuthHero } from "@/components/admin/auth/AuthShowcase";
import { LoginForm } from "@/components/admin/auth/LoginForm";
import { BrandLogo } from "@/components/admin/ui/BrandLogo";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="relative min-h-screen overflow-hidden">
      <AuthBackground />

      <div className="relative z-10 grid min-h-screen lg:grid-cols-[1.1fr_0.9fr]">
        <AuthHero />

        <section className="flex items-center justify-center px-6 py-12">
          <div className="w-full max-w-md">
            <div className="auth-rise mb-8 flex items-center gap-3 lg:hidden">
              <BrandLogo onDark priority />
            </div>

            <div className="auth-rise mb-6 text-white" style={{ animationDelay: "0.03s" }}>
              <h1 className="text-3xl font-extrabold tracking-tight drop-shadow">
                Welcome back <span className="inline-block animate-[auth-float_2.5s_ease-in-out_infinite]">👋</span>
              </h1>
              <p className="mt-2 text-white/80">Sign in to continue to the JK Travels admin portal.</p>
            </div>

            {/* glass card */}
            <div className="auth-rise rounded-3xl border border-white/25 bg-white/10 p-6 shadow-2xl shadow-black/30 ring-1 ring-white/10 backdrop-blur-xl sm:p-8" style={{ animationDelay: "0.08s" }}>
              {/* Suspense: the form reads ?reason= from the URL on the client */}
              <Suspense>
                <LoginForm />
              </Suspense>
            </div>

            <p className="mt-6 text-center text-xs text-white/70">&copy; JK Travels. Need help? Contact your administrator.</p>
          </div>
        </section>
      </div>
    </main>
  );
}
