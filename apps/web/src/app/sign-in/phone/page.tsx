/** Old phone sign-in links (sent before D-019) now go to the email-code sign-in. */
import { redirect } from "next/navigation";

export default async function OldPhoneSignIn({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  redirect(next ? `/sign-in/code?next=${encodeURIComponent(next)}` : "/sign-in/code");
}
