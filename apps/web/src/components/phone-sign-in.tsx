"use client";
/** S-AUTH-01 phone one-time-code sign-in / sign-up (A-007). New numbers get an account on first verify. */
import { normaliseNgPhone } from "@bookdemics/core";
import { Button, InlineAlert } from "@bookdemics/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

const field = "mt-1 min-h-11 w-full min-w-0 rounded-md border border-line bg-white px-3";

export function PhoneSignIn({ next, defaultPhone = "", onSignedIn }: { next?: string; defaultPhone?: string; onSignedIn?: () => Promise<string | null> }) {
  const router = useRouter();
  const [phone, setPhone] = useState(defaultPhone);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const p = normaliseNgPhone(phone);
    if (!p) return setError("Enter a Nigerian phone number, for example 0803 000 0000.");
    setPending(true);
    const { error: err } = await authClient.phoneNumber.sendOtp({ phoneNumber: p });
    setPending(false);
    if (err) return setError(err.status === 429 ? "Too many codes requested. Wait a minute and try again." : "We couldn't send a code. Check the number and try again.");
    setSentTo(p);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!sentTo) return;
    setError(null);
    setPending(true);
    const { error: err } = await authClient.phoneNumber.verify({ phoneNumber: sentTo, code: code.trim() });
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
          <label htmlFor="otp-phone" className="block font-medium text-ink-900">Phone number</label>
          <input id="otp-phone" type="tel" autoComplete="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0803 000 0000" className={field} />
          <p className="mt-1 text-sm text-ink-500">We&apos;ll text you a 6-digit code. No password needed.</p>
          <Button type="submit" pending={pending} className="mt-3 w-full">Send code</Button>
        </form>
      ) : (
        <form onSubmit={verify} noValidate>
          <p className="text-sm text-ink-700">We sent a code to <span className="tabular font-medium">{sentTo}</span>.</p>
          <label htmlFor="otp-code" className="mt-3 block font-medium text-ink-900">6-digit code</label>
          <input id="otp-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={`${field} tabular tracking-widest`} />
          <Button type="submit" pending={pending} className="mt-3 w-full">Continue</Button>
          <button type="button" className="mt-2 text-sm text-emerald-700 underline" onClick={() => { setSentTo(null); setCode(""); }}>
            Use a different number
          </button>
        </form>
      )}
    </div>
  );
}
