import type { Metadata } from "next";
import { Raleway } from "next/font/google";
import { Toaster } from "@/components/admin/ui/Toaster";
import { QueryProvider } from "@/providers/QueryProvider";
import "@/styles/admin.css";

const raleway = Raleway({ variable: "--font-raleway", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s | JK Travels Admin" },
  robots: { index: false, follow: false },
};

/** Root layout of the ADMIN portal - fully separate from the public website. */
export default function AdminRootLayout({ children }: LayoutProps<"/admin">) {
  return (
    <html lang="en" className={raleway.variable}>
      {/* suppressHydrationWarning: browser extensions (e.g. Grammarly) inject attributes into <body> */}
      <body className="antialiased" suppressHydrationWarning>
        <QueryProvider>{children}</QueryProvider>
        <Toaster />
      </body>
    </html>
  );
}
