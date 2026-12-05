/**
 * Catalogue reads for the public store (PUB-001…004). Search per ADR-006:
 * exact ISBN → trigram/full-text on title search_text → taxonomy terms (class, subject).
 */
import { looksLikeIsbn, normaliseIsbn, stockStatus, type StockBadgeStatus } from "@bookdemics/core";
import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { DbOrTx } from "../client";
import {
  curatedList,
  curatedListItem,
  curriculum,
  edition,
  editionClass,
  editionCurriculum,
  editionSubject,
  level,
  publisher,
  schoolClass,
  stockLevel,
  subject,
  title,
} from "../schema";

export interface EditionCard {
  editionId: string;
  slug: string;
  sku: string;
  titleId: string;
  titleSlug: string;
  titleName: string;
  authors: string[];
  category: string;
  editionLabel: string;
  format: string;
  publisherName: string | null;
  publicationYear: number | null;
  isbn13: string | null;
  priceKobo: bigint;
  status: string;
  available: number;
  stock: StockBadgeStatus;
  classes: string[];
  subjects: string[];
  /** Public cover image path, or null for the typographic placeholder (A-011). */
  coverImage: string | null;
}

const availableExpr = sql<number>`coalesce((select sum(${stockLevel.onHand} - ${stockLevel.reserved}) from ${stockLevel} where ${stockLevel.editionId} = ${edition.id}), 0)::int`;
const classesExpr = sql<string[]>`coalesce((select array_agg(${schoolClass.name} order by ${schoolClass.sort}) from ${editionClass} join ${schoolClass} on ${schoolClass.id} = ${editionClass.classId} where ${editionClass.editionId} = ${edition.id}), '{}')`;
const subjectsExpr = sql<string[]>`coalesce((select array_agg(${subject.name} order by ${subject.name}) from ${editionSubject} join ${subject} on ${subject.id} = ${editionSubject.subjectId} where ${editionSubject.editionId} = ${edition.id}), '{}')`;

function cardSelect() {
  return {
    editionId: edition.id,
    slug: edition.slug,
    sku: edition.sku,
    titleId: title.id,
    titleSlug: title.slug,
    titleName: title.name,
    authors: title.authors,
    category: title.category,
    editionLabel: edition.editionLabel,
    format: edition.format,
    publisherName: publisher.name,
    publicationYear: edition.publicationYear,
    isbn13: edition.isbn13,
    priceKobo: edition.priceKobo,
    status: edition.status,
    available: availableExpr,
    classes: classesExpr,
    subjects: subjectsExpr,
    coverImage: edition.coverImage,
  };
}

function toCard(r: Omit<EditionCard, "stock">): EditionCard {
  return { ...r, available: Number(r.available), stock: stockStatus(Number(r.available), r.status === "active") };
}

async function cardsWhere(db: DbOrTx, where: SQL | undefined, orderBy: SQL[] = [asc(title.name), asc(edition.publicationYear)], limit = 200) {
  const rows = await db
    .select(cardSelect())
    .from(edition)
    .innerJoin(title, eq(title.id, edition.titleId))
    .leftJoin(publisher, eq(publisher.id, edition.publisherId))
    .where(and(sql`${edition.status} <> 'withdrawn'`, where))
    .orderBy(...orderBy)
    .limit(limit);
  return rows.map(toCard);
}

export async function editionBySlug(db: DbOrTx, slug: string) {
  const [card] = await cardsWhere(db, eq(edition.slug, slug), undefined, 1);
  if (!card) return null;
  const [t] = await db.select().from(title).where(eq(title.id, card.titleId));
  const others = await cardsWhere(db, eq(edition.titleId, card.titleId), [sql`${edition.publicationYear} desc nulls last`]);
  const curricula = await db
    .select({ name: curriculum.name })
    .from(editionCurriculum)
    .innerJoin(curriculum, eq(curriculum.id, editionCurriculum.curriculumId))
    .where(eq(editionCurriculum.editionId, card.editionId));
  return { card, title: t!, editions: others, curricula: curricula.map((c) => c.name) };
}

export async function editionsByIds(db: DbOrTx, ids: string[]) {
  if (ids.length === 0) return [];
  return cardsWhere(db, inArray(edition.id, ids));
}

export interface SearchResult {
  kind: "isbn" | "text" | "empty";
  isbnMatch?: EditionCard;
  groups: Array<{ titleId: string; titleName: string; titleSlug: string; authors: string[]; editions: EditionCard[] }>;
  total: number;
}

export interface BrowseFilters {
  level?: string;
  class?: string;
  subject?: string;
  curriculum?: string;
  publisher?: string;
  category?: string;
}

