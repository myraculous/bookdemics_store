/** S-PUB-05 Curated list (PUB-005). Sharing and referral codes arrive in SL-5. */
import { editionsByIds, getDb, schema } from "@bookdemics/db";
import { asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TitleGroup } from "@/components/book";
import { Track } from "@/components/track";

export const dynamic = "force-dynamic";

async function load(slug: string) {
  const db = getDb();
  const [list] = await db.select().from(schema.curatedList).where(eq(schema.curatedList.slug, slug));
  if (!list) return null;
  const items = await db.select().from(schema.curatedListItem).where(eq(schema.curatedListItem.listId, list.id)).orderBy(asc(schema.curatedListItem.sort));
  const cards = await editionsByIds(db, items.map((i) => i.editionId));
  const ordered = items.map((i) => cards.find((c) => c.editionId === i.editionId)!).filter(Boolean);
  return { list, cards: ordered };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const d = await load((await params).slug);
  return d ? { title: d.list.name, description: d.list.description ?? undefined, alternates: { canonical: `/lists/${d.list.slug}` } } : {};
}

export default async function ListPage({ params }: { params: Promise<{ slug: string }> }) {
  const d = await load((await params).slug);
  if (!d) notFound();
  return (
    <main id="main" className="mx-auto max-w-4xl px-4 py-8">
      <Track event="landing_viewed" props={{ page_type: "list", slug: d.list.slug }} />
      <h1 className="text-3xl md:text-4xl">{d.list.name}</h1>
      {d.list.description ? <p className="mt-2 text-ink-500">{d.list.description}</p> : null}
      <div className="mt-6 space-y-4">
        {d.cards.map((c) => (
          <TitleGroup key={c.editionId} group={{ titleName: c.titleName, authors: c.authors, editions: [c] }} />
        ))}
      </div>
    </main>
  );
}
