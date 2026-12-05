/**
 * The real Bookdemics catalogue, taken from the shop at bookdemics.com.ng (WooCommerce Store API).
 *
 * Source data: data/bookdemics-store-api.snapshot.json (refresh with `pnpm --filter @bookdemics/db catalogue:pull`,
 * which also downloads, trims and resizes the covers into apps/web/public/covers/bookdemics/ and writes
 * data/bookdemics-covers.json). This module turns each shop product into a title + edition with classes,
 * subjects, publisher and series, and seeds them (SEED_CATALOGUE=bookdemics, the default outside tests).
 *
 * Clean-up rules (D-020):
 * - Names: HTML entities decoded, ALL-CAPS names put in title case, "Yrs" → "years", stray trailing colons removed.
 * - Price: the shop's current (sale) price. Products with no price or a price under ₦500 are imported as
 *   withdrawn (hidden; unpriced ones at ₦1) and listed for staff to fix.
 * - Covers: a cover used by more than one product, or known to show a different book, is not used; the
 *   typographic placeholder shows instead until the shop image is fixed.
 * - Stock: the shop only says in or out of stock, so in-stock items start with 10 copies (A-015).
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Db } from "../src/client";
import { curatedList, curatedListItem, edition, editionClass, editionCurriculum, editionSubject, publisher, title } from "../src/schema";
import * as inventory from "../src/services/inventory";
import { seedCatalogueBase, slugify } from "./catalogue-base";

const here = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.resolve(here, "../data");
export const SNAPSHOT_PATH = path.join(DATA_DIR, "bookdemics-store-api.snapshot.json");
export const COVERS_PATH = path.join(DATA_DIR, "bookdemics-covers.json");

export interface WooProduct {
  id: number;
  name: string;
  permalink?: string;
  short_description?: string;
  description?: string;
  prices: { price: string; regular_price: string; currency_minor_unit: number };
  categories: Array<{ name: string }>;
  images: Array<{ src: string }>;
  is_in_stock: boolean;
}

type Category = "textbook" | "workbook" | "literature" | "exam_prep" | "general";

export interface CatalogueEntry {
  wooId: number;
  name: string;
  slug: string;
  authors: string[];
  publisher: string | null;
  series: string | null;
  category: Category;
  description: string | null;
  priceKobo: bigint;
  inStock: boolean;
  classes: string[];
  subjects: string[];
  curricula: string[];
  imageUrl: string | null;
  issues: string[];
}

/** Covers on the shop that show a different book (checked by eye on 2026-12-05). */
export const COVER_MISMATCH: Record<number, string> = {
  1074: "shows a Bond verbal reasoning bundle",
  1085: "shows The $100 Startup",
  1042: "shows a Bond maths book",
  970: "shows a Schofield & Sims counting book",
  933: "shows a Schofield & Sims counting book",
  962: "shows Bond English 5-6",
  987: "shows the Bond 8-9 bundle",
  903: "shows Nursery Writing Book 1",
  816: "shows Collins Geography 6",
};

/** Shop names that need more than the general clean-up. */
const NAME_FIXES: Record<number, { name: string; authors?: string[] }> = {
  176: { name: "Think Big: A Blueprint for Achieving Success", authors: ["Ben Carson"] },
  178: { name: "The 80/20 Principle: The Secret to Achieving More with Less", authors: ["Richard Koch"] },
  177: { name: "The Girl from Bletchley Park" },
  1074: { name: "The Millionaire Next Door", authors: ["Thomas J. Stanley", "William D. Danko"] },
  761: { name: "Collins Phonics and Spelling – Ages 4-5" },
};

/** Authors for well-known titles whose shop name leaves them out. */
const KNOWN_AUTHORS: Record<string, string[]> = {
  "the power of a praying wife": ["Stormie Omartian"],
  "blue ocean strategy": ["W. Chan Kim", "Renée Mauborgne"],
  "good to great": ["Jim Collins"],
  "built to last": ["Jim Collins", "Jerry I. Porras"],
  "the hard thing about hard things": ["Ben Horowitz"],
  "the $100 startup": ["Chris Guillebeau"],
  "small business big money": ["Akin Alabi"],
  "the millionaire next door": ["Thomas J. Stanley", "William D. Danko"],
  "influence": ["Robert B. Cialdini"],
  'why "a" students work for "c" students': ["Robert T. Kiyosaki"],
  "atomic habits": ["James Clear"],
  "the one thing": ["Gary Keller", "Jay Papasan"],
  "ikigai": ["Héctor García", "Francesc Miralles"],
  "the 80/20 principle": ["Richard Koch"],
  "the 7 habits of highly effective people": ["Stephen R. Covey"],
  "think big": ["Ben Carson"],
};

