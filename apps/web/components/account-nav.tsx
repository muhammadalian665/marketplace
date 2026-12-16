"use client";

import { BookOpen, Compass, LogOut, Palette, UserRound } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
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
        <TopNavItem label="Illustrators" href="/illustrators" icon={<Icon icon={Palette} />} />
        <TopNavItem label="Find projects" href="/projects" icon={<Icon icon={Compass} />} />
        <TopNavItem label="Sign in" href="/sign-in" />
        <Button label="Join" variant="primary" href="/register" />
      </HStack>
    );
  return (
    <HStack gap={2} vAlign="center">
      {me.role === "AUTHOR" && <TopNavItem label="Illustrators" href="/illustrators" icon={<Icon icon={Palette} />} />}
      {me.role === "AUTHOR" && <TopNavItem label="My projects" href="/my-projects" icon={<Icon icon={BookOpen} />} />}
      {me.role === "AUTHOR" && <TopNavItem label="My profile" href="/account/author-profile" icon={<Icon icon={UserRound} />} />}
      {me.role === "ILLUSTRATOR" && <TopNavItem label="Find projects" href="/projects" icon={<Icon icon={Compass} />} />}
      {me.role === "ILLUSTRATOR" && <TopNavItem label="My profile" href="/account/illustrator-profile" icon={<Icon icon={Palette} />} />}
      <TopNavItem label={me.displayName} href="/account" icon={<Icon icon={UserRound} />} />
      <Button
        label="Sign out"
        icon={<Icon icon={LogOut} />}
        onClick={async () => {
          await api.signOut();
          // A full load clears any page state that belonged to the signed-in user.
          window.location.assign("/");
        }}
      />
    </HStack>
  );
}
