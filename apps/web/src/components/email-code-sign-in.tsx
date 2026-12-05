"use client";
/**
 * S-AUTH-01 one-time-code sign-in / sign-up by email (D-019: email codes replace SMS to save cost).
 * New addresses get an account on first sign-in.
 */
import { Button, InlineAlert } from "@bookdemics/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

const field = "mt-1 min-h-11 w-full min-w-0 rounded-md border border-line bg-white px-3";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function EmailCodeSignIn({ next, defaultEmail = "", onSignedIn }: { next?: string; defaultEmail?: string; onSignedIn?: () => Promise<string | null> }) {
  const router = useRouter();
  const [email, setEmail] = useState(defaultEmail);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const to = email.trim().toLowerCase();
    if (!EMAIL.test(to)) return setError("Enter your email address, for example name@school.com.");
    setPending(true);
    const { error: err } = await authClient.emailOtp.sendVerificationOtp({ email: to, type: "sign-in" });
    setPending(false);
    if (err) return setError(err.status === 429 ? "Too many codes requested. Wait a minute and try again." : "We couldn't send a code. Check the address and try again.");
    setSentTo(to);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!sentTo) return;
    setError(null);
    setPending(true);
    const { error: err } = await authClient.signIn.emailOtp({ email: sentTo, otp: code.trim() });
    if (err) {
      setPending(false);
      return setError("That code isn't right or has expired. Check it, or send a new one.");
    }
    const target = onSignedIn ? await onSignedIn() : null;
    setPending(false);
    router.push(target ?? next ?? "/school");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {error ? <InlineAlert tone="error" title="Couldn't sign you in">{error}</InlineAlert> : null}
      {!sentTo ? (
        <form onSubmit={send} noValidate>
          <label htmlFor="otp-email" className="block font-medium text-ink-900">Email address</label>
          <input id="otp-email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@school.com" className={field} />
          <p className="mt-1 text-sm text-ink-500">We&apos;ll email you a 6-digit code. No password needed.</p>
          <Button type="submit" pending={pending} className="mt-3 w-full">Send code</Button>
        </form>
      ) : (
        <form onSubmit={verify} noValidate>
          <p className="text-sm text-ink-700">We sent a code to <span className="font-medium">{sentTo}</span>. Check your spam folder if it isn&apos;t there in a minute.</p>
          <label htmlFor="otp-code" className="mt-3 block font-medium text-ink-900">6-digit code</label>
          <input id="otp-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={`${field} tabular tracking-widest`} />
          <Button type="submit" pending={pending} className="mt-3 w-full">Continue</Button>
          <button type="button" className="mt-2 text-sm text-emerald-700 underline" onClick={() => { setSentTo(null); setCode(""); }}>
            Use a different email
          </button>
        </form>
      )}
    </div>
  );
}
