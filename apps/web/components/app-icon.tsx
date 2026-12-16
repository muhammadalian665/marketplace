"use client";

import {
  ArrowLeft, ArrowRight, BookHeart, BookOpen, Brush, CalendarDays, Compass, LibraryBig, LogOut, Palette,
  PenTool, Send, Sparkles, Trash2, UserRound, Wallet,
} from "lucide-react";
import { Icon } from "@astryxdesign/core/Icon";
import type { ComponentProps } from "react";

/** The product's icon set (Lucide), by name, so server components can use icons too. */
const ICONS = {
  arrowLeft: ArrowLeft, arrowRight: ArrowRight, bookHeart: BookHeart, bookOpen: BookOpen, brush: Brush,
  calendar: CalendarDays, compass: Compass, library: LibraryBig, logOut: LogOut, palette: Palette,
  penTool: PenTool, send: Send, sparkles: Sparkles, trash: Trash2, user: UserRound, wallet: Wallet,
} as const;

export type AppIconName = keyof typeof ICONS;

export function AppIcon({ name, ...rest }: { name: AppIconName } & Omit<ComponentProps<typeof Icon>, "icon">) {
  return <Icon icon={ICONS[name]} {...rest} />;
}
