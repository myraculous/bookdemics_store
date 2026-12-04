/**
 * Synthetic demo catalogue (DEMO_STORY.md §1). Titles, authors, publishers and ISBNs are
 * invented; ISBNs use the 978-0-00- prefix with valid check digits.
 */
import { eq } from "drizzle-orm";
import type { Db } from "../src/client";
import {
  curatedList,
  curatedListItem,
  curriculum,
  deliveryZone,
  edition,
  editionClass,
  editionCurriculum,
  editionSubject,
  level,
  location,
  publisher,
  schoolClass,
  subject,
  title,
} from "../src/schema";
import * as inventory from "../src/services/inventory";

function isbn(n: number): string {
  const first12 = `978000${String(n).padStart(6, "0")}`;
  let t = 0;
  for (let i = 0; i < 12; i++) t += Number(first12[i]) * (i % 2 ? 3 : 1);
  return first12 + ((10 - (t % 10)) % 10);
}
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const naira = (n: number) => BigInt(n) * 100n;

const LEVELS = [
  { slug: "nursery", name: "Nursery", classes: ["Nursery 1", "Nursery 2"] },
  { slug: "primary", name: "Primary", classes: ["Primary 1", "Primary 2", "Primary 3", "Primary 4", "Primary 5", "Primary 6"] },
  { slug: "junior-secondary", name: "Junior Secondary", classes: ["JSS 1", "JSS 2", "JSS 3"] },
  { slug: "senior-secondary", name: "Senior Secondary", classes: ["SS 1", "SS 2", "SS 3"] },
];
const SUBJECTS = [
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
];
const CURRICULA = ["NERDC (UBE)", "WAEC", "NECO", "BECE", "JAMB/UTME", "Cambridge IGCSE", "Cambridge Checkpoint"];
const PUBLISHERS = ["Savannah Press", "Ivory Crest Publishers", "Niger Bend Books", "Zuma Rock Educational", "Harmattan House", "Delta Lantern Press"];
const SERIES_BY_SUBJECT: Record<string, string> = {
  Mathematics: "New Horizon Mathematics",
  "English Language": "Bright Path English",
  "Basic Science": "Discover Basic Science",
  "Basic Technology": "Make & Build Technology",
  "Social Studies": "Our Community Social Studies",
  "Civic Education": "Good Citizen Civic Education",
  Biology: "Living World Biology",
  Chemistry: "Elements Chemistry",
  Physics: "Forces Physics",
  Economics: "Market Square Economics",
  "Agricultural Science": "Green Fields Agriculture",
  "Computer Studies": "Byte Wise Computer Studies",
  "Christian Religious Studies": "Faith & Life CRS",
  "Islamic Studies": "Noor Islamic Studies",
  French: "Bonjour Nigeria French",
};
const AUTHORS = ["Adaeze Obi", "Musa Bello", "Funke Adeyemi", "Chinedu Okeke", "Halima Yusuf", "Tunde Bakare", "Ngozi Eze", "Ibrahim Sani", "Grace Udo", "Emeka Nwosu"];
const LITERATURE = [
  { name: "The Harmattan Bridge", author: "Adaeze Obi", classes: ["SS 1", "SS 2"] },
  { name: "Songs of the River Niger", author: "Musa Bello", classes: ["SS 2", "SS 3"] },
  { name: "The Bursar's Daughter", author: "Funke Adeyemi", classes: ["JSS 3", "SS 1"] },
  { name: "Lanterns on Ahmadu Bello Way", author: "Chinedu Okeke", classes: ["SS 3"] },
  { name: "Mama Put and Other Stories", author: "Ngozi Eze", classes: ["JSS 2", "JSS 3"] },
  { name: "Rain Over Jos Plateau", author: "Ibrahim Sani", classes: ["JSS 1", "JSS 2"] },
];
const READERS = ["Kemi and the Kite", "The Talking Drum", "Zainab Goes to Market", "Obi's Big Race", "A Lion in Yankari", "Market Day in Kano"];

