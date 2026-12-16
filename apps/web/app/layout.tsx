import type { Metadata } from "next";
import { AppShell } from "@astryxdesign/core/AppShell";
import { TopNav, TopNavHeading } from "@astryxdesign/core/TopNav";
import { AccountNav } from "@/components/account-nav";
import { Providers } from "@/components/providers";
import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import { Theme } from "@astryxdesign/core/theme";
import { storybookTheme } from "@/themes/storybook/storybook";
import "@/themes/storybook/storybook.css";

export const metadata: Metadata = {
  title: { default: "Illustrated Book Marketplace", template: "%s · Illustrated Book Marketplace" },
  description: "Children's book authors find the right illustrator.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600..900&family=Nunito:wght@400..900&display=swap"
        />
      </head>
      <body>
        <Theme theme={storybookTheme} mode="light">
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
