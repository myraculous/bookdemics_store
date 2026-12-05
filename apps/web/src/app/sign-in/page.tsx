import type { Metadata } from "next";
import Link from "next/link";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  return (
    <main id="main" className="mx-auto max-w-md px-4 py-16">
      <Link href="/" className="font-serif text-2xl text-ink-900">
        Bookdemics
      </Link>
      <h1 className="mt-8 text-3xl">Sign in</h1>
      <p className="mt-2 text-ink-500">Staff sign in with email and password. Schools and parents: <Link href={`/sign-in/code?next=${encodeURIComponent(safeNext)}`} className="text-emerald-700 underline">sign in with an email code</Link>.</p>
      <SignInForm next={safeNext} />
    </main>
  );
}
