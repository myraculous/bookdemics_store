import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { HttpError } from "./authz";

/** Map thrown errors to JSON responses. Unknown IDs and foreign records are 404 (no existence leak). */
export function errorResponse(err: unknown) {
  if (err instanceof HttpError) return NextResponse.json({ error: err.message }, { status: err.status });
  if (err instanceof ZodError) return NextResponse.json({ error: "Invalid input", issues: err.issues }, { status: 400 });
  console.error(err);
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
}
