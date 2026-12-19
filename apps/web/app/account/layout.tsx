"use client";

import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Layout, LayoutContent, LayoutPanel, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { useMe } from "@/lib/use-me";

/** The settings template frame for every account page: a rail of pages beside the content. */
export default function AccountLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isNarrow = useMediaQuery("(max-width: 768px)");
  const { me } = useMe({ required: false });

  const pages = [
    { href: "/account", label: "Account" },
    { href: "/account/security", label: "Security" },
    { href: "/account/emails", label: "Emails" },
    { href: "/account/privacy", label: "Privacy" },
    ...(me?.role === "AUTHOR" ? [{ href: "/account/author-profile", label: "Author profile" }] : []),
    ...(me?.role === "ILLUSTRATOR"
      ? [
          { href: "/account/illustrator-profile", label: "Illustrator profile" },
          { href: "/account/portfolio", label: "Portfolio" },
        ]
      : []),
  ];

  return (
    <Layout
      height="auto"
      contentWidth={1200}
      start={
        isNarrow ? undefined : (
          <LayoutPanel hasDivider={false} width={240} padding={2}>
            <nav aria-label="Account">
              <List density="balanced">
                {pages.map((p) => (
                  <ListItem key={p.href} label={p.label} href={p.href} isSelected={p.href === pathname} aria-current={p.href === pathname ? "page" : undefined} />
                ))}
              </List>
            </nav>
          </LayoutPanel>
        )
      }
      content={
        <LayoutContent padding={4}>
          <VStack gap={4}>
            {isNarrow && (
              <VStack hAlign="center">
                <TabList value={pathname} onChange={(href: string) => router.push(href)}>
                  {pages.map((p) => <Tab key={p.href} value={p.href} label={p.label} />)}
                </TabList>
              </VStack>
            )}
            {children}
          </VStack>
        </LayoutContent>
      }
    />
  );
}
