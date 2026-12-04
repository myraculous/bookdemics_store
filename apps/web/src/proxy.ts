/**
 * Request proxy (Next.js 16 "proxy", formerly middleware). Assigns a pseudonymous
 * visitor id and a 30-minute rolling session id, and records the session's first
 * touch (GRW-004, EV-session_started). No personal data is stored here.
 */
import { emitServerEvent, getDb, schema } from "@bookdemics/db";
import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { ANON_COOKIE, SESSION_COOKIE, SESSION_IDLE_S, touchFromUrl } from "@/lib/attribution";

export async function proxy(req: NextRequest) {
  const res = NextResponse.next();
  const secure = req.nextUrl.protocol === "https:";
  let anon = req.cookies.get(ANON_COOKIE)?.value;
  if (!anon || !/^[0-9a-f-]{36}$/.test(anon)) {
    anon = randomUUID();
    res.cookies.set(ANON_COOKIE, anon, { httpOnly: true, sameSite: "lax", secure, maxAge: 60 * 60 * 24 * 365, path: "/" });
  }
  let sess = req.cookies.get(SESSION_COOKIE)?.value;
  const isNewSession = !sess;
  sess ??= randomUUID();
  res.cookies.set(SESSION_COOKIE, sess, { httpOnly: true, sameSite: "lax", secure, maxAge: SESSION_IDLE_S, path: "/" });

  if (isNewSession) {
    const t = touchFromUrl(req.nextUrl, req.headers.get("referer"));
    const sessionId = sess;
    const anonymousId = anon;
    // Best effort: attribution must never break page delivery.
    void (async () => {
      const db = getDb();
      await db.transaction(async (tx) => {
        await tx
          .insert(schema.touch)
          .values({
            anonymousId,
            sessionId,
            source: t.source,
            medium: t.medium,
            campaign: t.campaign,
            referralCode: t.referral_code,
            landingPath: t.landing_path,
          })
          .onConflictDoNothing();
        await emitServerEvent(tx, {
          name: "session_started",
          eventId: `session_started:${sessionId}`,
          anonymousId,
          channel: t.landing_path.startsWith("/staff") ? "staff" : t.landing_path.startsWith("/school") ? "portal" : "public",
          props: { landing_path: t.landing_path, source: t.source, medium: t.medium, campaign: t.campaign, referral_code: t.referral_code },
          attribution: { first_touch: t, last_touch: t },
        });
      });
    })().catch((err) => console.error("[proxy] touch", err));
  }
  return res;
}

export const config = {
  // Pages only: skip APIs, Next internals, static files and private file downloads.
  matcher: ["/((?!api|_next|files|favicon.ico|robots.txt|sitemap.xml|.*\\.[a-z0-9]+$).*)"],
};
