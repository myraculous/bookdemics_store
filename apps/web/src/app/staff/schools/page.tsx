/** Schools list with approval (SCH-002). */
import { formatLagosDateTime } from "@bookdemics/core";
import { findSchools, getDb } from "@bookdemics/db";
import type { Metadata } from "next";
import { hasStaffRole } from "@/lib/authz";
import { staffPage } from "@/lib/staff";
import { Forbidden } from "../forbidden";
import { schoolStatusAction } from "../request-actions";

export const metadata: Metadata = { title: "Schools" };
export const dynamic = "force-dynamic";

export default async function SchoolsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const ctx = await staffPage(undefined, "/staff/schools");
  if (ctx === "forbidden") return <Forbidden />;
  const { q = "" } = await searchParams;
  const can = hasStaffRole(ctx.roles, ["sales_sourcing", "admin"]);
  const rows = await findSchools(getDb(), q, 100);
  rows.sort((a, b) => (a.status === "pending" ? -1 : 0) - (b.status === "pending" ? -1 : 0));
  return (
    <>
      <h1 className="text-3xl">Schools</h1>
      <form className="mt-4 flex gap-2" role="search">
        <label htmlFor="q" className="sr-only">Find a school</label>
        <input id="q" name="q" defaultValue={q} placeholder="School name" className="min-h-11 w-full min-w-0 rounded-md border border-line px-3 sm:w-80" />
        <button className="min-h-11 rounded-md border border-line px-4">Find</button>
      </form>
      <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
        {rows.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
            <span>
              <span className="font-medium">{s.name}</span> <span className={`text-xs ${s.status === "pending" ? "text-amber-700" : "text-ink-500"}`}>{s.status}</span>
              <span className="block text-sm text-ink-500">{s.city} · {s.createdByType === "staff" ? "added by staff" : "registered online"} · {formatLagosDateTime(s.createdAt)}</span>
            </span>
            {can && s.status !== "active" ? (
              <form action={schoolStatusAction}><input type="hidden" name="organisationId" value={s.id} /><input type="hidden" name="status" value="active" /><button className="min-h-11 rounded-md bg-emerald-700 px-4 text-white">Approve</button></form>
            ) : null}
            {can && s.status === "active" ? (
              <form action={schoolStatusAction}><input type="hidden" name="organisationId" value={s.id} /><input type="hidden" name="status" value="suspended" /><button className="min-h-11 rounded-md border border-line px-3 text-sm">Suspend</button></form>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}
