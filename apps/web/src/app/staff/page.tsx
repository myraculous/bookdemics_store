/** S-STF-01 Work queue (STF-001): counts that link straight to the work. */
import { getDb, schema } from "@bookdemics/db";
import { and, count, eq, inArray, lt, sql } from "drizzle-orm";
import Link from "next/link";
import { LOW_STOCK_THRESHOLD } from "@bookdemics/core";
import { staffPage } from "@/lib/staff";
import { Forbidden } from "./forbidden";

export const dynamic = "force-dynamic";

export default async function StaffHome() {
  const ctx = await staffPage();
  if (ctx === "forbidden") return <Forbidden what="the Staff Console" />;
  const db = getDb();
  const o = schema.order;
  const n = async (q: Promise<Array<{ n: number }>>) => Number((await q)[0]?.n ?? 0);
  const r = schema.request;
  const [newRequests, clarifications, awaitingSchool, pendingSchools, toDispatch, partly, waiting, review, enquiries, lowStock] = await Promise.all([
    n(db.select({ n: count() }).from(r).where(eq(r.status, "submitted"))),
    n(db.select({ n: count() }).from(r).where(eq(r.status, "needs_clarification"))),
    n(db.select({ n: count() }).from(r).where(eq(r.status, "awaiting_school_confirmation"))),
    n(db.select({ n: count() }).from(schema.organisation).where(eq(schema.organisation.status, "pending"))),
    n(db.select({ n: count() }).from(o).where(inArray(o.status, ["confirmed", "preparing"]))),
    n(db.select({ n: count() }).from(o).where(eq(o.status, "partially_dispatched"))),
    n(db.select({ n: count() }).from(o).where(eq(o.status, "pending_payment"))),
    n(db.select({ n: count() }).from(o).where(eq(o.status, "payment_review"))),
    n(db.select({ n: count() }).from(schema.sourcingEnquiry).where(eq(schema.sourcingEnquiry.status, "new"))),
    n(
      db
        .select({ n: count() })
        .from(schema.stockLevel)
        .innerJoin(schema.edition, eq(schema.edition.id, schema.stockLevel.editionId))
        .where(and(eq(schema.edition.status, "active"), lt(sql`${schema.stockLevel.onHand} - ${schema.stockLevel.reserved}`, LOW_STOCK_THRESHOLD))),
    ),
  ]);
  const tiles = [
    { label: "New requests", n: newRequests, href: "/staff/requests?tab=new", hint: "Booklists sent from the School Portal" },
    { label: "Clarifications", n: clarifications, href: "/staff/requests?tab=clarifications", hint: "Waiting on a school's answer" },
    { label: "Awaiting school", n: awaitingSchool, href: "/staff/requests?tab=awaiting_school", hint: "Lists shared for the school to confirm" },
    { label: "Schools to approve", n: pendingSchools, href: "/staff/schools", hint: "Registered online, not yet approved" },
    { label: "To dispatch", n: toDispatch, href: "/staff/orders?status=to_dispatch", hint: "Confirmed or being prepared" },
    { label: "Partly sent", n: partly, href: "/staff/orders?status=partially_dispatched", hint: "Remaining copies to send" },
    { label: "Payment review", n: review, href: "/staff/orders?status=payment_review", hint: "Amount mismatch or late payment" },
    { label: "Waiting for payment", n: waiting, href: "/staff/orders?status=pending_payment", hint: "Bank transfers to match" },
    { label: "New enquiries", n: enquiries, href: "/staff/enquiries", hint: "Books we need to source" },
    { label: "Low stock", n: lowStock, href: "/staff/stock?filter=low", hint: `Fewer than ${LOW_STOCK_THRESHOLD} available` },
  ];
  return (
    <>
      <h1 className="text-3xl">Work queue</h1>
      <p className="mt-1 text-sm text-ink-500">
        Signed in as {ctx.session.user.email} · roles: {ctx.roles.join(", ")}
      </p>
      <ul className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Queues">
        {tiles.map((t) => (
          <li key={t.label}>
            <Link href={t.href} className="block rounded-lg border border-line bg-white p-4 hover:border-emerald-700">
              <span className="flex items-baseline justify-between gap-2">
                <span className="font-medium text-ink-900">{t.label}</span>
                <span className={`tabular text-2xl ${t.n > 0 ? "text-emerald-700" : "text-ink-500"}`} data-testid={`queue-${t.label}`}>
                  {t.n}
                </span>
              </span>
              <span className="mt-1 block text-sm text-ink-500">{t.hint}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-8 text-sm text-ink-500">Quotes and invoice handoffs join this queue in the next slices.</p>
    </>
  );
}
