"use client";

import Link from "next/link";
import { api } from "@/lib/api";
import { useMe } from "@/lib/use-me";

/** Header links that follow the sign-in state. */
export function AccountNav() {
  const { me, loading } = useMe({ required: false });
  if (loading) return null;
  if (!me)
    return (
      <>
        <Link href="/sign-in">Sign in</Link>
        <Link className="btn btn-primary" href="/register">Join</Link>
      </>
    );
  return (
    <>
      {me.role === "AUTHOR" && <Link href="/account/author-profile">My profile</Link>}
      {me.role === "ILLUSTRATOR" && <Link href="/account/illustrator-profile">My profile</Link>}
      <Link href="/account">{me.displayName}</Link>
      <button
        className="btn btn-secondary"
        onClick={async () => {
          await api.signOut();
          // A full load clears any page state that belonged to the signed-in user.
          window.location.assign("/");
        }}
      >
        Sign out
      </button>
    </>
  );
}
