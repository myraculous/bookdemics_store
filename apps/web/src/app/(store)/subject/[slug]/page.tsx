import { getDb, schema } from "@bookdemics/db";
import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BrowseView } from "../../browse-view";

export const dynamic = "force-dynamic";

async function load(slug: string) {
  const [s] = await getDb().select().from(schema.subject).where(eq(schema.subject.slug, slug));
  return s;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const s = await load((await params).slug);
  return s ? { title: `${s.name} books`, alternates: { canonical: `/subject/${s.slug}` } } : {};
}

export default async function SubjectPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await load((await params).slug);
  if (!s) notFound();
  const p = await searchParams;
  return <BrowseView filters={{ subject: s.slug, class: p.class, category: p.category }} heading={`${s.name} books`} slug={`/subject/${s.slug}`} />;
}
