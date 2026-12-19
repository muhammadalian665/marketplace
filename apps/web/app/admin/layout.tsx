"use client";

import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Layout, LayoutContent, LayoutPanel, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { Text } from "@astryxdesign/core/Text";
import { useMe } from "@/lib/use-me";

/** Admin frame: a rail of admin pages; only administrators who passed MFA see content (SAD 14). */
export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isNarrow = useMediaQuery("(max-width: 768px)");
  const { me } = useMe();

  const pages = [
    { href: "/admin", label: "Dashboard" },
    { href: "/admin/reviews", label: "Illustrator reviews" },
    { href: "/admin/media", label: "Images to review" },
    { href: "/admin/reports", label: "Reports" },
    { href: "/admin/users", label: "Users" },
    { href: "/admin/reference", label: "Reference data" },
  ];
  if (me && me.role !== "ADMINISTRATOR") return <Text>This area is for administrators.</Text>;


  return (
    <Layout
      height="auto"
      contentWidth={1200}
      start={
        isNarrow ? undefined : (
          <LayoutPanel hasDivider={false} width={240} padding={2}>
            <nav aria-label="Administration">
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
