import type { EditionCard } from "@bookdemics/db";
import { formatNaira } from "@bookdemics/core";
import { StockBadge } from "@bookdemics/ui";
import Image from "next/image";
import Link from "next/link";

export function formatIsbn(isbn13: string | null) {
  if (!isbn13) return "No ISBN";
  return `ISBN ${isbn13.slice(0, 3)}-${isbn13.slice(3, 4)}-${isbn13.slice(4, 6)}-${isbn13.slice(6, 12)}-${isbn13.slice(12)}`;
}

/** C-01 EditionBadge */
export function EditionBadge({ card, full = false }: { card: EditionCard; full?: boolean }) {
  const parts = [card.editionLabel, card.format === "paperback" ? "Paperback" : card.format, card.publisherName, card.publicationYear].filter(Boolean);
  return (
    <p className="text-sm text-ink-500">
      {parts.join(" · ")}
      {full ? <span className="block tabular">{formatIsbn(card.isbn13)}</span> : <span className="tabular"> · {formatIsbn(card.isbn13)}</span>}
    </p>
  );
}

/** C-03 PriceTag */
export function Price({ kobo, className = "" }: { kobo: bigint; className?: string }) {
  return <span className={`tabular font-semibold text-ink-900 ${className}`}>{formatNaira(kobo)}</span>;
}

/** Book cover: the shop's cleaned-up image when there is one (D-020), else a neutral typographic placeholder (A-011). */
export function Cover({ card, size = "md" }: { card: Pick<EditionCard, "titleName" | "authors" | "classes" | "subjects"> & { coverImage?: string | null }; size?: "sm" | "md" | "lg" }) {
  const w = size === "sm" ? "w-16" : size === "lg" ? "w-48 md:w-56" : "w-28";
  if (card.coverImage) {
    return (
      <div aria-hidden="true" className={`${w} relative aspect-[2/3] shrink-0`}>
        <Image src={card.coverImage} alt="" fill sizes={size === "lg" ? "224px" : size === "sm" ? "64px" : "112px"} className="object-contain object-top drop-shadow-[0_2px_6px_rgb(20_24_31/0.12)]" />
      </div>
    );
  }
  const band = card.classes[0] ?? card.subjects[0] ?? "";
  return (
    <div
      aria-hidden="true"
      className={`${w} flex aspect-[2/3] shrink-0 flex-col justify-between overflow-hidden rounded-sm border border-line bg-ivory-100 shadow-[0_2px_8px_rgb(20_24_31/0.08)]`}
    >
      <div className={size === "sm" ? "p-1.5" : "p-3"}>
        <p className={`font-serif leading-tight text-ink-900 ${size === "sm" ? "text-[9px]" : size === "lg" ? "text-xl" : "text-sm"}`}>{card.titleName}</p>
        {size !== "sm" ? <p className="mt-1 text-[11px] text-ink-500">{card.authors.join(", ")}</p> : null}
      </div>
      <div className={`bg-emerald-700 text-white ${size === "sm" ? "h-1.5" : "px-3 py-1 text-[11px]"}`}>{size !== "sm" ? band : null}</div>
    </div>
  );
}

export function sourcingLabel() {
  return "3–5 days";
}

/** Result group: one title with its editions side by side (DF-01 step 2). */
export function TitleGroup({ group, highlight }: { group: { titleName: string; authors: string[]; editions: EditionCard[] }; highlight?: string }) {
  const lead = group.editions[0]!;
  return (
    <article className="flex gap-4 rounded-lg border border-line bg-white p-4">
      <Cover card={lead} />
      <div className="min-w-0 flex-1">
        <h3 className="font-serif text-lg leading-snug">
          <Link href={`/books/${lead.slug}`} className="hover:text-emerald-700">
            {group.titleName}
          </Link>
        </h3>
        <p className="text-sm text-ink-500">{group.authors.join(", ")}</p>
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {group.editions.map((e) => (
            <li key={e.editionId} className={`flex flex-wrap items-center justify-between gap-2 py-2 ${e.editionId === highlight ? "bg-emerald-50 px-2" : ""}`}>
              <Link href={`/books/${e.slug}`} className="min-w-0 hover:underline">
                <EditionBadge card={e} />
              </Link>
              <span className="flex items-center gap-3">
                <StockBadge status={e.stock} count={e.available} sourcingLabel={sourcingLabel()} />
                <Price kobo={e.priceKobo} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}
