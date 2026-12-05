/**
 * Shared catalogue setup for both seed catalogues: store location, delivery zones (D-013),
 * levels and classes, subjects and curricula. Idempotent: existing rows are reused.
 */
import { eq } from "drizzle-orm";
import type { Db } from "../src/client";
import { curriculum, deliveryZone, level, location, schoolClass, subject } from "../src/schema";
import * as inventory from "../src/services/inventory";

export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
export const naira = (n: number) => BigInt(n) * 100n;

export const LEVELS = [
  { slug: "nursery", name: "Nursery", classes: ["Nursery 1", "Nursery 2"] },
  { slug: "primary", name: "Primary", classes: ["Primary 1", "Primary 2", "Primary 3", "Primary 4", "Primary 5", "Primary 6"] },
  { slug: "junior-secondary", name: "Junior Secondary", classes: ["JSS 1", "JSS 2", "JSS 3"] },
  { slug: "senior-secondary", name: "Senior Secondary", classes: ["SS 1", "SS 2", "SS 3"] },
];
export const SUBJECTS = [
  "Mathematics",
  "English Language",
  "Basic Science",
  "Basic Technology",
  "Social Studies",
  "Civic Education",
  "Biology",
  "Chemistry",
  "Physics",
  "Literature in English",
  "Economics",
  "Agricultural Science",
  "Computer Studies",
  "Christian Religious Studies",
  "Islamic Studies",
  "French",
  "Verbal Reasoning",
  "Non-verbal Reasoning",
  "Geography",
];
export const CURRICULA = ["NERDC (UBE)", "WAEC", "NECO", "BECE", "JAMB/UTME", "Cambridge IGCSE", "Cambridge Checkpoint", "Cambridge Primary", "UK 11+"];

async function idFor<T extends { id: string }>(find: () => Promise<T[]>, create: () => Promise<T[]>): Promise<string> {
  const [row] = await find();
  if (row) return row.id;
  return (await create())[0]!.id;
}

export async function seedCatalogueBase(db: Db) {
  await db.insert(location).values({ slug: inventory.DEFAULT_LOCATION_SLUG, name: "Abuja main store" }).onConflictDoNothing();
  await db
    .insert(deliveryZone)
    .values([
      { slug: "abuja-central", name: "Abuja Central (AMAC)", city: "Abuja", feeKobo: naira(2000), eta: "1–2 working days", podEligible: true, sort: 1 },
      { slug: "abuja-outer", name: "Abuja Outer (Bwari, Kuje, Gwagwalada, Kubwa)", city: "Abuja", feeKobo: naira(3500), eta: "2–3 working days", podEligible: true, sort: 2 },
      { slug: "lagos-mainland", name: "Lagos Mainland", city: "Lagos", feeKobo: naira(4000), eta: "3–5 working days", podEligible: true, sort: 3 },
      { slug: "lagos-island", name: "Lagos Island, Lekki, Ajah", city: "Lagos", feeKobo: naira(4500), eta: "3–5 working days", podEligible: true, sort: 4 },
      { slug: "port-harcourt", name: "Port Harcourt", city: "Port Harcourt", feeKobo: naira(4500), eta: "3–5 working days", podEligible: true, sort: 5 },
      { slug: "pickup-abuja", name: "Pick up at our Abuja store", city: "Abuja", kind: "pickup", feeKobo: 0n, eta: "Ready same day when in stock", podEligible: true, sort: 6 },
      { slug: "other-states", name: "Other states (we'll quote delivery)", city: "Other", kind: "quote", feeKobo: 0n, eta: "Quoted on request", sort: 7 },
    ])
    .onConflictDoNothing();

  const levelIds = new Map<string, string>();
  const classIds = new Map<string, string>();
  let sort = 0;
  for (const [i, l] of LEVELS.entries()) {
    const levelId = await idFor(() => db.select().from(level).where(eq(level.slug, l.slug)), () => db.insert(level).values({ slug: l.slug, name: l.name, sort: i }).returning());
    levelIds.set(l.slug, levelId);
    for (const c of l.classes) {
      const s = sort++;
      classIds.set(c, await idFor(() => db.select().from(schoolClass).where(eq(schoolClass.slug, slugify(c))), () => db.insert(schoolClass).values({ levelId, slug: slugify(c), name: c, sort: s }).returning()));
    }
  }
  const subjectIds = new Map<string, string>();
  for (const s of SUBJECTS) subjectIds.set(s, await idFor(() => db.select().from(subject).where(eq(subject.slug, slugify(s))), () => db.insert(subject).values({ slug: slugify(s), name: s }).returning()));
  const curriculumIds = new Map<string, string>();
  for (const c of CURRICULA) curriculumIds.set(c, await idFor(() => db.select().from(curriculum).where(eq(curriculum.slug, slugify(c))), () => db.insert(curriculum).values({ slug: slugify(c), name: c }).returning()));
  return { levelIds, classIds, subjectIds, curriculumIds };
}
