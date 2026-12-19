"use client";

import { Bell, BookOpen, Compass, Heart, ShieldCheck, LogOut, MessagesSquare, Palette, Send, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack } from "@astryxdesign/core/Layout";
import { TopNavItem } from "@astryxdesign/core/TopNav";
import { api } from "@/lib/api";
import { useMe } from "@/lib/use-me";

/** Bell with the unread count; refreshed on navigation and every minute. */
function NotificationsLink() {
  const [unread, setUnread] = useState(0);
  const pathname = usePathname();
  useEffect(() => {
    const load = () => api.notifications().then((r) => setUnread(r.unread), () => undefined);
    void load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [pathname]);
  return <TopNavItem label={unread > 0 ? `Notifications (${unread})` : "Notifications"} href="/notifications" icon={<Icon icon={Bell} />} />;
}

/** Header links that follow the sign-in state. */
export function AccountNav() {
  const { me, loading } = useMe({ required: false });
  if (loading) return null;
  if (!me)
    return (
      <HStack gap={2} vAlign="center">
        <TopNavItem label="Find projects" href="/projects" icon={<Icon icon={Compass} />} />
        <TopNavItem label="Find illustrators" href="/illustrators" icon={<Icon icon={Palette} />} />
        <TopNavItem label="Sign in" href="/sign-in" />
        <Button label="Join" variant="primary" href="/register" />
      </HStack>
    );
  return (
    <HStack gap={2} vAlign="center">
      {me.role === "AUTHOR" && <TopNavItem label="Find illustrators" href="/illustrators" icon={<Icon icon={Compass} />} />}
      {me.role === "AUTHOR" && <TopNavItem label="My projects" href="/my-projects" icon={<Icon icon={BookOpen} />} />}
      {me.role === "AUTHOR" && <TopNavItem label="My profile" href="/account/author-profile" icon={<Icon icon={Palette} />} />}
      {me.role === "ILLUSTRATOR" && <TopNavItem label="Find projects" href="/projects" icon={<Icon icon={Compass} />} />}
      {me.role === "ILLUSTRATOR" && <TopNavItem label="My applications" href="/my-applications" icon={<Icon icon={Send} />} />}
      {me.role === "ILLUSTRATOR" && <TopNavItem label="My profile" href="/account/illustrator-profile" icon={<Icon icon={Palette} />} />}
      {me.role === "ADMINISTRATOR" && <TopNavItem label="Admin" href="/admin" icon={<Icon icon={ShieldCheck} />} />}
      {me.role !== "ADMINISTRATOR" && <TopNavItem label="Saved" href="/saved" icon={<Icon icon={Heart} />} />}
      {me.role !== "ADMINISTRATOR" && <NotificationsLink />}
      {me.role !== "ADMINISTRATOR" && <TopNavItem label="Messages" href="/messages" icon={<Icon icon={MessagesSquare} />} />}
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
