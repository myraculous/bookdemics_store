/**
 * Refresh the real catalogue from bookdemics.com.ng (D-020).
 *
 *   pnpm --filter @bookdemics/db catalogue:pull            # products + covers
 *   pnpm --filter @bookdemics/db catalogue:pull --no-covers
 *
 * 1. Reads every product from the shop's public WooCommerce Store API and writes
 *    data/bookdemics-store-api.snapshot.json.
 * 2. Downloads each product's full-size image and cleans it up for the store: flattens transparency onto
 *    white, trims the white padding around the cover, resizes to fit 480×640 (never enlarging) and saves
 *    WebP to apps/web/public/covers/bookdemics/<slug>.webp. Images shared by several products, known
 *    mismatches (COVER_MISMATCH) and images too small to read are skipped, so those books keep the
 *    typographic placeholder.
 * 3. Writes data/bookdemics-covers.json, which the seed reads.
 * Then run `pnpm db:reset` (or seed a fresh database) to load it.
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { COVER_MISMATCH, COVERS_PATH, describeProduct, SNAPSHOT_PATH, type WooProduct } from "./bookdemics-catalogue";

const SHOP = process.env.BOOKDEMICS_SHOP_URL ?? "https://bookdemics.com.ng";
const here = path.dirname(fileURLToPath(import.meta.url));
const COVER_DIR = path.resolve(here, "../../../apps/web/public/covers/bookdemics");
const withCovers = !process.argv.includes("--no-covers");
const UA = { "User-Agent": "BookdemicsCatalogueSync/1.0" };

async function fetchProducts(): Promise<WooProduct[]> {
  const all: WooProduct[] = [];
  for (let page = 1; page < 50; page++) {
    const res = await fetch(`${SHOP}/wp-json/wc/store/v1/products?per_page=100&page=${page}`, { headers: UA });
    if (!res.ok) throw new Error(`Store API page ${page}: HTTP ${res.status}`);
    const batch = (await res.json()) as Array<WooProduct & Record<string, unknown>>;
    for (const p of batch) {
      all.push({
        id: p.id,
        name: p.name,
        permalink: p.permalink,
        short_description: p.short_description,
        description: p.description,
        prices: { price: p.prices.price, regular_price: p.prices.regular_price, currency_minor_unit: p.prices.currency_minor_unit },
        categories: p.categories.map((c) => ({ name: c.name })),
        images: p.images.slice(0, 1).map((i) => ({ src: i.src })),
        is_in_stock: p.is_in_stock,
      });
    }
    if (batch.length < 100) break;
  }
  return all;
}

/** Clean one cover: white background, padding trimmed, fits 480×640, WebP. Returns null when unusable. */
export async function processCover(input: Buffer): Promise<Buffer | null> {
  // Two passes: sharp trims before it flattens within one pipeline, so flatten first.
  const flat = await sharp(input).flatten({ background: "#ffffff" }).png().toBuffer().catch(() => null);
  if (!flat) return null;
  const trimmed = await sharp(flat)
    .trim({ background: "#ffffff", threshold: 18 })
    .toBuffer({ resolveWithObject: true })
    .catch(() => null);
  if (!trimmed || trimmed.info.width < 120 || trimmed.info.height < 120) return null;
  return sharp(trimmed.data).resize({ width: 480, height: 640, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
}

async function main() {
  const products = await fetchProducts();
  writeFileSync(
    SNAPSHOT_PATH,
    JSON.stringify({ source: `${SHOP}/wp-json/wc/store/v1/products`, fetchedAt: new Date().toISOString().slice(0, 10), products }, null, 1) + "\n",
  );
  console.log(`${products.length} products → ${path.relative(process.cwd(), SNAPSHOT_PATH)}`);
  if (!withCovers) return;

  mkdirSync(COVER_DIR, { recursive: true });
  const downloads = new Map<number, Buffer>();
  const byHash = new Map<string, number[]>();
  const skipped: Record<string, string> = {};
  for (const p of products) {
    if (COVER_MISMATCH[p.id]) {
      skipped[p.id] = `shop image ${COVER_MISMATCH[p.id]}`;
      continue;
    }
    const src = p.images[0]?.src;
    if (!src) {
      skipped[p.id] = "no image";
      continue;
    }
    const res = await fetch(src, { headers: UA });
    if (!res.ok) {
      skipped[p.id] = `download failed (HTTP ${res.status})`;
      continue;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    downloads.set(p.id, buf);
    const h = createHash("sha256").update(buf).digest("hex");
    byHash.set(h, [...(byHash.get(h) ?? []), p.id]);
  }
  for (const ids of byHash.values()) if (ids.length > 1) for (const id of ids) skipped[id] = `same image as ${ids.length - 1} other product(s)`;

  const covers: Record<string, string> = {};
  for (const p of products) {
    const buf = downloads.get(p.id);
    if (!buf || skipped[p.id]) continue;
    const out = await processCover(buf);
    if (!out) {
      skipped[p.id] = "image too small or unreadable";
      continue;
    }
    const file = `${describeProduct(p).slug}.webp`;
    writeFileSync(path.join(COVER_DIR, file), out);
    covers[p.id] = `/covers/bookdemics/${file}`;
  }
  writeFileSync(COVERS_PATH, JSON.stringify({ generatedAt: new Date().toISOString(), covers, skipped }, null, 1) + "\n");
  console.log(`${Object.keys(covers).length} covers saved, ${Object.keys(skipped).length} kept as placeholders → ${path.relative(process.cwd(), COVERS_PATH)}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) await main();
