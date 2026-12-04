/** S-PUB-04 Edition page (PUB-003, PUB-004, DF-01). */
import { editionBySlug, getDb } from "@bookdemics/db";
import { formatNaira } from "@bookdemics/core";
import { InlineAlert, StockBadge } from "@bookdemics/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Cover, EditionBadge, formatIsbn, Price, sourcingLabel } from "@/components/book";
import { Track } from "@/components/track";
import { AddToCartForm, EnquiryForm } from "../../forms";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const data = await editionBySlug(getDb(), (await params).slug);
  if (!data) return {};
  const c = data.card;
  const desc = `${c.titleName} ${c.editionLabel} (${c.publisherName ?? ""} ${c.publicationYear ?? ""}). ${formatIsbn(c.isbn13)}. ${formatNaira(c.priceKobo)}.`;
  return { title: `${c.titleName}, ${c.editionLabel}`, description: desc, alternates: { canonical: `/books/${c.slug}` }, openGraph: { title: `${c.titleName}, ${c.editionLabel}`, description: desc } };
}

export default async function EditionPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ matched?: string }> }) {
  const data = await editionBySlug(getDb(), (await params).slug);
  if (!data) notFound();
  const { card, title, editions, curricula } = data;
  const { matched } = await searchParams;
  const canBuy = card.available > 0 && card.status === "active";
  const newer = editions.find((e) => e.editionId !== card.editionId && (e.publicationYear ?? 0) > (card.publicationYear ?? 0) && e.status === "active");
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Book",
    name: card.titleName,
    author: card.authors.map((a) => ({ "@type": "Person", name: a })),
    bookEdition: card.editionLabel,
    isbn: card.isbn13 ?? undefined,
    publisher: card.publisherName ?? undefined,
    offers: {
      "@type": "Offer",
      priceCurrency: "NGN",
      price: (Number(card.priceKobo) / 100).toFixed(2),
      availability: canBuy ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    },
  };
  return (
    <main id="main" className="mx-auto max-w-6xl px-4 py-8">
      <Track event="edition_viewed" props={{ sku_id: card.editionId, title_id: card.titleId, stock_status: card.stock }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <nav aria-label="Breadcrumb" className="text-sm text-ink-500">
        <Link href="/" className="hover:underline">Home</Link>
        {card.classes[0] ? (
          <>
            {" / "}
            <Link href={`/class/${card.classes[0].toLowerCase().replace(/\s+/g, "-")}`} className="hover:underline">
              {card.classes[0]}
            </Link>
          </>
        ) : null}
      </nav>
      {matched === "isbn" ? (
        <div className="mt-4">
          <InlineAlert tone="success" title="Matched ISBN">
            This is the edition with {formatIsbn(card.isbn13)}.
          </InlineAlert>
        </div>
      ) : null}

      <div className="mt-6 grid gap-8 md:grid-cols-[auto_1fr]">
        <div className="mx-auto md:mx-0">
          <Cover card={card} size="lg" />
        </div>
        <div>
          <h1 className="text-3xl md:text-4xl">{card.titleName}</h1>
          <p className="mt-1 text-ink-500">by {card.authors.join(", ")}</p>
          <div className="mt-4 rounded-lg border border-line bg-white p-4">
            <EditionBadge card={card} full />
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
              <dt className="text-ink-500">Classes</dt>
              <dd>{card.classes.join(", ") || "All"}</dd>
              <dt className="text-ink-500">Subject</dt>
              <dd>{card.subjects.join(", ") || "General"}</dd>
              {curricula.length ? (
                <>
                  <dt className="text-ink-500">Curriculum / exam</dt>
                  <dd>{curricula.join(", ")}</dd>
                </>
              ) : null}
              <dt className="text-ink-500">SKU</dt>
              <dd className="tabular">{card.sku}</dd>
            </dl>
          </div>
          {newer && newer.editionId !== card.editionId ? (
            <div className="mt-4">
              <InlineAlert tone="warning" title={`A newer edition is available: ${newer.editionLabel} (${newer.publicationYear})`}>
                Check which edition your school&apos;s list asks for. <Link href={`/books/${newer.slug}`} className="font-medium underline">See the {newer.editionLabel}</Link>
              </InlineAlert>
            </div>
          ) : null}
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <Price kobo={card.priceKobo} className="text-3xl" />
            <StockBadge status={card.stock} count={card.available} sourcingLabel={sourcingLabel()} />
          </div>
          <p className="mt-2 text-sm text-ink-500">Delivery in Abuja 1–2 working days; Lagos and Port Harcourt 3–5 working days. Pick up free at our Abuja store.</p>
          <div className="mt-6 max-w-md">
            {canBuy ? (
              <AddToCartForm editionId={card.editionId} max={card.available} />
            ) : (
              <div className="space-y-3">
                <p className="font-medium text-ink-900">This edition is out of stock. We can usually source it in {sourcingLabel()}.</p>
                <EnquiryForm editionId={card.editionId} compact />
              </div>
            )}
          </div>
          {title.description ? <p className="mt-8 max-w-prose text-ink-700">{title.description}</p> : null}
          <p className="mt-4 text-sm">
            <Link href="/schools" className="text-emerald-700 hover:underline">
              Buying for a whole class? Start a bulk order.
            </Link>
          </p>
        </div>
      </div>

      {editions.length > 1 ? (
        <section aria-labelledby="other-editions" className="mt-12">
          <h2 id="other-editions" className="text-2xl">
            Other editions
          </h2>
          <p className="mt-1 text-sm text-ink-500">Is this the right edition? Check the ISBN or edition on your school&apos;s booklist.</p>
          <div className="mt-4 overflow-x-auto rounded-lg border border-line bg-white">
            <table className="w-full min-w-[560px] text-left text-sm">
              <caption className="sr-only">Editions of {card.titleName}</caption>
              <thead className="bg-ivory-100 text-ink-900">
                <tr>
                  <th scope="col" className="p-3">Edition</th>
                  <th scope="col" className="p-3">Year</th>
                  <th scope="col" className="p-3">Publisher</th>
                  <th scope="col" className="p-3">ISBN</th>
                  <th scope="col" className="p-3 text-right">Price</th>
                  <th scope="col" className="p-3">Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {editions.map((e) => (
                  <tr key={e.editionId} className={e.editionId === card.editionId ? "bg-emerald-50" : undefined} aria-current={e.editionId === card.editionId ? "true" : undefined}>
                    <td className="p-3">
                      {e.editionId === card.editionId ? (
                        <span className="font-semibold">{e.editionLabel} (this page)</span>
                      ) : (
                        <Link href={`/books/${e.slug}`} className="text-emerald-700 hover:underline">
                          {e.editionLabel}
                        </Link>
                      )}
                    </td>
                    <td className="tabular p-3">{e.publicationYear}</td>
                    <td className="p-3">{e.publisherName}</td>
                    <td className="tabular p-3">{formatIsbn(e.isbn13).replace("ISBN ", "")}</td>
                    <td className="p-3 text-right">
                      <Price kobo={e.priceKobo} />
                    </td>
                    <td className="p-3">
                      <StockBadge status={e.stock} count={e.available} sourcingLabel={sourcingLabel()} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </main>
  );
}
