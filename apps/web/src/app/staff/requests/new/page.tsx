/** S-STF-02 intake: pick or create the school, paste the message, attach files and voice notes. */
import { findSchools, getDb } from "@bookdemics/db";
import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { staffPage } from "@/lib/staff";
import { Forbidden } from "../../forbidden";
import { intakeAction } from "../../request-actions";

export const metadata: Metadata = { title: "New request" };
export const dynamic = "force-dynamic";
const input = "mt-1 min-h-11 w-full min-w-0 rounded-md border border-line bg-white px-3";

export default async function IntakePage() {
  const ctx = await staffPage("sales_sourcing", "/staff/requests/new");
  if (ctx === "forbidden") return <Forbidden what="intake" />;
  const schools = await findSchools(getDb(), "", 200);
  return (
    <>
      <h1 className="text-3xl">New request from a school</h1>
      <p className="mt-1 max-w-2xl text-ink-500">Paste the WhatsApp message (or type what they said on the phone) and attach any files or voice notes. We read the lines; you check them in the next step.</p>
      <ActionForm action={intakeAction} submit="Create request and read lines" className="mt-6 grid max-w-4xl gap-4 lg:grid-cols-2">
        <fieldset className="space-y-3 rounded-lg border border-line p-4">
          <legend className="px-1 font-serif text-lg">School</legend>
          <label className="block text-sm font-medium">
            Existing school
            <select name="organisationId" className={input} defaultValue="">
              <option value="">— New school —</option>
              {schools.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.city ?? "—"})</option>)}
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium">New school name<input name="newSchoolName" className={input} /></label>
            <label className="block text-sm font-medium">City<input name="newSchoolCity" defaultValue="Abuja" className={input} /></label>
          </div>
          <label className="block text-sm font-medium">
            Came in by
            <select name="source" className={input} defaultValue="whatsapp">
              <option value="whatsapp">WhatsApp</option>
              <option value="phone">Phone call</option>
              <option value="email">Email</option>
              <option value="walk_in">Walk-in</option>
            </select>
          </label>
          <label className="block text-sm font-medium">Request name<input name="title" placeholder="Primary 3 list 2025/26" className={input} /></label>
          <label className="block text-sm font-medium">Needed by (optional)<input name="deadline" type="date" className={input} /></label>
        </fieldset>
        <fieldset className="space-y-3 rounded-lg border border-line p-4">
          <legend className="px-1 font-serif text-lg">What they sent</legend>
          <label className="block text-sm font-medium">
            Pasted message
            <textarea name="pasted" rows={10} placeholder={"[12/09/2025, 10:14] Mrs Bello: *PRIMARY 3*\n[12/09/2025, 10:15] Mrs Bello: Bright Path English x 40"} className="mt-1 w-full min-w-0 rounded-md border border-line p-2 font-mono text-xs" />
          </label>
          <label className="block text-sm font-medium">
            Files and voice notes (up to 10)
            <input name="files" type="file" multiple accept=".xlsx,.csv,.docx,.txt,.pdf,.jpg,.jpeg,.png,.ogg,.opus,.m4a,.mp3,.aac,.wav" className="mt-1 block w-full min-w-0 text-sm" />
          </label>
          <p className="text-xs text-ink-500">Excel, CSV and Word files are read into lines automatically. PDFs, photos and voice notes are attached for you to read or listen to.</p>
        </fieldset>
      </ActionForm>
    </>
  );
}
