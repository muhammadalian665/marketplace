"use client";

import { useEffect, useRef } from "react";
import type { Message } from "./api";

/**
 * Subscribes to new messages over server-sent events (SDD 7.2). EventSource reconnects by itself
 * and sends Last-Event-ID, so the API replays anything missed while the connection was down.
 */
export function useMessageStream(onMessage: (m: Message) => void): void {
  const handler = useRef(onMessage);
  handler.current = onMessage;
  useEffect(() => {
    const source = new EventSource("/api/v1/stream");
    const listener = (e: MessageEvent<string>) => handler.current(JSON.parse(e.data) as Message);
    source.addEventListener("message.created", listener);
    return () => {
      source.removeEventListener("message.created", listener);
      source.close();
    };
  }, []);
}
