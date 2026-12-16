"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError, type Me } from "./api";

/**
 * The signed-in account. Redirects to sign-in on 401, and to the MFA step when the
 * session still owes it (403 from SessionGuard, FR-AUTH-05).
 */
export function useMe(opts: { required?: boolean } = { required: true }) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      const m = await api.me();
      setMe(m);
      if (opts.required && m.mfaRequired && !m.mfaVerified) router.replace(m.mfaEnabled ? "/sign-in/mfa" : "/account/security?enrol=1");
    } catch (e) {
      setMe(null);
      if (opts.required && e instanceof ApiError && e.status === 401) router.replace("/sign-in");
    } finally {
      setLoading(false);
    }
  }, [opts.required, router]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { me, loading, reload };
}
