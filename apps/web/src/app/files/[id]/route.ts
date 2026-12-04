import { NextResponse } from "next/server";
import { currentSession } from "@/lib/authz";
import { canReadAttachment } from "@/lib/files";
import { presignDownload } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const session = await currentSession();
  const row = await canReadAttachment(session?.user.id ?? null, id);
  // 404 for missing, unscanned, or not-permitted files alike (AC-09, SC-SEC-01).
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const url = await presignDownload(row.storageKey, row.filename);
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
}
