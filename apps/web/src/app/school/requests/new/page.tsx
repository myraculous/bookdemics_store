/** S-SCH-04 new request: name it, then choose how to add books. */
import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { schoolPage } from "@/lib/school";
import { newRequestAction } from "../../actions";

export const metadata: Metadata = { title: "New request" };
export const dynamic = "force-dynamic";
const input = "mt-1 min-h-11 w-full min-w-0 rounded-md border border-line bg-white px-3";

export default async function NewRequestPage() {
  const { org } = await schoolPage("/school/requests/new");
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl">Start a booklist</h1>
      <p className="mt-2 text-ink-500">For {org.orgName}. Nothing is sent to Bookdemics until you press Send.</p>
      <ActionForm action={newRequestAction} submit="Continue" className="mt-6 space-y-4 rounded-lg border border-line bg-white p-4">
        <input type="hidden" name="organisationId" value={org.organisationId} />
        <label className="block text-sm font-medium">Name for this list<input name="title" placeholder="JSS 1 booklist 2025/26" className={input} /></label>
        <label className="block text-sm font-medium">Needed by (optional)<input name="deadline" type="date" className={input} /></label>
        <fieldset>
          <legend className="text-sm font-medium">How would you like to add books?</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {[
              ["upload", "Upload a list", "Excel, CSV, Word, PDF or a photo"],
              ["paste", "Paste a list", "From WhatsApp, email or a document"],
              ["catalogue", "Pick from our catalogue", "Search by title, ISBN or class"],
            ].map(([v, l, h], i) => (
              <label key={v} className="flex cursor-pointer gap-2 rounded-md border border-line p-3 has-[:checked]:border-emerald-700 has-[:checked]:bg-emerald-50">
                <input type="radio" name="start" value={v} defaultChecked={i === 0} className="mt-1" />
                <span><span className="block font-medium">{l}</span><span className="block text-sm text-ink-500">{h}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
      </ActionForm>
    </div>
  );
}
