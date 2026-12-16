"use client";

import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/Layout";
import { TopNavItem } from "@astryxdesign/core/TopNav";
import { api } from "@/lib/api";
import { useMe } from "@/lib/use-me";

/** Header links that follow the sign-in state. */
export function AccountNav() {
  const { me, loading } = useMe({ required: false });
  if (loading) return null;
  if (!me)
    return (
      <HStack gap={2} vAlign="center">
        <TopNavItem label="Find projects" href="/projects" />
        <TopNavItem label="Sign in" href="/sign-in" />
        <Button label="Join" variant="primary" href="/register" />
      </HStack>
    );
  return (
    <HStack gap={2} vAlign="center">
      {me.role === "AUTHOR" && <TopNavItem label="My projects" href="/my-projects" />}
      {me.role === "AUTHOR" && <TopNavItem label="My profile" href="/account/author-profile" />}
      {me.role === "ILLUSTRATOR" && <TopNavItem label="Find projects" href="/projects" />}
      {me.role === "ILLUSTRATOR" && <TopNavItem label="My profile" href="/account/illustrator-profile" />}
      <TopNavItem label={me.displayName} href="/account" />
      <Button
        label="Sign out"
        onClick={async () => {
          await api.signOut();
          // A full load clears any page state that belonged to the signed-in user.
          window.location.assign("/");
        }}
      />
    </HStack>
  );
}
