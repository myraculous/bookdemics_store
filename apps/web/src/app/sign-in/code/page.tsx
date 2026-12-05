import type { Metadata } from "next";
import Link from "next/link";
import { EmailCodeSignIn } from "@/components/email-code-sign-in";

export const metadata: Metadata = { title: "Sign in with an email code" };

export default async function CodeSignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/school";
  return (
    <main id="main" className="mx-auto max-w-md px-4 py-16">
      <Link href="/" className="font-serif text-2xl text-ink-900">Bookdemics</Link>
      <h1 className="mt-8 text-3xl">Sign in</h1>
      <p className="mt-2 text-ink-500">For schools and parents. New here? The same steps create your account.</p>
      <div className="mt-6"><EmailCodeSignIn next={safeNext} /></div>
      <p className="mt-8 text-sm text-ink-500">
        Bookdemics staff: <Link href={`/sign-in?next=${encodeURIComponent(safeNext)}`} className="text-emerald-700 underline">sign in with your password</Link>
      </p>
    </main>
  );
}
