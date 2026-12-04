"use client";
import { Button, InlineAlert } from "@bookdemics/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function SignInForm({ next }: { next: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    const { error: err } = await authClient.signIn.email({
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
    });
    setPending(false);
    if (err) {
      setError("That email and password don't match an account.");
      return;
    }
    router.push(next);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
      {error ? <InlineAlert tone="error" title="Couldn't sign you in">{error}</InlineAlert> : null}
      <div>
        <label htmlFor="email" className="block font-medium text-ink-900">
          Email
        </label>
        <input id="email" name="email" type="email" autoComplete="email" required className="mt-1 min-h-11 w-full rounded-md border border-line bg-white px-3" />
      </div>
      <div>
        <label htmlFor="password" className="block font-medium text-ink-900">
          Password
        </label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="mt-1 min-h-11 w-full rounded-md border border-line bg-white px-3" />
      </div>
      <Button type="submit" pending={pending} className="w-full">
        Sign in
      </Button>
    </form>
  );
}
