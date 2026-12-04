"use client";
import { useEffect } from "react";

type Props = { event: string; props: Record<string, string | number | boolean | null> };

/** Client UI events (ADR-010): sent once per mount via sendBeacon. */
export function Track({ event, props }: Props) {
  const key = JSON.stringify([event, props]);
  useEffect(() => {
    const body = JSON.stringify({
      events: [{ name: event, eventId: crypto.randomUUID(), device: window.innerWidth < 768 ? "mobile" : "desktop", props }],
    });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/e", new Blob([body], { type: "application/json" }));
    else void fetch("/api/e", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return null;
}
