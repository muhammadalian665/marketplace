"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { api } from "@/lib/api";
import { AuthCard } from "@/components/auth-card";
import { describeError, FormMessage } from "@/components/form";

/** FR-AUTH-02: opened from the emailed link; the token works once, for 24 hours. */
function Verify() {
  const token = useSearchParams().get("token");
  const [state, setState] = useState<"working" | "done" | "failed">("working");
  const [message, setMessage] = useState("");
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return; // strict mode runs effects twice; the token is single-use
    sent.current = true;
    if (!token) {
      setState("failed");
      setMessage("This link is missing its token.");
      return;
    }
    api.verifyEmail(token).then(
      () => setState("done"),
      (e) => {
        setState("failed");
        setMessage(describeError(e).fields.token ?? describeError(e).message);
      },
    );
  }, [token]);

  if (state === "working") return <Text role="status">Confirming your email…</Text>;
  if (state === "done")
    return (
      <VStack gap={4} hAlign="stretch">
        <FormMessage ok="Your email is confirmed." />
        <Button label="Continue" variant="primary" size="lg" href="/account" />
      </VStack>
    );
  return <FormMessage error={message} />;
}

export default function VerifyEmailPage() {
  return (
    <AuthCard title="Confirm your email">
      <Suspense fallback={<Text>Loading…</Text>}>
        <Verify />
      </Suspense>
    </AuthCard>
  );
}
