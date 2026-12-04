/**
 * S-STF-01 Work queue — SL-0 shell with role check (STF-002). Queue tabs fill in from SL-1.
 */
import { EmptyState } from "@bookdemics/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { HttpError, requireStaff } from "@/lib/authz";

export const metadata: Metadata = { title: "Staff Console" };
export const dynamic = "force-dynamic";

const tabs = ["New requests", "Clarifications", "Sourcing", "Quotes to send", "Dispatch", "Invoice handoff", "Overdue"];

export default async function StaffHome() {
  let ctx;
  try {
    ctx = await requireStaff();
  } catch (err) {
    if (err instanceof HttpError && err.status === 401) redirect("/sign-in?next=/staff");
    return (
      <main id="main" className="mx-auto max-w-xl px-4 py-16">
        <h1 className="text-3xl">Staff Console</h1>
        <p className="mt-4 text-ink-500">Your account doesn&apos;t have Staff Console access. Ask an administrator to add a role.</p>
      </main>
    );
  }
  return (
    <div className="min-h-screen bg-white md:grid md:grid-cols-[220px_1fr]">
      <nav aria-label="Staff" className="border-b border-line bg-ivory-50 p-4 md:border-b-0 md:border-r">
        <p className="font-serif text-xl text-ink-900">Bookdemics</p>
        <p className="text-sm text-ink-500">Staff Console</p>
        <ul className="mt-3 flex gap-1 overflow-x-auto text-sm md:mt-6 md:block md:space-y-1">
          {["Queue", "Requests", "Quotes", "Orders", "Fulfilment", "Catalogue", "Stock", "Schools", "Finance", "Reports", "Settings"].map((n) => (
            <li key={n} className={n === "Queue" ? "whitespace-nowrap rounded bg-emerald-50 px-2 py-1.5 font-medium text-emerald-700" : "whitespace-nowrap px-2 py-1.5 text-ink-500"}>
              {n}
            </li>
          ))}
        </ul>
      </nav>
      <main id="main" className="p-4 md:p-8">
        <h1 className="text-3xl">Work queue</h1>
        <p className="mt-1 text-sm text-ink-500">
          Signed in as {ctx.session.user.email} · roles: {ctx.roles.join(", ")}
        </p>
        <div role="tablist" aria-label="Queues" className="mt-6 flex gap-2 overflow-x-auto border-b border-line pb-2">
          {tabs.map((t, i) => (
            <span key={t} role="tab" aria-selected={i === 0} className={i === 0 ? "whitespace-nowrap rounded-full bg-ink-900 px-3 py-1 text-sm text-white" : "whitespace-nowrap rounded-full border border-line px-3 py-1 text-sm"}>
              {t} <span className="tabular">0</span>
            </span>
          ))}
        </div>
        <div className="mt-8">
          <EmptyState title="Nothing waiting" body="New requests, quotes to send, dispatches and invoice handoffs will appear here as the store and portal come online." />
        </div>
      </main>
    </div>
  );
}
