import { CreditCard, Mail, MessageCircle, Phone } from "lucide-react";
import { siteConfig } from "@/config/site";
import { routes } from "@/config/routes";

const links = [
  { label: "Call", text: siteConfig.phones[0].display, href: `tel:${siteConfig.phones[0].tel}`, icon: Phone, color: "bg-violet-600" },
  { label: "WhatsApp", text: "WhatsApp", href: `https://wa.me/${siteConfig.whatsapp}`, icon: MessageCircle, color: "bg-green-600" },
  { label: "Email", text: "Email", href: `mailto:${siteConfig.email}`, icon: Mail, color: "bg-brand" },
  { label: "Payment", text: "Payment", href: routes.payment, icon: CreditCard, color: "bg-orange-500" },
];

/** Floating contact buttons on the right edge (hidden on small screens). */
export function SideContact() {
  return (
    <nav aria-label="Quick contact" className="fixed right-0 top-1/2 z-40 hidden -translate-y-1/2 flex-col gap-2 lg:flex">
      {links.map(({ label, text, href, icon: Icon, color }) => (
        <a
          key={label}
          href={href}
          className={`${color} group flex h-11 items-center gap-2 rounded-l-full pl-4 pr-3 text-sm font-semibold text-white shadow-md transition-all`}
        >
          <span className="max-w-0 overflow-hidden whitespace-nowrap transition-all duration-300 group-hover:max-w-40">{text}</span>
          <Icon className="size-5 shrink-0" aria-label={label} />
        </a>
      ))}
    </nav>
  );
}
