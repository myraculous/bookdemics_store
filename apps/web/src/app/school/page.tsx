/** S-SCH-01 portal home: what needs the school's action, then recent requests. */
import { formatLagosDateTime } from "@bookdemics/core";
import { getDb, requestsForSchool } from "@bookdemics/db";
import { EmptyState, InlineAlert } from "@bookdemics/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { RequestStatus } from "@/components/request-bits";
import { isPlaceholderName, schoolPage } from "@/lib/school";

export const metadata: Metadata = { title: "Home" };
export const dynamic = "force-dynamic";

const ACTION: Record<string, string> = {
  awaiting_school_confirmation: "Check and confirm the list we prepared",
  needs_clarification: "Answer a question from Bookdemics",
  draft: "Finish and send your list",
};

export default async function SchoolHome({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const { org, session } = await schoolPage("/school");
  const { welcome } = await searchParams;
  const requests = await requestsForSchool(getDb(), session.user.id, org.organisationId);
  const todo = requests.filter((r) => ACTION[r.status]);
  return (
    <>
      {welcome === "registered" ? (
        <InlineAlert tone="success" title={`${org.orgName} is registered`}>Start your first booklist below. We&apos;ll approve the school within one working day.</InlineAlert>
      ) : null}
      {org.orgStatus === "pending" ? (
        <div className="mt-4"><InlineAlert tone="info" title="Awaiting approval">You can prepare and send lists now. Quotes are sent once Bookdemics has approved your school.</InlineAlert></div>
      ) : null}
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-ink-500">{org.orgName}</p>
          <h1 className="text-3xl">Welcome, {isPlaceholderName(session.user.name) ? "there" : session.user.name.split(" ")[0]}</h1>
        </div>
        <Link href="/school/requests/new" className="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-5 font-medium text-white hover:bg-emerald-600">Start a booklist</Link>
      </div>
      <section className="mt-8">
        <h2 className="font-serif text-2xl">Needs your action</h2>
        {todo.length === 0 ? (
          <p className="mt-2 text-ink-500">Nothing waiting for you.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {todo.map((r) => (
              <li key={r.id}>
                <Link href={`/school/requests/${r.ref}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-700/30 bg-white p-4 hover:border-emerald-700">
                  <span>
                    <span className="font-medium text-ink-900">{ACTION[r.status]}</span>
                    <span className="block text-sm text-ink-500">{r.ref} · {r.title} · {r.lineCount} books</span>
                  </span>
                  <RequestStatus status={r.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="mt-8">
        <h2 className="font-serif text-2xl">Recent requests</h2>
        {requests.length === 0 ? (
          <div className="mt-3"><EmptyState title="No booklists yet" body="Send your list in any format: build it from our catalogue, upload Excel or Word, or paste it." action={<Link className="text-emerald-700 underline" href="/school/requests/new">Start a booklist</Link>} /></div>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-white">
            {requests.slice(0, 8).map((r) => (
              <li key={r.id}>
                <Link href={`/school/requests/${r.ref}`} className="flex flex-wrap items-center justify-between gap-2 p-3 hover:bg-ivory-50">
                  <span><span className="font-medium tabular">{r.ref}</span> {r.title}<span className="block text-sm text-ink-500">Updated {formatLagosDateTime(r.updatedAt)} · {r.lineCount} books</span></span>
                  <RequestStatus status={r.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