function filterSql(f: BrowseFilters): SQL[] {
  const parts: SQL[] = [];
  if (f.class)
    parts.push(sql`exists (select 1 from ${editionClass} ec join ${schoolClass} c on c.id = ec.class_id where ec.edition_id = ${edition.id} and c.slug = ${f.class})`);
  if (f.level)
    parts.push(
      sql`exists (select 1 from ${editionClass} ec join ${schoolClass} c on c.id = ec.class_id join ${level} l on l.id = c.level_id where ec.edition_id = ${edition.id} and l.slug = ${f.level})`,
    );
  if (f.subject)
    parts.push(sql`exists (select 1 from ${editionSubject} es join ${subject} s on s.id = es.subject_id where es.edition_id = ${edition.id} and s.slug = ${f.subject})`);
  if (f.curriculum)
    parts.push(
      sql`exists (select 1 from ${editionCurriculum} ecu join ${curriculum} cu on cu.id = ecu.curriculum_id where ecu.edition_id = ${edition.id} and cu.slug = ${f.curriculum})`,
    );
  if (f.publisher) parts.push(sql`${publisher.slug} = ${f.publisher}`);
  if (f.category) parts.push(sql`${title.category} = ${f.category}`);
  return parts;
}

function groupCards(cards: EditionCard[]): SearchResult["groups"] {
  const groups = new Map<string, SearchResult["groups"][number]>();
  for (const c of cards) {
    const g = groups.get(c.titleId) ?? { titleId: c.titleId, titleName: c.titleName, titleSlug: c.titleSlug, authors: c.authors, editions: [] };
    g.editions.push(c);
    groups.set(c.titleId, g);
  }
  return [...groups.values()];
}

/**
 * Text search. Each word must match the title text (trigram word similarity, so
 * typos and partial words work), a class or subject name, or a publisher.
 */
export async function searchCatalogue(db: DbOrTx, q: string, filters: BrowseFilters = {}): Promise<SearchResult> {
  const query = q.trim().slice(0, 100);
  if (!query && Object.values(filters).every((v) => !v)) return { kind: "empty", groups: [], total: 0 };

  if (query && looksLikeIsbn(query)) {
    const isbn = normaliseIsbn(query)!;
    const cards = await cardsWhere(db, eq(edition.isbn13, isbn));
    if (cards[0]) {
      const all = await cardsWhere(db, eq(edition.titleId, cards[0].titleId));
      return { kind: "isbn", isbnMatch: cards[0], groups: groupCards(all), total: all.length };
    }
    return { kind: "isbn", groups: [], total: 0 };
  }

  const words = query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 0)
    .slice(0, 8);
  // Normalise "jss 1" → "jss1"-style class tokens by also matching joined pairs.
  const wordConds = words.map((w) => {
    const like = `%${w}%`;
    return sql`(
      ${title.searchText} like ${like}
      or (length(${w}) >= 5 and word_similarity(${w}, ${title.searchText}) >= 0.6)
      or exists (select 1 from ${editionClass} ec join ${schoolClass} c on c.id = ec.class_id where ec.edition_id = ${edition.id} and (lower(c.name) like ${like} or replace(lower(c.name), ' ', '') like ${like}))
      or exists (select 1 from ${editionSubject} es join ${subject} s on s.id = es.subject_id where es.edition_id = ${edition.id} and (lower(s.name) like ${like} or (length(${w}) >= 5 and word_similarity(${w}, lower(s.name)) >= 0.6)))
      or lower(coalesce(${publisher.name}, '')) like ${like}
    )`;
  });
  const where = and(...wordConds, ...filterSql(filters));
  const rank = words.length
    ? sql`word_similarity(${words.join(" ")}, ${title.searchText}) desc`
    : sql`${title.name} asc`;
  const cards = await cardsWhere(db, where, [rank, asc(title.name), sql`${edition.publicationYear} desc nulls last`], 120);
  return { kind: "text", groups: groupCards(cards), total: cards.length };
}

export async function browse(db: DbOrTx, filters: BrowseFilters) {
  const cards = await cardsWhere(db, and(...filterSql(filters)));
  return groupCards(cards);
}

export async function taxonomy(db: DbOrTx) {
  const [levels, classes, subjects, curricula, publishers] = await Promise.all([
    db.select().from(level).orderBy(asc(level.sort)),
    db.select().from(schoolClass).orderBy(asc(schoolClass.sort)),
    db.select().from(subject).orderBy(asc(subject.name)),
    db.select().from(curriculum).orderBy(asc(curriculum.name)),
    db.select().from(publisher).orderBy(asc(publisher.name)),
  ]);
  return { levels, classes, subjects, curricula, publishers };
}

/** Class ids that have at least one active edition, so empty classes can be hidden on the home page. */
export async function classIdsWithBooks(db: DbOrTx): Promise<Set<string>> {
  const rows = await db
    .selectDistinct({ id: editionClass.classId })
    .from(editionClass)
    .innerJoin(edition, eq(edition.id, editionClass.editionId))
    .where(eq(edition.status, "active"));
  return new Set(rows.map((r) => r.id));
}

/** The home page's featured list: the curated list with the lowest sort. */
export async function featuredList(db: DbOrTx, limit = 4) {
  const [list] = await db.select().from(curatedList).orderBy(asc(curatedList.sort), asc(curatedList.name)).limit(1);
  if (!list) return null;
  const items = await db.select({ editionId: curatedListItem.editionId }).from(curatedListItem).where(eq(curatedListItem.listId, list.id)).orderBy(asc(curatedListItem.sort)).limit(limit);
  const cards = await editionsByIds(db, items.map((i) => i.editionId));
  const byId = new Map(cards.map((c) => [c.editionId, c]));
  return { list, cards: items.map((i) => byId.get(i.editionId)).filter((c): c is EditionCard => !!c) };
}