export async function seedDemoCatalogue(db: Db) {
  const existing = await db.select({ id: edition.id }).from(edition).limit(1);
  if (existing.length) return { skipped: true, editions: 0 };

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
    const [row] = await db.insert(level).values({ slug: l.slug, name: l.name, sort: i }).returning();
    levelIds.set(l.slug, row!.id);
    for (const c of l.classes) {
      const [cr] = await db.insert(schoolClass).values({ levelId: row!.id, slug: slugify(c), name: c, sort: sort++ }).returning();
      classIds.set(c, cr!.id);
    }
  }
  const subjectIds = new Map<string, string>();
  for (const s of SUBJECTS) subjectIds.set(s, (await db.insert(subject).values({ slug: slugify(s), name: s }).returning())[0]!.id);
  const curriculumIds = new Map<string, string>();
  for (const c of CURRICULA) curriculumIds.set(c, (await db.insert(curriculum).values({ slug: slugify(c), name: c }).returning())[0]!.id);
  const publisherIds = new Map<string, string>();
  for (const p of PUBLISHERS) publisherIds.set(p, (await db.insert(publisher).values({ name: p, slug: slugify(p) }).returning())[0]!.id);

  let isbnSeq = 10;
  let skuSeq = 1;
  let count = 0;
  const createdBySlug = new Map<string, string>();

  async function addTitle(opts: {
    name: string;
    authors: string[];
    category: "textbook" | "workbook" | "literature" | "exam_prep" | "general";
    series?: string;
    description: string;
    editions: Array<{ label: string; year: number; publisher: string; priceNaira: number; onHand: number; isbnNo?: number | null; status?: "active" | "superseded" }>;
    classes: string[];
    subjects: string[];
    curricula: string[];
  }) {
    const tSlug = slugify(opts.name);
    const [t] = await db
      .insert(title)
      .values({ slug: tSlug, name: opts.name, authors: opts.authors, category: opts.category, series: opts.series, description: opts.description })
      .returning();
    const ids: string[] = [];
    for (const e of opts.editions) {
      const isbn13 = e.isbnNo === null ? null : isbn(e.isbnNo ?? isbnSeq++);
      const slug = `${tSlug}-${slugify(e.label)}-${e.year}`;
      const [row] = await db
        .insert(edition)
        .values({
          titleId: t!.id,
          sku: `BD-${String(skuSeq++).padStart(6, "0")}`,
          slug,
          isbn13,
          editionLabel: e.label,
          publisherId: publisherIds.get(e.publisher)!,
          publicationYear: e.year,
          priceKobo: naira(e.priceNaira),
          status: e.status ?? "active",
          coverLicence: "placeholder",
        })
        .returning();
      ids.push(row!.id);
      createdBySlug.set(slug, row!.id);
      for (const c of opts.classes) await db.insert(editionClass).values({ editionId: row!.id, classId: classIds.get(c)! }).onConflictDoNothing();
      for (const s of opts.subjects) await db.insert(editionSubject).values({ editionId: row!.id, subjectId: subjectIds.get(s)! }).onConflictDoNothing();
      for (const c of opts.curricula) await db.insert(editionCurriculum).values({ editionId: row!.id, curriculumId: curriculumIds.get(c)! }).onConflictDoNothing();
      if (e.onHand > 0) {
        await db.transaction((tx) =>
          inventory.adjustOnHand(tx, { editionId: row!.id, delta: e.onHand, type: "receipt", reasonCode: "demo_seed", actorId: "seed", idempotencyKey: `demo-seed:${row!.id}` }),
        );
      }
      count++;
    }
    if (ids.length > 1) {
      // Older editions point to the newest (RPT-004 uses this for next-term diffs).
      const newest = ids[0]!;
      for (const id of ids.slice(1)) {
        const e = opts.editions[ids.indexOf(id)];
        if (e?.status === "superseded") await db.update(edition).set({ supersededByEditionId: newest }).where(eq(edition.id, id));
      }
    }
    return ids;
  }

  // Story anchors (AC-01, AC-02, DS-1)
  const nhm = await addTitle({
    name: "New Horizon Mathematics for JSS 1",
    authors: ["Musa Bello", "Grace Udo"],
    category: "textbook",
    series: "New Horizon Mathematics",
    description: "Core mathematics for the first year of junior secondary, aligned to the NERDC Basic Education curriculum.",
    editions: [
      { label: "5th ed.", year: 2023, publisher: "Savannah Press", priceNaira: 6500, onHand: 12, isbnNo: 2 },
      { label: "4th ed.", year: 2014, publisher: "Savannah Press", priceNaira: 5200, onHand: 0, isbnNo: 1, status: "superseded" },
    ],
    classes: ["JSS 1"],
    subjects: ["Mathematics"],
    curricula: ["NERDC (UBE)", "BECE"],
  });
  await addTitle({
    name: "The Harmattan Bridge",
    authors: ["Adaeze Obi"],
    category: "literature",
    description: "A novel of two families on either side of a bridge during one dry season. Recommended prose text.",
    editions: [{ label: "1st ed.", year: 2019, publisher: "Savannah Press", priceNaira: 3500, onHand: 1 }],
    classes: ["SS 1", "SS 2"],
    subjects: ["Literature in English"],
    curricula: ["WAEC", "NECO"],
  });

  // Series textbooks and workbooks across classes and subjects
  const secondaryCore: Record<string, string[]> = {
    "JSS 1": ["English Language", "Basic Science", "Basic Technology", "Social Studies", "Civic Education", "Computer Studies", "French"],
    "JSS 2": ["Mathematics", "English Language", "Basic Science", "Basic Technology", "Social Studies", "Civic Education"],
    "JSS 3": ["Mathematics", "English Language", "Basic Science", "Civic Education", "Computer Studies"],
    "SS 1": ["Mathematics", "English Language", "Biology", "Chemistry", "Physics", "Economics"],
    "SS 2": ["Mathematics", "English Language", "Biology", "Chemistry", "Physics", "Agricultural Science"],
    "SS 3": ["Mathematics", "English Language", "Biology", "Economics"],
  };
  let k = 0;
  for (const [cls, subjects] of Object.entries(secondaryCore)) {
    for (const s of subjects) {
      k++;
      const series = SERIES_BY_SUBJECT[s] ?? `${s} Today`;
      const senior = cls.startsWith("SS");
      const twoEditions = k % 4 === 0;
      const stock = [0, 1, 3, 8, 15, 25, 40][k % 7]!;
      await addTitle({
        name: `${series} for ${cls}`,
        authors: [AUTHORS[k % AUTHORS.length]!, ...(k % 3 === 0 ? [AUTHORS[(k + 3) % AUTHORS.length]!] : [])],
        category: "textbook",
        series,
        description: `${s} for ${cls}, with worked examples, class activities and end-of-term revision.`,
        editions: [
          { label: twoEditions ? "3rd ed." : "2nd ed.", year: 2022 + (k % 3), publisher: PUBLISHERS[k % PUBLISHERS.length]!, priceNaira: (senior ? 5500 : 4200) + (k % 5) * 300, onHand: stock },
          ...(twoEditions
            ? [{ label: "2nd ed.", year: 2017, publisher: PUBLISHERS[k % PUBLISHERS.length]!, priceNaira: (senior ? 4800 : 3800) + (k % 5) * 200, onHand: k % 2 ? 2 : 0, status: "superseded" as const }]
            : []),
        ],
        classes: [cls],
        subjects: [s],
        curricula: senior ? ["WAEC", "NECO"] : ["NERDC (UBE)", "BECE"],
      });
      if (k % 3 === 0) {
        await addTitle({
          name: `${series} Workbook ${cls}`,
          authors: [AUTHORS[(k + 1) % AUTHORS.length]!],
          category: "workbook",
          series,
          description: `Practice exercises to accompany ${series} for ${cls}.`,
          editions: [{ label: "1st ed.", year: 2023, publisher: PUBLISHERS[(k + 2) % PUBLISHERS.length]!, priceNaira: 2200 + (k % 4) * 150, onHand: [0, 6, 20][k % 3]! }],
          classes: [cls],
          subjects: [s],
          curricula: senior ? ["WAEC", "NECO"] : ["NERDC (UBE)"],
        });
      }
    }
  }
  // Primary series
  for (const [i, cls] of LEVELS[1]!.classes.entries()) {
    for (const [j, s] of ["Mathematics", "English Language", "Basic Science", "Social Studies"].entries()) {
      const series = SERIES_BY_SUBJECT[s]!.replace("Mathematics", "Maths");
      await addTitle({
        name: `${series} ${cls.replace("Primary", "Pupil's Book")}`,
        authors: [AUTHORS[(i + j) % AUTHORS.length]!],
        category: "textbook",
        series,
        description: `${s} pupil's book for ${cls}.`,
        editions: [{ label: "4th ed.", year: 2021 + ((i + j) % 4), publisher: PUBLISHERS[(i + j) % PUBLISHERS.length]!, priceNaira: 2800 + i * 150, onHand: [30, 12, 4, 0][(i + j) % 4]! }],
        classes: [cls],
        subjects: [s],
        curricula: ["NERDC (UBE)"],
      });
    }
  }
  // Literature
  for (const [i, lit] of LITERATURE.slice(1).entries()) {
    await addTitle({
      name: lit.name,
      authors: [lit.author],
      category: "literature",
      description: "Prose fiction recommended for literature classes and reading clubs.",
      editions: [{ label: "1st ed.", year: 2016 + i, publisher: PUBLISHERS[i % PUBLISHERS.length]!, priceNaira: 2500 + i * 250, onHand: [4, 18, 0, 9, 2][i]! }],
      classes: lit.classes,
      subjects: ["Literature in English"],
      curricula: lit.classes.some((c) => c.startsWith("SS")) ? ["WAEC", "NECO"] : ["BECE"],
    });
  }
  // Exam prep
  for (const [i, ex] of [
    { name: "WAEC Past Questions: Mathematics 2010–2025", s: "Mathematics", cls: ["SS 3"], cu: ["WAEC"] },
    { name: "WAEC Past Questions: English Language 2010–2025", s: "English Language", cls: ["SS 3"], cu: ["WAEC"] },
    { name: "NECO Practice Papers: Biology", s: "Biology", cls: ["SS 3"], cu: ["NECO"] },
    { name: "BECE Success: Basic Science and Technology", s: "Basic Science", cls: ["JSS 3"], cu: ["BECE"] },
    { name: "UTME Ready: Physics", s: "Physics", cls: ["SS 3"], cu: ["JAMB/UTME"] },
    { name: "Common Entrance Practice: Mathematics and English", s: "Mathematics", cls: ["Primary 6"], cu: ["NERDC (UBE)"] },
  ].entries()) {
    await addTitle({
      name: ex.name,
      authors: ["Bookdemics Exam Desk"],
      category: "exam_prep",
      description: "Past and practice questions with worked answers.",
      editions: [{ label: `${2024 + (i % 2)} ed.`, year: 2024 + (i % 2), publisher: "Zuma Rock Educational", priceNaira: 3000 + i * 200, onHand: [25, 0, 7, 14, 3, 40][i]! }],
      classes: ex.cls,
      subjects: [ex.s],
      curricula: ex.cu,
    });
  }
  // Readers without ISBN (PUB-003)
  for (const [i, r] of READERS.entries()) {
    await addTitle({
      name: r,
      authors: [AUTHORS[i % AUTHORS.length]!],
      category: "general",
      description: "Illustrated early reader.",
      editions: [{ label: "1st ed.", year: 2020 + (i % 4), publisher: "Harmattan House", priceNaira: 1500 + i * 100, onHand: [10, 0, 3, 22, 6, 1][i]!, isbnNo: null }],
      classes: i < 3 ? ["Nursery 1", "Nursery 2"] : ["Primary 1", "Primary 2"],
      subjects: ["English Language"],
      curricula: [],
    });
  }
  // Locally printed revision notes without ISBN
  for (const [i, s] of ["Mathematics", "English Language", "Basic Science", "Civic Education"].entries()) {
    await addTitle({
      name: `Revision Notes: ${s} (JSS)`,
      authors: ["Bookdemics Exam Desk"],
      category: "exam_prep",
      description: "Compact revision notes. Locally printed, no ISBN.",
      editions: [{ label: "2025 print", year: 2025, publisher: "Delta Lantern Press", priceNaira: 1200, onHand: [50, 0, 12, 5][i]!, isbnNo: null }],
      classes: ["JSS 1", "JSS 2", "JSS 3"],
      subjects: [s],
      curricula: ["BECE"],
    });
  }

  // Curated list for sharing (PUB-005)
  const [list] = await db
    .insert(curatedList)
    .values({ slug: "jss-1-core-textbooks", name: "JSS 1 core textbooks", description: "The core textbooks most Abuja schools ask for in JSS 1." })
    .returning();
  const jss1 = await db
    .select({ id: edition.id })
    .from(edition)
    .innerJoin(editionClass, eq(editionClass.editionId, edition.id))
    .innerJoin(title, eq(title.id, edition.titleId))
    .where(eq(editionClass.classId, classIds.get("JSS 1")!));
  const items = [nhm[0]!, ...jss1.map((r) => r.id).filter((id) => id !== nhm[0] && id !== nhm[1])].slice(0, 8);
  await db.insert(curatedListItem).values(items.map((editionId, i) => ({ listId: list!.id, editionId, sort: i }))).onConflictDoNothing();

  return { skipped: false, editions: count };
}
