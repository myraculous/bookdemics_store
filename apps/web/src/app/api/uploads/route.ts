/**
 * Two-step private upload (ADR-003):
 *  POST { filename, bytes }          → creates attachment (pending_upload) + presigned PUT
 *  PUT  { attachmentId }             → finalise: verify size + magic bytes, mark clean/rejected
 * Malware scanning hooks in here once configured; until then files go straight to clean.
 */
import { checkDeclaredUpload, sniffMatches } from "@bookdemics/core";
import { getDb, schema } from "@bookdemics/db";
import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, currentSession } from "@/lib/authz";
import { errorResponse } from "@/lib/http";
import { objectSize, presignUpload, readHead } from "@/lib/storage";

export const runtime = "nodejs";

const createBody = z.object({ filename: z.string().min(1).max(200), bytes: z.number().int().positive() });
const finaliseBody = z.object({ attachmentId: z.string().uuid() });

export async function POST(req: Request) {
  try {
    const session = await currentSession();
    if (!session) throw new HttpError(401, "Sign in required");
    const input = createBody.parse(await req.json());
    const check = checkDeclaredUpload(input.filename, input.bytes);
    if (!check.ok) return NextResponse.json({ error: check.reason }, { status: 422 });
    const storageKey = `uploads/${randomUUID()}`;
    const [row] = await getDb()
      .insert(schema.attachment)
      .values({
        storageKey,
        filename: input.filename,
        mime: check.mime,
        bytes: input.bytes,
        kind: check.kind,
        uploadedBy: session.user.id,
      })
      .returning({ id: schema.attachment.id });
    const uploadUrl = await presignUpload(storageKey, check.mime, input.bytes);
    return NextResponse.json({ attachmentId: row!.id, uploadUrl, headers: { "Content-Type": check.mime } });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function PUT(req: Request) {
  try {
    const session = await currentSession();
    if (!session) throw new HttpError(401, "Sign in required");
    const { attachmentId } = finaliseBody.parse(await req.json());
    const db = getDb();
    const [row] = await db
      .select()
      .from(schema.attachment)
      .where(and(eq(schema.attachment.id, attachmentId), eq(schema.attachment.uploadedBy, session.user.id)));
    if (!row) throw new HttpError(404, "Not found");
    if (row.status !== "pending_upload") return NextResponse.json({ status: row.status });
    const [size, head] = await Promise.all([objectSize(row.storageKey), readHead(row.storageKey)]);
    const ok = size === row.bytes && sniffMatches(row.filename, head);
    const status = ok ? "clean" : "rejected";
    await db
      .update(schema.attachment)
      .set({ status, finalisedAt: new Date() })
      .where(and(eq(schema.attachment.id, row.id), eq(schema.attachment.status, "pending_upload")));
    return NextResponse.json({ status }, { status: ok ? 200 : 422 });
  } catch (err) {
    return errorResponse(err);
  }
}
