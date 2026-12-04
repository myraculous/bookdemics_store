/** S-PUB-02 Search results (PUB-001, DF-01). ISBN hits go straight to the edition. */
import { getDb, searchCatalogue } from "@bookdemics/db";
import { EmptyState } from "@bookdemics/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TitleGroup } from "@/components/book";
import { Track } from "@/components/track";

export const metadata: Metadata = { title: "Search", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim();
  const result = await searchCatalogue(getDb(), q);
  if (result.kind === "isbn" && result.isbnMatch) redirect(`/books/${result.isbnMatch.slug}?matched=isbn`);
  const queryType = result.kind === "isbn" ? "isbn" : /\b(jss|ss|primary|nursery)\s*\d/i.test(q) ? "class" : "title";
  return (
    <main id="main" className="mx-auto max-w-6xl px-4 py-8">
      <Track event="search_performed" props={{ query_type: queryType, result_count: result.total, has_filters: false }} />
      <h1 className="text-3xl">{q ? <>Results for &ldquo;{q}&rdquo;</> : "Search"}</h1>
      <p className="mt-1 text-sm text-ink-500" aria-live="polite">
        {result.total} {result.total === 1 ? "edition" : "editions"} found
      </p>
      <div className="mt-6 space-y-4">
        {result.groups.map((g) => (
          <TitleGroup key={g.titleId} group={g} />
        ))}
      </div>
      {result.total === 0 ? (
        <div className="mt-6">
          <EmptyState
            title={q ? "We couldn't find that book" : "What are you looking for?"}
            body={
              result.kind === "isbn"
                ? "We don't have that ISBN in our catalogue yet. We can usually source books in 3–5 days."
                : "Try fewer words, the author's name, or the ISBN from your booklist. We can also source books we don't stock."
            }
            action={
              <Link href={`/books?enquiry=1&q=${encodeURIComponent(q)}`} className="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-4 font-medium text-white">
                Ask us to source it
              </Link>
            }
          />
        </div>
      ) : null}
    </main>
  );
}
