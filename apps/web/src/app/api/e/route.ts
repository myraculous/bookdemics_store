/**
 * Client UI events (ADR-010). Only events marked client-side in the dictionary are
 * accepted; properties pass the allowlist; business events must come from the server.
 */
import { AnalyticsValidationError, EVENTS, isEventName, sanitiseEvent } from "@bookdemics/core";
import { enqueueOutbox, getDb } from "@bookdemics/db";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ANON_COOKIE } from "@/lib/attribution";

export const runtime = "nodejs";

const body = z.object({
  events: z
    .array(
      z.object({
        name: z.string().max(64),
        eventId: z.string().uuid(),
        device: z.enum(["mobile", "desktop"]).optional(),
        props: z.record(z.string(), z.union([z.string().max(200), z.number(), z.boolean(), z.null()])),
      }),
    )
    .max(20),
});

export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid events" }, { status: 400 });
  const anonymousId = (await cookies()).get(ANON_COOKIE)?.value ?? null;
  const db = getDb();
  let accepted = 0;
  for (const e of parsed.data.events) {
    if (!isEventName(e.name) || EVENTS[e.name].side !== "client") continue;
    try {
      const clean = sanitiseEvent({ ...e, anonymousId, channel: "public" }, "client");
      await enqueueOutbox(db, "analytics", clean.eventId, { ...clean, occurredAt: new Date().toISOString() });
      accepted++;
    } catch (err) {
      if (!(err instanceof AnalyticsValidationError)) throw err;
    }
  }
  return NextResponse.json({ accepted });
}
