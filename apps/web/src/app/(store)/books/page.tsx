import type { Metadata } from "next";
import { BrowseView, CATEGORY_LABEL } from "../browse-view";

export const metadata: Metadata = { title: "Browse books", alternates: { canonical: "/books" } };
export const dynamic = "force-dynamic";

export default async function BooksPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const p = await searchParams;
  const filters = { class: p.class, subject: p.subject, category: p.category, curriculum: p.curriculum, publisher: p.publisher, level: p.level };
  const heading = filters.category ? CATEGORY_LABEL[filters.category] ?? "Books" : "Browse books";
  return <BrowseView filters={filters} heading={heading} slug="/books" intro="Filter by class, subject, exam or type of book. Every edition shows its own stock and price." />;
}
