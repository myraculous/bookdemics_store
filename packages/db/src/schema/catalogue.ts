/** Catalogue (DATA_MODEL §2). Each edition/format is its own SKU (PUB-003). */
import { sql } from "drizzle-orm";
import { bigint, check, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const CATEGORIES = ["textbook", "workbook", "literature", "exam_prep", "general"] as const;
export type Category = (typeof CATEGORIES)[number];
export const FORMATS = ["paperback", "hardback", "spiral", "boxed_set"] as const;
export const EDITION_STATUSES = ["active", "superseded", "withdrawn"] as const;

export const publisher = pgTable("publisher", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  slug: text("slug").notNull().unique(),
});

export const title = pgTable("title", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  subtitle: text("subtitle"),
  authors: text("authors").array().notNull().default(sql`'{}'::text[]`),
  series: text("series"),
  description: text("description"),
  category: text("category", { enum: CATEGORIES }).notNull(),
  /** Lower-cased name, subtitle, authors and series; maintained by trigger (migration 0002). */
  searchText: text("search_text"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const edition = pgTable(
  "edition",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    titleId: uuid("title_id")
      .notNull()
      .references(() => title.id),
    sku: text("sku").notNull().unique(),
    slug: text("slug").notNull().unique(),
    isbn13: text("isbn13"),
    isbn10: text("isbn10"),
    editionLabel: text("edition_label").notNull(),
    format: text("format", { enum: FORMATS }).notNull().default("paperback"),
    publisherId: uuid("publisher_id").references(() => publisher.id),
    publicationYear: integer("publication_year"),
    priceKobo: bigint("price_kobo", { mode: "bigint" }).notNull(),
    status: text("status", { enum: EDITION_STATUSES }).notNull().default("active"),
    supersededByEditionId: uuid("superseded_by_edition_id"),
    coverAttachmentId: uuid("cover_attachment_id"),
    coverLicence: text("cover_licence"),
    /** Public cover image path (e.g. /covers/bookdemics/<slug>.webp). Covers are not private documents. */
    coverImage: text("cover_image"),
    /** Where this edition was imported from (e.g. bookdemics.com.ng product 1149), for refreshes. */
    sourceRef: text("source_ref"),
    weightG: integer("weight_g"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("edition_isbn13_uq").on(t.isbn13).where(sql`${t.isbn13} IS NOT NULL`),
    index("edition_title_idx").on(t.titleId),
    check("edition_price_positive", sql`${t.priceKobo} > 0`),
    check("edition_isbn13_format", sql`${t.isbn13} IS NULL OR ${t.isbn13} ~ '^[0-9]{13}$'`),
  ],
);

export const level = pgTable("level", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  sort: integer("sort").notNull().default(0),
});

export const schoolClass = pgTable("school_class", {
  id: uuid("id").primaryKey().defaultRandom(),
  levelId: uuid("level_id")
    .notNull()
    .references(() => level.id),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  sort: integer("sort").notNull().default(0),
});

export const subject = pgTable("subject", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
});

export const curriculum = pgTable("curriculum", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
});

export const editionClass = pgTable(
  "edition_class",
  {
    editionId: uuid("edition_id").notNull().references(() => edition.id, { onDelete: "cascade" }),
    classId: uuid("class_id").notNull().references(() => schoolClass.id),
  },
  (t) => [primaryKey({ columns: [t.editionId, t.classId] }), index("edition_class_class_idx").on(t.classId)],
);

export const editionSubject = pgTable(
  "edition_subject",
  {
    editionId: uuid("edition_id").notNull().references(() => edition.id, { onDelete: "cascade" }),
    subjectId: uuid("subject_id").notNull().references(() => subject.id),
  },
  (t) => [primaryKey({ columns: [t.editionId, t.subjectId] }), index("edition_subject_subject_idx").on(t.subjectId)],
);

export const editionCurriculum = pgTable(
  "edition_curriculum",
  {
    editionId: uuid("edition_id").notNull().references(() => edition.id, { onDelete: "cascade" }),
    curriculumId: uuid("curriculum_id").notNull().references(() => curriculum.id),
  },
  (t) => [primaryKey({ columns: [t.editionId, t.curriculumId] })],
);

export const curatedList = pgTable("curated_list", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  /** Lowest sort is featured on the home page. */
  sort: integer("sort").notNull().default(0),
});

export const curatedListItem = pgTable(
  "curated_list_item",
  {
    listId: uuid("list_id").notNull().references(() => curatedList.id, { onDelete: "cascade" }),
    editionId: uuid("edition_id").notNull().references(() => edition.id),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.listId, t.editionId] })],
);
