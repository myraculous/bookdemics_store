/**
 * DF-06 invitation landing (S-AUTH-01 with invitation banner). Opening records EV-school_invite_opened once.
 * After phone sign-in the invitation is accepted and the contact lands on the request itself.
 */
import { getDb, openInvitation } from "@bookdemics/db";
import { InlineAlert } from "@bookdemics/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { currentSession } from "@/lib/authz";
import { InviteContinue } from "./invite-continue";

export const metadata: Metadata = { title: "Your invitation", robots: { index: false } };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  invite_used: "This invitation has already been used by someone else. Ask your school admin or Bookdemics to invite you.",
  invite_expired: "This invitation has expired. Ask Bookdemics to send you a new link.",
  invite_invalid: "This invitation link isn't valid. Ask Bookdemics for a new one.",
};

export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const { token } = await params;
  const { error } = await searchParams;
  const state = await openInvitation(getDb(), token);
  const session = await currentSession();
  const shell = (body: React.ReactNode) => (
    <main id="main" className="mx-auto max-w-md px-4 py-12">
      <Link href="/" className="font-serif text-2xl text-ink-900">Bookdemics</Link>
      {body}
    </main>
  );
  if (state.kind !== "valid" && state.kind !== "accepted") {
    return shell(
      <div className="mt-8">
        <h1 className="text-3xl">This link doesn&apos;t work</h1>
        <p className="mt-2 text-ink-500">{state.kind === "expired" ? ERRORS.invite_expired : ERRORS.invite_invalid}</p>
        <p className="mt-4"><a className="text-emerald-700 underline" href="https://wa.me/">Message Bookdemics on WhatsApp</a></p>
      </div>,
    );
  }
  const inv = state.invitation;
  return shell(
    <>
      <div className="mt-8 rounded-lg border border-emerald-700/40 bg-emerald-50 p-4" role="status">
        <p className="font-medium text-emerald-700">
          You&apos;ve been invited to {state.orgName} by Bookdemics{state.requestRef ? ` to review Request ${state.requestRef}` : ""}.
        </p>
      </div>
      {error ? <div className="mt-4"><InlineAlert tone="error" title="We couldn't add you">{ERRORS[error] ?? ERRORS.invite_invalid}</InlineAlert></div> : null}
      <h1 className="mt-6 text-3xl">{session ? "Continue" : "Sign in to continue"}</h1>
      {session ? (
        <div className="mt-4">
          <p className="text-ink-500">Signed in as {(session.user as { phoneNumber?: string | null }).phoneNumber ?? session.user.email}.</p>
          <InviteContinue token={token} />
        </div>
      ) : (
        <div className="mt-4">
          <p className="mb-4 text-ink-500">Use your phone number. If you&apos;re new, this creates your account.</p>
          <InviteContinue token={token} needsSignIn defaultPhone={state.kind === "valid" ? (inv.phone ?? "") : ""} />
        </div>
      )}
      <PhoneHint />
    </>,
  );
}

function PhoneHint() {
  return <p className="mt-8 text-sm text-ink-500">Having trouble? Reply to Bookdemics on WhatsApp and we&apos;ll help.</p>;
}

