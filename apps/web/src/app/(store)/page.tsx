/** S-PUB-01 Home (DF-01, DF-02). */
import { classIdsWithBooks, featuredList, getDb, taxonomy } from "@bookdemics/db";
import Link from "next/link";
import { TitleGroup } from "@/components/book";
import { Track } from "@/components/track";

export const dynamic = "force-dynamic";

export default async function Home() {
  const db = getDb();
  const tax = await taxonomy(db);
  const [featured, withBooks] = await Promise.all([featuredList(db, 4), classIdsWithBooks(db)]);
  // Only classes that have books; a level with none is left out.
  const levelClasses = tax.levels
    .map((l) => ({ level: l, classes: tax.classes.filter((c) => c.levelId === l.id && withBooks.has(c.id)) }))
    .filter((g) => g.classes.length > 0);
  return (
    <main id="main">
      <Track event="landing_viewed" props={{ page_type: "home", slug: "/" }} />
      <section className="hero-gradient">
        <div className="mx-auto max-w-3xl px-4 py-16 text-center md:py-24">
          <h1 className="text-4xl md:text-5xl">The right edition, ready for the new term.</h1>
          <p className="mx-auto mt-4 max-w-xl text-lg text-ink-500">
            Textbooks, workbooks, literature and exam prep for parents, students and schools. Delivered in Abuja, Lagos and Port Harcourt.
          </p>
          <form action="/search" role="search" className="mx-auto mt-8 flex max-w-xl gap-2">
            <label htmlFor="q" className="sr-only">
              Search by title, author, ISBN, class or subject
            </label>
            <input
              id="q"
              name="q"
              type="search"
              placeholder="Title, author, ISBN, class or subject"
              className="min-h-12 min-w-0 flex-1 rounded-md border border-line bg-white px-4 text-base text-ink-900 placeholder:text-ink-500"
            />
            <button type="submit" className="min-h-12 rounded-md bg-emerald-700 px-5 font-medium text-white hover:bg-emerald-600">
              Search
            </button>
          </form>
          <p className="mt-3 text-sm text-ink-500">Tip: search the ISBN on your school&apos;s booklist to get the exact edition.</p>
        </div>
      </section>

      <section aria-labelledby="by-class" className="mx-auto max-w-6xl px-4 py-12">
        <h2 id="by-class" className="text-2xl">
          Shop by class
        </h2>
        <div className="mt-6 grid gap-6 md:grid-cols-4">
          {levelClasses.map(({ level, classes }) => (
            <div key={level.id}>
              <h3 className="text-base font-semibold text-ink-900" style={{ fontFamily: "var(--font-sans)" }}>
                {level.name}
              </h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {classes.map((c) => (
                  <li key={c.id}>
                    <Link href={`/class/${c.slug}`} className="inline-flex min-h-11 items-center rounded-full border border-line bg-white px-4 text-sm hover:border-emerald-700 hover:text-emerald-700">
                      {c.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap gap-2">
          {[
            ["Exam prep", "/books?category=exam_prep"],
            ["Literature", "/books?category=literature"],
            ["Workbooks", "/books?category=workbook"],
            ["General reading", "/books?category=general"],
          ].map(([label, href]) => (
            <Link key={href} href={href!} className="inline-flex min-h-11 items-center rounded-md bg-ivory-100 px-4 text-sm font-medium text-ink-900 hover:bg-emerald-50">
              {label}
            </Link>
          ))}
        </div>
      </section>

      {featured && featured.cards.length ? (
        <section aria-labelledby="featured" className="mx-auto max-w-6xl px-4 pb-12">
          <div className="flex items-end justify-between gap-4">
            <h2 id="featured" className="text-2xl">
              {featured.list.name}
            </h2>
            <Link href={`/lists/${featured.list.slug}`} className="shrink-0 text-sm text-emerald-700 hover:underline">
              See the whole list
            </Link>
          </div>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {featured.cards.map((c) => (
              <TitleGroup key={c.editionId} group={{ titleName: c.titleName, authors: c.authors, editions: [c] }} />
            ))}
          </div>
        </section>
      ) : null}

      <section className="mx-auto max-w-6xl px-4">
        <div className="rounded-xl border border-line bg-white px-6 py-8 md:flex md:items-center md:justify-between">
          <div>
            <h2 className="text-2xl">Ordering for a school?</h2>
            <p className="mt-2 text-ink-500">Send us your booklist and get a quote with line-by-line availability.</p>
          </div>
          <Link href="/schools" className="mt-4 inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-5 font-medium text-white hover:bg-emerald-600 md:mt-0">
            Start a bulk order
          </Link>
        </div>
      </section>
    </main>
  );
}
