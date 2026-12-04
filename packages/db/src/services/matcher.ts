/**
 * Booklist line matcher (ADR-006, INT-009). ISBN exact match first; otherwise trigram
 * similarity on title (+author), then edition hints. Never auto-picks between editions:
 * several live editions of one title → "ambiguous" for a person to choose.
 */
import { normaliseIsbn } from "@bookdemics/core";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { DbOrTx } from "../client";
import { edition, title, type MatchStatus } from "../schema";

export interface MatchInput {
  title: string;
  author?: string | null;
  isbn?: string | null;
  edition?: string | null;
  publisher?: string | null;
}
export interface MatchResult {
  status: MatchStatus;
  editionId: string | null;
  candidates: string[];
}

const STRONG = 0.62;
const WEAK = 0.4;

function editionHintMatches(hint: string, e: { editionLabel: string; publicationYear: number | null }) {
  const h = hint.toLowerCase();
  const ord = /(\d{1,2})(?:st|nd|rd|th)/.exec(h)?.[1];
  if (ord && new RegExp(`\\b${ord}(st|nd|rd|th)\\b`).test(e.editionLabel.toLowerCase())) return true;
  const year = /\b(19|20)\d{2}\b/.exec(h)?.[0];
  return !!year && String(e.publicationYear) === year;
}

export async function matchLine(db: DbOrTx, input: MatchInput): Promise<MatchResult> {
  const isbn = input.isbn ? normaliseIsbn(input.isbn) : null;
  if (isbn) {
    const [e] = await db.select({ id: edition.id, status: edition.status }).from(edition).where(eq(edition.isbn13, isbn));
    if (e) return { status: e.status === "withdrawn" ? "unavailable" : "matched", editionId: e.id, candidates: [e.id] };
  }
  const q = `${input.title} ${input.author ?? ""}`.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  if (q.length < 3) return { status: "needs_review", editionId: null, candidates: [] };
  const scored = (await db
    .select({ id: title.id, score: sql<number>`greatest(similarity(${q}, ${title.searchText}), word_similarity(${q}, ${title.searchText}) * 0.9)` })
    .from(title)
    .where(sql`${title.searchText} % ${q} or word_similarity(${q}, ${title.searchText}) > ${WEAK}`)
    .orderBy(sql`2 desc`)
    .limit(5)) as Array<{ id: string; score: number }>;
  const best = scored[0];
  if (!best || best.score < WEAK) return { status: "needs_review", editionId: null, candidates: [] };
  const close = scored.filter((s) => s.score >= best.score - 0.05).map((s) => s.id);
  const editions = await db
    .select({ id: edition.id, titleId: edition.titleId, editionLabel: edition.editionLabel, publicationYear: edition.publicationYear, status: edition.status })
    .from(edition)
    .where(and(inArray(edition.titleId, close), inArray(edition.status, ["active", "superseded"])))
    .orderBy(sql`${edition.publicationYear} desc nulls last`);
  if (!editions.length) return { status: "needs_review", editionId: null, candidates: [] };
  const hinted = input.edition ? editions.filter((e) => editionHintMatches(input.edition!, e)) : [];
  if (hinted.length === 1 && best.score >= WEAK) return { status: "matched", editionId: hinted[0]!.id, candidates: editions.map((e) => e.id) };
  if (editions.length === 1) {
    return { status: best.score >= STRONG ? "matched" : "suggested", editionId: editions[0]!.id, candidates: [editions[0]!.id] };
  }
  return { status: "ambiguous", editionId: null, candidates: editions.map((e) => e.id).slice(0, 6) };
}
