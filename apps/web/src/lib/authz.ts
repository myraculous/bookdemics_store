/**
 * Authorisation helpers (ADR-002). Staff roles are checked on every staff route.
 * Organisation-scoped helpers arrive in SL-2 with the organisation tables.
 */
import { getDb, schema } from "@bookdemics/db";
import type { StaffRole } from "@bookdemics/db/schema";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { auth } from "./auth";

export async function currentSession() {
  return auth().api.getSession({ headers: await headers() });
}

export async function staffRolesFor(userId: string): Promise<StaffRole[]> {
  const rows = await getDb()
    .select({ role: schema.staffRole.role })
    .from(schema.staffRole)
    .where(eq(schema.staffRole.userId, userId));
  return rows.map((r) => r.role);
}

export function hasStaffRole(roles: StaffRole[], needed: StaffRole | StaffRole[]): boolean {
  if (roles.includes("admin")) return true;
  const list = Array.isArray(needed) ? needed : [needed];
  return list.some((r) => roles.includes(r));
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Throws 401/403; callers in route handlers map HttpError to a response. */
export async function requireStaff(needed?: StaffRole | StaffRole[]) {
  const s = await currentSession();
  if (!s) throw new HttpError(401, "Sign in required");
  const roles = await staffRolesFor(s.user.id);
  if (roles.length === 0 || (needed && !hasStaffRole(roles, needed))) throw new HttpError(403, "Not permitted");
  return { session: s, roles };
}
