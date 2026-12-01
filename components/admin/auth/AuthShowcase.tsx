import Image from "next/image";
import { Car, ShieldCheck, Sparkles, Train } from "lucide-react";
import { BrandLogo } from "@/components/admin/ui/BrandLogo";

const highlights = [
  { icon: Car, text: "Bookings, duty slips & vehicle allotment" },
  { icon: Sparkles, text: "Sales & purchase invoicing in one place" },
  { icon: ShieldCheck, text: "Role-based access for every employee" },
];

const ROUTE = "M -20 540 C 200 300, 420 480, 620 230 S 900 70, 1020 140";

/** Full-screen animated backdrop behind the whole login screen. */
export function AuthBackground() {
  return (
    <div className="absolute inset-0 -z-0 overflow-hidden bg-navy" aria-hidden>
      <Image src="/images/banner-2.jpg" alt="" fill priority sizes="100vw" className="object-cover opacity-40 mix-blend-luminosity" />
      <div className="absolute inset-0 bg-linear-to-br from-navy/95 via-brand-dark/85 to-navy/80" />

      {/* glowing orbs */}
      <div className="auth-float absolute -left-24 top-1/4 size-96 rounded-full bg-brand/40 blur-3xl" />
      <div className="auth-float absolute -right-20 bottom-0 size-[28rem] rounded-full bg-accent/30 blur-3xl" style={{ animationDelay: "-3s" }} />
      <div className="auth-float absolute left-1/2 top-0 size-72 rounded-full bg-sky-400/20 blur-3xl" style={{ animationDelay: "-5s" }} />

      {/* flight route + plane that follows the same path at any screen size */}
      <svg viewBox="0 0 1000 600" preserveAspectRatio="xMidYMid slice" className="auth-route absolute inset-0 size-full" fill="none">
        <path id="auth-route" d={ROUTE} stroke="white" strokeOpacity="0.45" strokeWidth="2" strokeLinecap="round" className="auth-dash" />
        <circle cx="0" cy="535" r="6" fill="#62ac1e" />
        <circle cx="620" cy="230" r="6" fill="#62ac1e" />
        <g>
          {/* simple plane silhouette pointing along +x */}
          <path d="M16 0 L-6 -6 L-3 0 L-6 6 Z M-2 -1.5 L-8 -14 L-4 -14 L4 -1.5 Z M-2 1.5 L-8 14 L-4 14 L4 1.5 Z" fill="white" />
          <animateMotion dur="9s" repeatCount="indefinite" rotate="auto" keyPoints="0;1" keyTimes="0;1" calcMode="linear">
            <mpath href="#auth-route" />
          </animateMotion>
        </g>
      </svg>

      {/* drifting train along the bottom */}
      <div className="absolute inset-x-0 bottom-0 h-16 overflow-hidden opacity-60">
        <Train className="auth-drift absolute bottom-3 size-8 text-white/80" />
        <div className="absolute inset-x-0 bottom-2 h-px bg-white/30" />
      </div>
    </div>
  );
}

/** Marketing copy on the left of the screen (large screens only). */
export function AuthHero() {
  return (
    <div className="hidden h-full flex-col justify-between p-12 text-white lg:flex xl:p-16">
      <div className="auth-rise">
        <BrandLogo onDark priority />
      </div>

      <div className="max-w-lg">
        <p className="auth-rise mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-widest ring-1 ring-white/25 backdrop-blur" style={{ animationDelay: "0.1s" }}>
          <span className="relative flex size-2">
            <span className="auth-ring absolute inline-flex size-full rounded-full bg-accent" />
            <span className="relative inline-flex size-2 rounded-full bg-accent" />
          </span>
          Operations console
        </p>
        <h2 className="auth-rise text-4xl font-extrabold leading-tight xl:text-5xl" style={{ animationDelay: "0.2s" }}>
          Every journey,
          <br />
          <span className="bg-linear-to-r from-white to-accent bg-clip-text text-transparent">perfectly managed.</span>
        </h2>
        <ul className="mt-8 space-y-3">
          {highlights.map(({ icon: Icon, text }, i) => (
            <li
              key={text}
              className="auth-rise flex items-center gap-3 rounded-xl bg-white/10 px-4 py-3 text-sm font-medium ring-1 ring-white/15 backdrop-blur-sm"
              style={{ animationDelay: `${0.35 + i * 0.12}s` }}
            >
              <Icon className="size-5 shrink-0 text-accent" />
              {text}
            </li>
          ))}
        </ul>
      </div>

      <p className="auth-rise text-xs text-white/70" style={{ animationDelay: "0.8s" }}>
        Authorised personnel only. Activity on this portal is logged.
      </p>
    </div>
  );
}