const ENTITIES: Record<string, string> = { "&amp;": "&", "&#8211;": "–", "&#8217;": "’", "&#8216;": "‘", "&#8220;": "“", "&#8221;": "”", "&quot;": '"', "&#039;": "'", "&nbsp;": " " };
export const decode = (s: string) => s.replace(/&[#a-z0-9]+;/gi, (m) => ENTITIES[m] ?? m);
export const stripHtml = (s: string | undefined) => (s ? decode(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim() : "");

const SMALL = new Set(["a", "an", "and", "the", "of", "for", "to", "in", "on", "at", "by", "or"]);
function titleCase(s: string): string {
  return s
    .toLowerCase()
    .split(" ")
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.replace(/^[a-z]/, (c) => c.toUpperCase())))
    .join(" ");
}

/** Clean a shop product name and pull out an author named in it ("… – Gary Chapman", "… by Kathryn Linaker"). */
export function cleanName(raw: string): { name: string; authors: string[] } {
  let name = decode(raw).replace(/\s+/g, " ").trim();
  if (name === name.toUpperCase() && /[A-Z]{4}/.test(name)) name = titleCase(name).replace(/^Bond 11\+/i, "Bond 11+");
  name = name.replace(/\b(\d+-\d+\+?)\s*Yrs\b/gi, "$1 years").replace(/\s*:\s*$/, "").replace(/\(\s*/g, "(").replace(/\s*,\s*/g, ", ").replace(/\s*\)/g, ")");
  let authors: string[] = [];
  const by = name.match(/^(.*?)\s+[Bb]y\s+([A-Z][^:]+)$/);
  const personList = (s: string) => s.split(/\s*,\s*|\s+and\s+/).every((n) => /^([A-Z][a-z.]+\s){1,2}[A-Z][a-z]+$/.test(n.trim()) && !/\b(With|More|Less|The|Big)\b/.test(n));
  const dash = name.match(/^(.*?)\s*[–-]\s*([A-Z][a-z]+(?:\s+[A-Z][a-z.]+){1,2})$/);
  if (by && personList(by[2]!)) {
    name = by[1]!.trim();
    authors = by[2]!.split(/\s*,\s*|\s+and\s+/).map((a) => a.trim()).filter(Boolean);
  } else if (dash && !/^(Ages?|Book)\b/.test(dash[2]!)) {
    name = dash[1]!.trim();
    authors = [dash[2]!.trim()];
  }
  if (!authors.length) {
    const key = Object.keys(KNOWN_AUTHORS).find((k) => name.toLowerCase().startsWith(k));
    if (key) authors = KNOWN_AUTHORS[key]!;
  }
  return { name, authors };
}

const AGE_TO_CLASS: Record<number, string[]> = {
  3: ["Nursery 1"],
  4: ["Nursery 2"],
  5: ["Nursery 2"],
  6: ["Primary 1"],
  7: ["Primary 2"],
  8: ["Primary 3"],
  9: ["Primary 4"],
  10: ["Primary 5"],
  11: ["Primary 6"],
};

/** Nigerian classes for a product: "Book 3" in a primary series → Primary 3; "Ages 7-8" → Primary 2 (Primary 1 starts at 6). */
export function classesFor(name: string): string[] {
  const n = name.toLowerCase();
  if (/early years|reception|nursery/.test(n)) {
    const book = n.match(/book (\d)/);
    if (/nursery/.test(n) && book) return [Number(book[1]) === 1 ? "Nursery 1" : "Nursery 2"];
    const age = n.match(/ages? (\d+)/);
    if (age && AGE_TO_CLASS[Number(age[1])]) return AGE_TO_CLASS[Number(age[1])]!;
    return ["Nursery 1", "Nursery 2"];
  }
  const pair = n.match(/geography (\d) & (\d)/);
  if (pair) return [`Primary ${pair[1]}`, `Primary ${pair[2]}`];
  const book = n.match(/(?:english skills \(book|geography|student'?s book|student’s book)\s*(\d)/);
  if (book) return [`Primary ${book[1]}`];
  const age = n.match(/(?:ages?|for age)?\s*(\d{1,2})\s*-\s*(\d{1,2})\+?\s*(?:years|yrs)?/);
  if (age && /(ages?|years|yrs|bond|mental math|phonics)/.test(n)) return AGE_TO_CLASS[Number(age[1])] ?? [];
  return [];
}

export function subjectsFor(name: string): string[] {
  const n = name.toLowerCase();
  const out = new Set<string>();
  if (/math|counting|adding|subtracting|shape|numbers/.test(n)) out.add("Mathematics");
  if (/english|phonic|spelling|literacy|writing|letter|reading|rhyme/.test(n)) out.add("English Language");
  if (/non-verbal/.test(n)) out.add("Non-verbal Reasoning");
  if (/(^|[^-])verbal reasoning/.test(n.replace(/non-verbal reasoning/g, ""))) out.add("Verbal Reasoning");
  if (/science/.test(n)) out.add("Basic Science");
  if (/geography/.test(n)) out.add("Geography");
  if (/understanding the world/.test(n)) out.add("Social Studies");
  return [...out];
}

export function describeProduct(p: WooProduct): CatalogueEntry {
  const cleaned = cleanName(p.name);
  const fix = NAME_FIXES[p.id];
  const name = fix?.name ?? cleaned.name;
  const authors = fix?.authors ?? cleaned.authors;
  const lower = name.toLowerCase();
  const cats = p.categories.map((c) => decode(c.name).toLowerCase());
  const minor = 10 ** (p.prices.currency_minor_unit ?? 2);
  const priceKobo = (BigInt(p.prices.price || "0") * 100n) / BigInt(minor);
  const issues: string[] = [];
  if (priceKobo < 50_000n) issues.push(priceKobo === 0n ? "no_price" : "price_too_low");

  const isBond = /\bbond\b/.test(lower) || cats.includes("bond titles");
  const isCollins = lower.startsWith("collins") || cats.includes("collins") || /international primary science/.test(lower);
  const isSchofield = /get set|schofield|nursery (numbers|activity|writing)/.test(lower) || cats.some((c) => /get set|schofield|nursery numbers|activity book|writing/.test(c));
  const publisherName = isBond ? "Oxford University Press" : isCollins ? "Collins" : isSchofield ? "Schofield & Sims" : null;

  let series: string | null = null;
  if (isBond) series = "Bond 11+";
  else if (/get set/.test(lower)) series = "Get Set";
  else if (/nursery (numbers|activity|writing)/.test(lower)) series = "Schofield & Sims Nursery";
  else if (/mental math/.test(lower)) series = "Collins Mental Maths";
  else if (/phonic/.test(lower)) series = "Collins Phonics and Spelling";
  else if (/english skills/.test(lower)) series = "Collins English Skills";
  else if (/geography/.test(lower)) series = "Collins Primary Geography";
  else if (/international primary science/.test(lower)) series = "Collins International Primary Science";

  const category: Category = /assessment/.test(lower)
    ? "exam_prep"
    : /geography|primary science/.test(lower)
      ? "textbook"
      : series
        ? "workbook"
        : "general";

  return {
    wooId: p.id,
    name,
    slug: slugify(name.replace(/&/g, " and ").replace(/\$/g, "")),
    authors,
    publisher: publisherName,
    series,
    category,
    description: stripHtml(p.short_description) || stripHtml(p.description) || null,
    priceKobo,
    inStock: p.is_in_stock,
    classes: classesFor(name).length ? classesFor(name) : series === "Get Set" ? ["Nursery 2"] : [],
    subjects: subjectsFor(name),
    curricula: isBond ? ["UK 11+"] : /international primary science/.test(lower) ? ["Cambridge Primary"] : [],
    imageUrl: p.images[0]?.src ?? null,
    issues,
  };
}

export function loadSnapshot(): { products: WooProduct[]; fetchedAt: string } {
  return JSON.parse(readFileSync(SNAPSHOT_PATH, "utf8"));
}

/** Cover paths written by catalogue:pull, keyed by shop product id. Missing file → placeholders everywhere. */
export function loadCovers(): Record<string, string> {
  return existsSync(COVERS_PATH) ? JSON.parse(readFileSync(COVERS_PATH, "utf8")).covers : {};
}

export async function seedBookdemicsCatalogue(db: Db) {
  const existing = await db.select({ id: edition.id }).from(edition).limit(1);
  if (existing.length) return { skipped: true, editions: 0, hidden: [] as string[], covers: 0 };

  const { classIds, subjectIds, curriculumIds } = await seedCatalogueBase(db);
  const { products } = loadSnapshot();
  const covers = loadCovers();
  const entries = products.map(describeProduct);

  const publisherIds = new Map<string, string>();
  for (const name of new Set(entries.map((e) => e.publisher).filter((p): p is string => !!p))) {
    publisherIds.set(name, (await db.insert(publisher).values({ name, slug: slugify(name.replace(/&/g, " and ")) }).onConflictDoNothing().returning())[0]?.id ?? "");
  }

  const hidden: string[] = [];
  const editionByWoo = new Map<number, string>();
  let coverCount = 0;
  for (const e of entries) {
    const [t] = await db
      .insert(title)
      .values({ slug: e.slug, name: e.name, authors: e.authors, category: e.category, series: e.series, description: e.description })
      .returning();
    const cover = covers[String(e.wooId)] ?? null;
    if (cover) coverCount++;
    const [row] = await db
      .insert(edition)
      .values({
        titleId: t!.id,
        sku: `BD-W${e.wooId}`,
        slug: e.slug,
        editionLabel: "Current edition",
        publisherId: e.publisher ? publisherIds.get(e.publisher) || null : null,
        // Prices must be positive; an unpriced product gets ₦1 and stays withdrawn until staff set its price.
        priceKobo: e.priceKobo > 0n ? e.priceKobo : 100n,
        status: e.issues.length ? "withdrawn" : "active",
        coverImage: cover,
        coverLicence: cover ? "bookdemics.com.ng" : "placeholder",
        sourceRef: `bookdemics.com.ng#${e.wooId}`,
      })
      .returning();
    editionByWoo.set(e.wooId, row!.id);
    if (e.issues.length) hidden.push(`${e.name} (${e.issues.join(", ")})`);
    for (const c of e.classes) await db.insert(editionClass).values({ editionId: row!.id, classId: classIds.get(c)! }).onConflictDoNothing();
    for (const s of e.subjects) await db.insert(editionSubject).values({ editionId: row!.id, subjectId: subjectIds.get(s)! }).onConflictDoNothing();
    for (const c of e.curricula) await db.insert(editionCurriculum).values({ editionId: row!.id, curriculumId: curriculumIds.get(c)! }).onConflictDoNothing();
    if (e.inStock && !e.issues.length) {
      await db.transaction((tx) =>
        inventory.adjustOnHand(tx, { editionId: row!.id, delta: 10, type: "receipt", reasonCode: "opening_stock", actorId: "seed", idempotencyKey: `bookdemics-seed:${row!.id}` }),
      );
    }
  }

  // Curated lists: the first (sort 0) is featured on the home page.
  const lists: Array<{ slug: string; name: string; description: string; pick: (e: CatalogueEntry) => boolean }> = [
    { slug: "bond-11-plus", name: "Bond 11+ assessment papers", description: "Practice papers in English, maths and reasoning, from 5 to 11+.", pick: (e) => e.series === "Bond 11+" },
    { slug: "early-years", name: "Early years: Get Set and Nursery", description: "Schofield & Sims activity books for nursery and reception.", pick: (e) => e.series === "Get Set" || e.series === "Schofield & Sims Nursery" },
    { slug: "collins-primary", name: "Collins primary", description: "English skills, mental maths, phonics, geography and science for Primary 1–6.", pick: (e) => e.publisher === "Collins" },
    { slug: "inspirational-books", name: "Inspirational books", description: "Business, money, faith and personal growth.", pick: (e) => e.category === "general" },
  ];
  for (const [sort, l] of lists.entries()) {
    const [list] = await db.insert(curatedList).values({ slug: l.slug, name: l.name, description: l.description, sort }).returning();
    const items = entries.filter((e) => l.pick(e) && !e.issues.length && e.inStock);
    await db.insert(curatedListItem).values(items.map((e, i) => ({ listId: list!.id, editionId: editionByWoo.get(e.wooId)!, sort: i }))).onConflictDoNothing();
  }

  return { skipped: false, editions: entries.length, hidden, covers: coverCount };
}
