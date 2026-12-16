import type { Metadata } from "next";
import Link from "next/link";
import { AccountNav } from "@/components/account-nav";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Illustrated Book Marketplace", template: "%s · Illustrated Book Marketplace" },
  description: "Children's book authors find the right illustrator.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body>
        <a className="skip-link" href="#main">Skip to content</a>
        <header className="site-header">
          <nav aria-label="Main">
            <Link className="brand" href="/">Illustrated Book Marketplace</Link>
            <AccountNav />
          </nav>
        </header>
        <main id="main">{children}</main>
      </body>
    </html>
  );
}
