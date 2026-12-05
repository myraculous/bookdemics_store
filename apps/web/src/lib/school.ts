/** School Portal guards (SCH-005, ADR-002). Every portal page resolves access through schoolMemberships. */
import { getDb, NotFoundError, schoolMemberships, type OrgAccess } from "@bookdemics/db";
import { notFound, redirect } from "next/navigation";
import { currentSession } from "./authz";

export async function schoolSession(next: string) {
  const s = await currentSession();
  if (!s) redirect(`/sign-in/code?next=${encodeURIComponent(next)}`);
  const orgs = await schoolMemberships(getDb(), s.user.id);
  return { session: s, orgs };
}

/** Signed in with at least one school; otherwise send them to register. */
export async function schoolPage(next: string): Promise<{ session: NonNullable<Awaited<ReturnType<typeof currentSession>>>; orgs: OrgAccess[]; org: OrgAccess }> {
  const { session, orgs } = await schoolSession(next);
  if (!orgs.length) redirect("/school/register");
  return { session, orgs, org: orgs[0]! };
}

/** Run a school read; any NotFoundError (missing or another school's) becomes a plain 404 (AC-09). */
export async function orNotFound<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (err) {
    if (err instanceof NotFoundError) notFound();
    throw err;
  }
}

/** Accounts created by a sign-in code start without a real name ("" or the old "Customer" placeholder). */
export function isPlaceholderName(name: string | null | undefined): boolean {
  return !name || name.trim() === "" || name === "Customer";
}
