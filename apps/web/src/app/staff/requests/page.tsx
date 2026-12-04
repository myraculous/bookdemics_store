/** S-STF-01 request queue tabs (STF-001, STF-003) with ageing and search by school or number. */
import { formatLagosDateTime } from "@bookdemics/core";
import { getDb, requestsForStaff, STAFF_QUEUES } from "@bookdemics/db";
import { EmptyState } from "@bookdemics/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { RequestStatus } from "@/components/request-bits";
import { INTAKE_LABEL, STAFF_REQUEST_STATUS_LABEL } from "@/lib/request-labels";
import { staffPage } from "@/lib/staff";
import { Forbidden } from "../forbidden";

export const metadata: Metadata = { title: "Requests" };
export const dynamic = "force-dynamic";

const TABS: Array<[keyof typeof STAFF_QUEUES | "all", string]> = [
  ["new", "New"],
  ["in_review", "In review"],
  ["clarifications", "Waiting on school answer"],
  ["awaiting_school", "Waiting on school confirmation"],
  ["confirmed", "Confirmed"],
  ["all", "All"],
];

function age(from: Date) {
  const h = Math.floor((Date.now() - from.getTime()) / 3_600_000);
  return h < 1 ? "under 1 h" : h < 48 ? `${h} h` : `${Math.floor(h / 24)} days`;
}

export default async function StaffRequestsPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string }> }) {
  const ctx = await staffPage(undefined, "/staff/requests");
  if (ctx === "forbidden") return <Forbidden />;
  const { tab = "new", q = "" } = await searchParams;
  const key = (TABS.find(([k]) => k === tab)?.[0] ?? "new") as keyof typeof STAFF_QUEUES | "all";
  const db = getDb();
  const [rows, ...counts] = await Promise.all([requestsForStaff(db, key, q), ...TABS.filter(([k]) => k !== "all").map(([k]) => requestsForStaff(db, k as keyof typeof STAFF_QUEUES))]);
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl">School requests</h1>
        <Link href="/staff/requests/new" className="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-4 font-medium text-white">New request from WhatsApp</Link>
      </div>
      <form className="mt-4 flex flex-wrap gap-2" role="search">
        <input type="hidden" name="tab" value={key} />
        <label htmlFor="q" className="sr-only">Search requests</label>
        <input id="q" name="q" defaultValue={q} placeholder="School name or R-number" className="min-h-11 w-full min-w-0 rounded-md border border-line px-3 sm:w-80" />
        <button className="min-h-11 rounded-md border border-line px-4">Search</button>
      </form>
      <nav aria-label="Request queues" className="mt-4 flex gap-2 overflow-x-auto pb-2">
        {TABS.map(([k, label], i) => (
          <Link key={k} href={`/staff/requests?tab=${k}`} aria-current={k === key ? "page" : undefined} className={k === key ? "whitespace-nowrap rounded-full bg-ink-900 px-3 py-1 text-sm text-white" : "whitespace-nowrap rounded-full border border-line px-3 py-1 text-sm"}>
            {label} {k !== "all" ? <span className="tabular">{counts[i]?.length ?? 0}</span> : null}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <div className="mt-6"><EmptyState title="Nothing here" body="Requests in this state will appear here." /></div>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
          {rows.map((r) => (
            <li key={r.ref}>
              <Link href={`/staff/requests/${r.ref}`} className="grid gap-1 p-3 hover:bg-ivory-50 md:grid-cols-[1fr_auto] md:items-center">
                <span className="min-w-0">
                  <span className="font-medium tabular">{r.ref}</span> · {r.school} {r.orgStatus === "pending" ? <span className="text-xs text-amber-700">(new school, not approved)</span> : null}
                  <span className="block text-sm text-ink-500">
                    {r.title} · {r.lineCount} lines{r.reviewCount ? ` · ${r.reviewCount} to check` : ""} · {INTAKE_LABEL[r.intakeSource]} · waiting {age(r.updatedAt)} · updated {formatLagosDateTime(r.updatedAt)}
                  </span>
                </span>
                <RequestStatus status={r.status} labels={STAFF_REQUEST_STATUS_LABEL} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
