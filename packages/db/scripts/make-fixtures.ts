/**
 * Generate the synthetic demo/test fixtures named in SCENARIOS AC-03/AC-04 (DEMO_STORY §1).
 *   fixtures/greenfield_jss1_booklist.xlsx  sheets JSS1 (40 rows) and JSS2
 *   fixtures/sunrise_whatsapp.txt           12-line WhatsApp export
 *   fixtures/sunrise_note.ogg               short synthetic audio (tone; transcript typed by staff)
 * Run: pnpm --filter @bookdemics/db fixtures
 */
import ExcelJS from "exceljs";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../fixtures");
mkdirSync(out, { recursive: true });

// JSS1: 40 rows = 31 clean + 2 missing qty + 1 "ten" + 3 ambiguous editions + 1 unknown + 2 duplicates.
const clean: Array<[string, string]> = [
  ["Bonjour Nigeria French for JSS 1", "Ibrahim Sani"],
  ["Bright Path English for JSS 1", "Musa Bello"],
  ["Byte Wise Computer Studies for JSS 1", "Ngozi Eze"],
  ["Byte Wise Computer Studies Workbook JSS 1", "Ibrahim Sani"],
  ["Good Citizen Civic Education for JSS 1", "Tunde Bakare"],
  ["Make & Build Technology for JSS 1", "Chinedu Okeke"],
  ["Make & Build Technology Workbook JSS 1", "Halima Yusuf"],
  ["Mama Put and Other Stories", ""],
  ["Rain Over Jos Plateau", "Ibrahim Sani"],
  ["Revision Notes: Mathematics (JSS)", ""],
  ["Revision Notes: English Language (JSS)", ""],
  ["Revision Notes: Basic Science (JSS)", ""],
  ["Revision Notes: Civic Education (JSS)", ""],
];
const rows: Array<[string, string, string | number, string]> = [];
for (let i = 0; rows.length < 31; i++) {
  const [t, a] = clean[i % clean.length]!;
  // Repeat the clean titles across arms (JSS 1A/1B) so each row is a real, distinct line.
  const arm = Math.floor(i / clean.length);
  rows.push([arm === 0 ? t : `${t}`, a, 20 + (i % 7) * 5, arm === 0 ? "JSS1" : arm === 1 ? "JSS 1A" : "JSS 1B"]);
}
rows.push(["Discover Basic Science for JSS 1", "Funke Adeyemi", "", "JSS1"]); // missing qty
rows.push(["Agricultural Science for Junior Secondary 1", "", "", "JSS1"]); // missing qty (and not stocked)
rows.push(["Bright Path English Workbook", "", "ten", "JSS1"]); // invalid qty
rows.push(["New Horizon Mathematics for JSS 1", "Musa Bello", 40, "JSS1"]); // 4th vs 5th ed.
rows.push(["Our Community Social Studies for JSS 1", "Halima Yusuf", 40, "JSS1"]); // 2nd vs 3rd ed.
rows.push(["Discover Basic Science", "", 40, "JSS1"]); // several titles/editions
rows.push(["The Lagoon Atlas of Everywhere", "Unknown Author", 10, "JSS1"]); // not in catalogue
rows.push(["Good Citizen Civic Education for JSS 1", "Tunde Bakare", 25, "JSS1"]); // duplicate of a clean row
rows.push(["Rain Over Jos Plateau", "Ibrahim Sani", 30, "JSS1"]); // duplicate of a clean row
if (rows.length !== 40) throw new Error(`expected 40 rows, got ${rows.length}`);

const wb = new ExcelJS.Workbook();
wb.creator = "Bookdemics demo (synthetic)";
const s1 = wb.addWorksheet("JSS1");
s1.addRow(["Greenfield Academy — JSS 1 booklist 2026/27"]);
s1.addRow(["Title", "Author", "Qty", "Class"]);
rows.forEach((r) => s1.addRow(r));
const s2 = wb.addWorksheet("JSS2");
s2.addRow(["Title", "Author", "Qty", "Class"]);
[
  ["New Horizon Mathematics for JSS 2", "Musa Bello", 35, "JSS2"],
  ["Bright Path English for JSS 2", "", 35, "JSS2"],
  ["Discover Basic Science for JSS 2", "", 35, "JSS2"],
].forEach((r) => s2.addRow(r));
await wb.xlsx.writeFile(path.join(out, "greenfield_jss1_booklist.xlsx"));

const chat = [
  "[14/09/2026, 09:02] Mrs. Bello: Good morning Bookdemics, please find our Primary 3 list for this term",
  "[14/09/2026, 09:02] Mrs. Bello: *PRIMARY 3*",
  "[14/09/2026, 09:03] Mrs. Bello: 1. Bright Path English Pupil's Book 3 x 40",
  "[14/09/2026, 09:03] Mrs. Bello: 2. New Horizon Maths Pupil's Book 3 x 40",
  "[14/09/2026, 09:03] Mrs. Bello: 3. Discover Basic Science Pupil's Book 3 - 40 copies",
  "[14/09/2026, 09:04] Mrs. Bello: 4. Our Community Social Studies Pupil's Book 3 x 40",
  "[14/09/2026, 09:04] Mrs. Bello: 5. Mama Put and Other Stories x 40",
  "[14/09/2026, 09:05] Mrs. Bello: 6. Rain Over Jos Plateau (10)",
  "[14/09/2026, 09:05] Mrs. Bello: 7. Handwriting Practice Book 3 x 40",
  "[14/09/2026, 09:06] Mrs. Bello: 8. Revision Notes: Mathematics (JSS) x 5",
  "[14/09/2026, 09:06] Mrs. Bello: <Media omitted>",
  "[14/09/2026, 09:07] Mrs. Bello: Thank you",
].join("\n");
writeFileSync(path.join(out, "sunrise_whatsapp.txt"), chat + "\n");

// A 3-second synthetic tone stands in for the voice note; staff type the transcript (no provider, A-006).
try {
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-c:a", "libopus", "-b:a", "24k", path.join(out, "sunrise_note.ogg")]);
} catch {
  console.warn("ffmpeg not available: sunrise_note.ogg not regenerated");
}
console.log(`fixtures written to ${out}`);
