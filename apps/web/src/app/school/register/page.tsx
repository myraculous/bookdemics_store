/** SC-SCH-01 school registration (SCH-002). Sign in with an email code first, then tell us about the school. */
import { getDb, schoolMemberships } from "@bookdemics/db";
import { isPlaceholderName } from "@/lib/school";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { EmailCodeSignIn } from "@/components/email-code-sign-in";
import { currentSession } from "@/lib/authz";
import { registerSchoolAction } from "../actions";

export const metadata: Metadata = { title: "Register your school" };
export const dynamic = "force-dynamic";

const input = "mt-1 min-h-11 w-full min-w-0 rounded-md border border-line bg-white px-3";

export default async function RegisterPage() {
  const s = await currentSession();
  if (s && (await schoolMemberships(getDb(), s.user.id)).length) redirect("/school");
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-3xl">Register your school</h1>
      <p className="mt-2 text-ink-500">Takes two minutes. You can start a booklist straight away; we approve new schools within one working day.</p>
      {!s ? (
        <section className="mt-6 rounded-lg border border-line bg-white p-4">
          <h2 className="font-serif text-xl">1. Your email address</h2>
          <div className="mt-3"><EmailCodeSignIn next="/school/register" /></div>
        </section>
      ) : (
        <section className="mt-6 rounded-lg border border-line bg-white p-4">
          <h2 className="font-serif text-xl">About your school</h2>
          <ActionForm action={registerSchoolAction} submit="Register school" className="mt-3 space-y-3">
            <label className="block text-sm font-medium">Your name<input name="contactName" autoComplete="name" defaultValue={isPlaceholderName(s.user.name) ? "" : s.user.name} className={input} /></label>
            <label className="block text-sm font-medium">Your role at the school (optional)<input name="jobTitle" placeholder="Bursar, Head teacher, Admin officer" className={input} /></label>
            <label className="block text-sm font-medium">School name<input name="schoolName" className={input} /></label>
            <fieldset>
              <legend className="text-sm font-medium">Levels you teach</legend>
              <div className="mt-1 flex flex-wrap gap-3">
                {[["nursery", "Nursery"], ["primary", "Primary"], ["jss", "Junior secondary"], ["ss", "Senior secondary"]].map(([v, l]) => (
                  <label key={v} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="levels" value={v} className="h-5 w-5" /> {l}</label>
                ))}
              </div>
            </fieldset>
            <label className="block text-sm font-medium">Street address (optional)<input name="addressLine" className={input} /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium">Area (optional)<input name="area" className={input} /></label>
              <label className="block text-sm font-medium">City<input name="city" defaultValue="Abuja" className={input} /></label>
            </div>
            <label className="block text-sm font-medium">School email (optional)<input name="email" type="email" className={input} /></label>
          </ActionForm>
        </section>
      )}
    </div>
  );
}
