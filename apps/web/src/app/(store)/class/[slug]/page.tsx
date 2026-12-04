import { getDb, schema } from "@bookdemics/db";
import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BrowseView } from "../../browse-view";

export const dynamic = "force-dynamic";

async function load(slug: string) {
  const [c] = await getDb().select().from(schema.schoolClass).where(eq(schema.schoolClass.slug, slug));
  return c;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const c = await load((await params).slug);
  return c ? { title: `${c.name} books`, description: `Textbooks, workbooks and literature for ${c.name}, with stock and prices.`, alternates: { canonical: `/class/${c.slug}` } } : {};
}

export default async function ClassPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const c = await load((await params).slug);
  if (!c) notFound();
  const p = await searchParams;
  return (
    <BrowseView
      filters={{ class: c.slug, subject: p.subject, category: p.category, curriculum: p.curriculum }}
      heading={`${c.name} books`}
      intro={`Textbooks, workbooks and literature for ${c.name}. Check the edition on your school's list before you buy.`}
      slug={`/class/${c.slug}`}
    />
  );
}
