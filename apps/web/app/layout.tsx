import type { Metadata } from "next";
import { AppShell } from "@astryxdesign/core/AppShell";
import { TopNav, TopNavHeading } from "@astryxdesign/core/TopNav";
import { AccountNav } from "@/components/account-nav";
import { Providers } from "@/components/providers";
import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import { Theme } from "@astryxdesign/core/theme";
import { showcaseTheme } from "@/themes/showcase/showcase";
import "@/themes/showcase/showcase.css";
// Self-hosted fonts for the Showcase theme: no request to a third-party font server.
import "@fontsource-variable/bricolage-grotesque/index.css";
import "@fontsource-variable/inter/index.css";

export const metadata: Metadata = {
  title: { default: "Illustrated Book Marketplace", template: "%s · Illustrated Book Marketplace" },
  description: "Children's book authors find the right illustrator.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body>
        <Theme theme={showcaseTheme} mode="dark">
        <Providers>
          <AppShell
            height="fill"
            contentPadding={6}
            topNav={
              <TopNav
                label="Main"
                heading={<TopNavHeading heading="Illustrated Book Marketplace" headingHref="/" />}
                endContent={<AccountNav />}
              />
            }
          >
            {children}
          </AppShell>
        </Providers>
        </Theme>
      </body>
    </html>
  );
}
