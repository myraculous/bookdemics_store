/** Delivery zones and pay-on-delivery eligibility (BR-POD, ADM). Admin only; changes are audited. */
import { getDb, schema } from "@bookdemics/db";
import { asc } from "drizzle-orm";
import type { Metadata } from "next";
import { staffPage } from "@/lib/staff";
import { zoneAction } from "../../actions";
import { Forbidden } from "../../forbidden";
import { ActionForm } from "../../ui";

export const metadata: Metadata = { title: "Delivery zones" };
export const dynamic = "force-dynamic";

const input = "min-h-11 w-full min-w-0 rounded-md border border-line px-3";

export default async function ZonesPage() {
  const ctx = await staffPage("admin", "/staff/settings/zones");
  if (ctx === "forbidden") return <Forbidden what="settings" />;
  const zones = await getDb().select().from(schema.deliveryZone).orderBy(asc(schema.deliveryZone.sort));
  return (
    <>
      <h1 className="text-3xl">Delivery zones</h1>
      <p className="mt-1 max-w-2xl text-sm text-ink-500">
        Fees apply to new checkouts straight away; existing orders keep the fee they were placed with. Pay on delivery only applies to delivery zones.
      </p>
      <ul className="mt-6 grid gap-4 lg:grid-cols-2">
        {zones.map((z) => (
          <li key={z.id} className="rounded-lg border border-line p-4">
            <h2 className="font-serif text-lg">{z.name}</h2>
            <p className="text-sm text-ink-500">{z.city} · {z.kind}</p>
            <ActionForm action={zoneAction} submit="Save zone" variant="secondary" className="mt-2 grid gap-2 sm:grid-cols-2">
              <input type="hidden" name="id" value={z.id} />
              <label className="text-sm">
                Fee (₦)
                <input name="fee" inputMode="decimal" defaultValue={(Number(z.feeKobo) / 100).toString()} className={input} />
              </label>
              <label className="text-sm">
                Delivery estimate
                <input name="eta" defaultValue={z.eta} className={input} />
              </label>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" name="active" defaultChecked={z.active} className="h-5 w-5" /> Offered at checkout
              </label>
              {z.kind === "delivery" ? (
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" name="podEligible" defaultChecked={z.podEligible} className="h-5 w-5" /> Pay on delivery allowed
                </label>
              ) : null}
            </ActionForm>
          </li>
        ))}
      </ul>
    </>
  );
}
