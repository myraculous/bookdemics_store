/** S-SCH-02 requests list. */
import { formatBusinessDate, formatLagosDateTime } from "@bookdemics/core";
import { getDb, requestsForSchool } from "@bookdemics/db";
import { EmptyState } from "@bookdemics/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { RequestStatus } from "@/components/request-bits";
import { schoolPage } from "@/lib/school";

export const metadata: Metadata = { title: "Requests" };
export const dynamic = "force-dynamic";

export default async function RequestsPage() {
  const { org, session } = await schoolPage("/school/requests");
  const rows = await requestsForSchool(getDb(), session.user.id, org.organisationId);
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl">Requests</h1>
        <Link href="/school/requests/new" className="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-5 font-medium text-white">New request</Link>
      </div>
      {rows.length === 0 ? (
        <div className="mt-6"><EmptyState title="No requests yet" body="Your booklists and their progress appear here." /></div>
      ) : (
        <ul className="mt-6 divide-y divide-line rounded-lg border border-line bg-white">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/school/requests/${r.ref}`} className="grid gap-1 p-3 hover:bg-ivory-50 sm:grid-cols-[1fr_auto] sm:items-center">
                <span>
                  <span className="font-medium tabular">{r.ref}</span> · {r.title}
                  <span className="block text-sm text-ink-500">
                    {r.lineCount} books · updated {formatLagosDateTime(r.updatedAt)}
                    {r.deliveryDeadline ? ` · needed by ${formatBusinessDate(r.deliveryDeadline as never)}` : ""}
                  </span>
                </span>
                <RequestStatus status={r.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
