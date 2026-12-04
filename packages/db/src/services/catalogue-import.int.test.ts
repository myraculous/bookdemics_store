import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../client";
import { edition, stockLevel, stockMovement } from "../schema";
import { baseFixtures } from "../testing-fixtures";
import { freshTestDb, testDatabaseUrl } from "../testing";
import { commitCatalogueImport, importPreview, stageCatalogueImport, CATALOGUE_TEMPLATE_HEADERS } from "./catalogue-import";

const header = CATALOGUE_TEMPLATE_HEADERS.join(",");
const row = (sku: string, isbn: string, title: string, price: string, qty: string) =>
  [sku, isbn, title, "A. Writer", "1st ed.", "paperback", "Import Press", "2024", price, "textbook", "", "", "", qty].join(",");

describe.skipIf(!testDatabaseUrl)("catalogue import (integration)", () => {
  let db: Db;
  let close: () => Promise<void>;

  beforeAll(async () => {
    ({ db, close } = await freshTestDb(30));
    await baseFixtures(db);
  });
  afterAll(async () => close?.());

  it("the downloadable template example row is itself valid", async () => {
    const { CATALOGUE_TEMPLATE_EXAMPLE } = await import("./catalogue-import");
    // Taxonomy isn't seeded in this test DB, so blank the class/subject/curriculum columns.
    const example = CATALOGUE_TEMPLATE_EXAMPLE.map((v, i) => ([10, 11, 12].includes(i) ? "" : v));
    const s = await stageCatalogueImport(db, { filename: "template.csv", text: [header, example.join(",")].join("\n"), actorId: "tester" });
    const p = await importPreview(db, s.batchId);
    expect(p!.rows[0]!.errors).toEqual([]);
    await (await import("./catalogue-import")).discardImport(db, s.batchId);
  });

  it("stages, flags bad rows, commits valid rows once (IMP-002/003)", async () => {
    const csv = [
      header,
      row("IMP-001", "978-0-00-000900-5", "Imported Science", "4500", "20"),
      row("IMP-002", "978-0-00-000900-4", "Bad ISBN Book", "3000", "5"),
      row("IMP-001", "", "Duplicate SKU", "3000", "1"),
      row("IMP-003", "", "No ISBN Workbook", "abc", "0"),
      row("IMP-004", "", "Plain Reader", "1200.50", "0"),
    ].join("\n");
    const staged = await stageCatalogueImport(db, { filename: "test.csv", text: csv, actorId: "tester" });
    expect(staged.duplicate).toBe(false);
    const again = await stageCatalogueImport(db, { filename: "test.csv", text: csv, actorId: "tester" });
    expect(again).toEqual({ batchId: staged.batchId, duplicate: true });

    const p = await importPreview(db, staged.batchId);
    expect(p!.batch.rowsValid).toBe(2);
    expect(p!.batch.rowsError).toBe(3);
    expect(p!.rows.find((r) => r.rowNumber === 3)!.errors.join()).toMatch(/check digit/);
    expect(p!.rows.find((r) => r.rowNumber === 4)!.errors.join()).toMatch(/Same SKU/);
    expect(p!.rows.find((r) => r.rowNumber === 5)!.errors.join()).toMatch(/Price/);

    // Two staff press "Import" at the same time: one commit, one receipt.
    const [a, b] = await Promise.all([commitCatalogueImport(db, staged.batchId, "tester"), commitCatalogueImport(db, staged.batchId, "tester")]);
    const results = [a, b].sort((x) => (x.alreadyCommitted ? 1 : -1));
    expect(results[0]).toMatchObject({ created: 2, updated: 0, received: 20, skipped: 3, alreadyCommitted: false });
    expect(results[1]!.alreadyCommitted).toBe(true);

    const [e] = await db.select().from(edition).where(eq(edition.sku, "IMP-001"));
    expect(e!.isbn13).toBe("9780000009005");
    expect(e!.priceKobo).toBe(450_000n);
    const [lv] = await db.select().from(stockLevel).where(eq(stockLevel.editionId, e!.id));
    expect(lv!.onHand).toBe(20);
    const moves = await db.select().from(stockMovement).where(eq(stockMovement.editionId, e!.id));
    expect(moves).toHaveLength(1);
    const [plain] = await db.select().from(edition).where(eq(edition.sku, "IMP-004"));
    expect(plain!.priceKobo).toBe(120_050n);
  });

  it("re-importing an SKU updates price instead of duplicating (CAT-004)", async () => {
    const csv = [header, row("IMP-001", "978-0-00-000900-5", "Imported Science", "4800", "0")].join("\n");
    const s = await stageCatalogueImport(db, { filename: "update.csv", text: csv, actorId: "tester" });
    const r = await commitCatalogueImport(db, s.batchId, "tester");
    expect(r).toMatchObject({ created: 0, updated: 1, received: 0 });
    const rows = await db.select().from(edition).where(eq(edition.sku, "IMP-001"));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.priceKobo).toBe(480_000n);
  });

  it("rejects a file without the template columns", async () => {
    await expect(stageCatalogueImport(db, { filename: "x.csv", text: "name,price\nA,1", actorId: "tester" })).rejects.toThrow(/Missing columns/);
  });
});
