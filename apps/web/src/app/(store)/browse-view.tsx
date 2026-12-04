import { browse, getDb, taxonomy, type BrowseFilters } from "@bookdemics/db";
import { EmptyState } from "@bookdemics/ui";
import Link from "next/link";
import { TitleGroup } from "@/components/book";
import { Track } from "@/components/track";
import { EnquiryForm } from "./forms";

const CATEGORY_LABEL: Record<string, string> = {
  textbook: "Textbooks",
  workbook: "Workbooks",
  literature: "Literature",
  exam_prep: "Exam prep",
  general: "General reading",
};

function hrefWith(base: BrowseFilters, change: Partial<BrowseFilters>) {
  const merged = { ...base, ...change };
  const qs = new URLSearchParams(Object.entries(merged).filter(([, v]) => v) as Array<[string, string]>);
  return `/books${qs.size ? `?${qs}` : ""}`;
}

/** S-PUB-03 listing used by /books, /class/[slug] and /subject/[slug] (PUB-002). */
export async function BrowseView({ filters, heading, intro, slug }: { filters: BrowseFilters; heading: string; intro?: string; slug: string }) {
  const db = getDb();
  const [groups, tax] = await Promise.all([browse(db, filters), taxonomy(db)]);
  const chip = (active: boolean) =>
    `inline-flex min-h-10 items-center whitespace-nowrap rounded-full border px-3 text-sm ${active ? "border-emerald-700 bg-emerald-50 font-medium text-emerald-700" : "border-line bg-white hover:border-emerald-700"}`;
  return (
    <main id="main" className="mx-auto max-w-6xl px-4 py-8">
      <Track event="landing_viewed" props={{ page_type: "listing", slug }} />
      <nav aria-label="Breadcrumb" className="text-sm text-ink-500">
        <Link href="/" className="hover:underline">
          Home
        </Link>{" "}
        / <Link href="/books" className="hover:underline">Books</Link>
      </nav>
      <h1 className="mt-2 text-3xl md:text-4xl">{heading}</h1>
      {intro ? <p className="mt-2 max-w-2xl text-ink-500">{intro}</p> : null}

      <div className="mt-6 space-y-3">
        <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Class">
          <Link href={hrefWith(filters, { class: undefined })} className={chip(!filters.class)}>
            All classes
          </Link>
          {tax.classes.map((c) => (
            <Link key={c.id} href={hrefWith(filters, { class: c.slug })} className={chip(filters.class === c.slug)} aria-current={filters.class === c.slug ? "true" : undefined}>
              {c.name}
            </Link>
          ))}
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Subject">
          <Link href={hrefWith(filters, { subject: undefined })} className={chip(!filters.subject)}>
            All subjects
          </Link>
          {tax.subjects.map((s) => (
            <Link key={s.id} href={hrefWith(filters, { subject: s.slug })} className={chip(filters.subject === s.slug)}>
              {s.name}
            </Link>
          ))}
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Category and exam">
          {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
            <Link key={k} href={hrefWith(filters, { category: filters.category === k ? undefined : k })} className={chip(filters.category === k)}>
              {v}
            </Link>
          ))}
          {tax.curricula.map((c) => (
            <Link key={c.id} href={hrefWith(filters, { curriculum: filters.curriculum === c.slug ? undefined : c.slug })} className={chip(filters.curriculum === c.slug)}>
              {c.name}
            </Link>
          ))}
        </div>
      </div>

      <p className="mt-6 text-sm text-ink-500" aria-live="polite">
        {groups.length} {groups.length === 1 ? "title" : "titles"}
      </p>
      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        {groups.map((g) => (
          <TitleGroup key={g.titleId} group={g} />
        ))}
      </div>
      {groups.length === 0 ? (
        <div className="mt-4">
          <EmptyState title="No books match these filters" body="Remove a filter, or tell us what you need and we'll source it." />
          <div className="mx-auto mt-6 max-w-xl">
            <EnquiryForm />
          </div>
        </div>
      ) : null}
    </main>
  );
}

export { CATEGORY_LABEL };
