/**
 * Staff Console guards (STF-002). Pages call staffPage(); server actions call staffAction().
 * Every staff mutation re-checks the role on the server, never trusting the UI.
 */
import type { StaffRole } from "@bookdemics/db/schema";
import { redirect } from "next/navigation";
import { HttpError, requireStaff } from "./authz";

export type StaffCtx = Awaited<ReturnType<typeof requireStaff>>;

export async function staffPage(needed?: StaffRole | StaffRole[], next = "/staff"): Promise<StaffCtx | "forbidden"> {
  try {
    return await requireStaff(needed);
  } catch (err) {
    if (err instanceof HttpError && err.status === 401) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
    if (err instanceof HttpError && err.status === 403) return "forbidden";
    throw err;
  }
}

export async function staffAction(needed?: StaffRole | StaffRole[]) {
  return requireStaff(needed);
}

export type StaffActionState = { ok?: boolean; error?: string; message?: string } | null;
