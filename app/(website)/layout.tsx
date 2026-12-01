import type { Metadata } from "next";
import { Raleway } from "next/font/google";
import { Footer } from "@/components/website/layout/Footer";
import { Header } from "@/components/website/layout/Header";
import { SideContact } from "@/components/website/layout/SideContact";
import { TopBar } from "@/components/website/layout/TopBar";
import { siteConfig } from "@/config/site";
import "@/styles/website.css";

const raleway = Raleway({ variable: "--font-raleway", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: siteConfig.name, template: `%s | ${siteConfig.name}` },
  description: siteConfig.description,
  icons: { icon: "/images/favicon.png" },
};

/** Root layout of the PUBLIC website. The admin portal has its own root layout. */
export default function WebsiteLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={raleway.variable}>
      {/* suppressHydrationWarning: browser extensions (e.g. Grammarly) inject attributes into <body> */}
      <body className="flex min-h-screen flex-col antialiased" suppressHydrationWarning>
        <TopBar />
        <Header />
        <main className="flex-1">{children}</main>
        <Footer />
        <SideContact />
      </body>
    </html>
  );
}
