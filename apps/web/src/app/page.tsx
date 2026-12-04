/**
 * S-PUB-01 Home — SL-0 shell. The catalogue, search and browse arrive in SL-1 (DF-01, DF-02).
 */
import Link from "next/link";

const classes = ["Primary 1–3", "Primary 4–6", "JSS 1–3", "SS 1–3", "Exam prep", "General reading"];

export default function Home() {
  return (
    <>
      <header className="border-b border-line bg-ivory-50">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
          <Link href="/" className="font-serif text-2xl text-ink-900">
            Bookdemics
          </Link>
          <nav aria-label="Main" className="flex items-center gap-4 text-sm">
            <Link href="/schools" className="hover:text-emerald-700">
              For schools
            </Link>
            <Link href="/sign-in" className="hover:text-emerald-700">
              Sign in
            </Link>
          </nav>
        </div>
      </header>
      <main id="main">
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
          </div>
        </section>
        <section aria-labelledby="by-class" className="mx-auto max-w-6xl px-4 py-12">
          <h2 id="by-class" className="text-2xl">
            Shop by class
          </h2>
          <ul className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            {classes.map((c) => (
              <li key={c} className="rounded-lg border border-line bg-ivory-100 p-4 text-center font-medium text-ink-900">
                {c}
              </li>
            ))}
          </ul>
        </section>
        <section className="mx-auto mb-16 max-w-6xl rounded-xl border border-line bg-white px-6 py-8 md:flex md:items-center md:justify-between">
          <div>
            <h2 className="text-2xl">Ordering for a school?</h2>
            <p className="mt-2 text-ink-500">Send us your booklist and get a quote with line-by-line availability.</p>
          </div>
          <Link href="/schools" className="mt-4 inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-5 font-medium text-white hover:bg-emerald-600 md:mt-0">
            Start a bulk order
          </Link>
        </section>
      </main>
    </>
  );
}
