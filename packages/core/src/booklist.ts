/**
 * Booklist text parsing (INT-005, INT-006, INT-008). Pure functions shared by staff paste,
 * school paste, DOCX and spreadsheet imports. Nothing here guesses silently: anything we
 * can't read becomes a flagged line, and the original text is always kept.
 */
import { looksLikeIsbn, normaliseIsbn } from "./ids";

export interface ParsedBooklistLine {
  raw: string;
  section: string | null;
  title: string;
  author: string | null;
  publisher: string | null;
  edition: string | null;
  isbn: string | null;
  qty: number | null;
  /** Quantity text that was present but not a whole number ("ten", "0", "3.5"). */
  qtyInvalid: string | null;
  notes: string | null;
}

const NUMBER_WORDS = /^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|hundred)$/i;

/** Canonical class names: "pry 3" → "Primary 3", "J.S.S 1" → "JSS 1", "SSS2" → "SS 2". */
export function normaliseClassName(input: string): string | null {
  const s = input.toLowerCase().replace(/[.*_:]/g, " ").replace(/\s+/g, " ").trim();
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
  const m =
    /^(primary|pry|pri|basic|p|nursery|nur|kg|jss|js|j s s|junior secondary|ss|sss|s s s|s s|senior secondary|year|yr|grade)\s*-?\s*(\d|one|two|three|four|five|six)$/.exec(s);
  if (!m) return null;
  const n = /\d/.test(m[2]!) ? Number(m[2]) : words[m[2]!]!;
  const k = m[1]!.replace(/\s/g, "");
  if (["primary", "pry", "pri", "basic", "p"].includes(k)) return n >= 1 && n <= 6 ? `Primary ${n}` : null;
  if (["nursery", "nur", "kg"].includes(k)) return n >= 1 && n <= 3 ? `Nursery ${n}` : null;
  if (["jss", "js", "juniorsecondary"].includes(k)) return n >= 1 && n <= 3 ? `JSS ${n}` : null;
  if (["ss", "sss", "seniorsecondary"].includes(k)) return n >= 1 && n <= 3 ? `SS ${n}` : null;
  if (["year", "yr", "grade"].includes(k)) return n >= 1 && n <= 6 ? `Primary ${n}` : null;
  return null;
}

const WHATSAPP_PREFIX = [
  /^\[\d{1,2}\/\d{1,2}\/\d{2,4},? \d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]m)?\]\s*[^:]{1,40}:\s*/i,
  /^\d{1,2}\/\d{1,2}\/\d{2,4},? \d{1,2}:\d{2}(?:\s?[ap]m)?\s*-\s*[^:]{1,40}:\s*/i,
];
const CHATTER = /^(good (morning|afternoon|evening)|hello|hi|dear|thanks?|thank you|please|kindly|regards|best regards|ok(ay)?|noted|<media omitted>|<?(image|video|audio|document|sticker) omitted>?|this message was deleted|god bless)(?!\w)/i;

function stripPrefix(line: string): string {
  let s = line;
  for (const re of WHATSAPP_PREFIX) s = s.replace(re, "");
  return s
    .replace(/^\s*(?:[-•*·▪►]|\d{1,3}[.)]|\(\d{1,3}\)|[a-z][.)])\s+/i, "")
    .replace(/^\*+|\*+$/g, "")
    .trim();
}

/** Pull a quantity out of the text. Returns the remaining text and the quantity (or invalid text). */
export function extractQty(text: string): { rest: string; qty: number | null; invalid: string | null } {
  const patterns: RegExp[] = [
    /\s*(?:qty|quantity|no\.? of copies)\s*[:=]?\s*(\S+)\s*$/i,
    /\s*[x×*]\s*(\S+)\s*(?:copies|copy|pcs|pieces|nos?)?\.?\s*$/i,
    /\s*[-–—:,]\s*(\d[\d,]*)\s*(?:copies|copy|pcs|pieces|nos?)?\.?\s*$/i,
    /\s*\(\s*(\S+?)\s*(?:copies|copy|pcs|pieces|nos?)?\s*\)\s*$/i,
    /\s+(\S+)\s*(?:copies|copy|pcs|pieces)\.?\s*$/i,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (!m) continue;
    const token = m[1]!.replace(/,/g, "");
    const rest = text.slice(0, m.index).trim();
    if (/^\d+$/.test(token)) {
      const n = Number(token);
      if (n > 0 && n <= 100_000) return { rest, qty: n, invalid: null };
      return { rest, qty: null, invalid: token };
    }
    if (NUMBER_WORDS.test(token) || /^\d+[.]\d+$/.test(token)) return { rest, qty: null, invalid: token };
  }
  return { rest: text, qty: null, invalid: null };
}

function extractIsbn(text: string): { rest: string; isbn: string | null } {
  const m = /(?:isbn[:\s-]*)?((?:97[89][\s-]?)?\d[\d\s-]{8,15}[\dXx])/i.exec(text);
  if (m && looksLikeIsbn(m[1]!)) {
    const isbn = normaliseIsbn(m[1]!);
    if (isbn) return { rest: (text.slice(0, m.index) + text.slice(m.index + m[0].length)).replace(/\s{2,}/g, " ").trim(), isbn };
  }
  return { rest: text, isbn: null };
}

function extractEdition(text: string): { rest: string; edition: string | null } {
  const m = /[,(\s-]*\b((?:\d{1,2}(?:st|nd|rd|th)|new|latest|revised)\s+(?:ed(?:ition)?\.?)|(?:\d{4})\s+(?:ed(?:ition)?\.?))\)?/i.exec(text);
  if (!m) return { rest: text, edition: null };
  return { rest: (text.slice(0, m.index) + text.slice(m.index + m[0].length)).replace(/[\s,–-]+$/, "").trim(), edition: m[1]!.trim() };
}

function splitAuthor(text: string): { title: string; author: string | null; publisher: string | null } {
  const by = /\s+by\s+(.+)$/i.exec(text);
  if (by) return { title: text.slice(0, by.index).trim(), author: by[1]!.trim(), publisher: null };
  const parts = text.split(/\s+[-–—|]\s+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) return { title: parts[0]!, author: parts[1] ?? null, publisher: parts[2] ?? null };
  return { title: text, author: null, publisher: null };
}

/** Parse one cell-separated row ("Title | Author | 30") from a DOCX table or similar. */
function parseCells(cells: string[], section: string | null, raw: string): ParsedBooklistLine | null {
  const out: ParsedBooklistLine = { raw, section, title: "", author: null, publisher: null, edition: null, isbn: null, qty: null, qtyInvalid: null, notes: null };
  const texts: string[] = [];
  for (const c of cells.map((x) => x.trim()).filter(Boolean)) {
    if (/^\d{1,3}[.)]?$/.test(c) && texts.length === 0 && out.qty === null && cells.length > 2 && c === cells[0]!.trim()) continue; // S/N column
    if (/^\d[\d,]*$/.test(c)) {
      const n = Number(c.replace(/,/g, ""));
      if (n > 0 && n <= 100_000) out.qty = n;
      else out.qtyInvalid = c;
    } else if (looksLikeIsbn(c) && normaliseIsbn(c)) out.isbn = normaliseIsbn(c);
    else if (NUMBER_WORDS.test(c)) out.qtyInvalid = c;
    else if (normaliseClassName(c) && texts.length > 0) out.section = normaliseClassName(c);
    else texts.push(c);
  }
  if (!texts.length) return null;
  if (/^(s\/?n|title|book|subject|author|qty|quantity)$/i.test(texts[0]!)) return null; // header row
  const ed = extractEdition(texts[0]!);
  out.title = ed.rest;
  out.edition = ed.edition;
  out.author = texts[1] ?? null;
  out.publisher = texts[2] ?? null;
  return out;
}

export interface BooklistParseResult {
  lines: ParsedBooklistLine[];
  ignored: string[];
}

/**
 * Parse pasted text (WhatsApp chat, email, typed list) into booklist lines.
 * Section headings ("JSS 1", "*PRIMARY 3*", "Pry 3:") set the class for following lines.
 */
export function parseBooklistText(text: string, defaultSection: string | null = null): BooklistParseResult {
  const lines: ParsedBooklistLine[] = [];
  const ignored: string[] = [];
  let section = defaultSection;
  for (const original of text.replace(/\r\n?/g, "\n").split("\n")) {
    const raw = original.trim();
    if (!raw) continue;
    let s = stripPrefix(raw);
    if (!s) continue;
    const heading = normaliseClassName(s.replace(/\b(books?|booklist|list|textbooks?)\b/gi, "").replace(/[:\-–]+$/, ""));
    if (heading) {
      section = heading;
      continue;
    }
    if (s.includes("|") || s.includes("\t")) {
      const cells = s.split(/\s*[|\t]\s*/);
      const parsed = parseCells(cells, section, raw);
      if (parsed) lines.push(parsed);
      else ignored.push(raw);
      continue;
    }
    // Inline class prefix: "JSS1 - New Horizon Maths x 30"
    const inline = /^((?:jss|js|ss|sss|primary|pry|basic|nursery)\s*\d)\s*[:\-–]\s*(.+)$/i.exec(s);
    let lineSection = section;
    if (inline && normaliseClassName(inline[1]!)) {
      lineSection = normaliseClassName(inline[1]!);
      s = inline[2]!;
    }
    const q = extractQty(s);
    const i = extractIsbn(q.rest);
    const e = extractEdition(i.rest);
    const a = splitAuthor(e.rest.replace(/[,;.]+$/, "").trim());
    const hasBookSignal = q.qty !== null || q.invalid !== null || i.isbn !== null || e.edition !== null;
    if (!hasBookSignal && (CHATTER.test(s) || s.split(/\s+/).length > 14 || s.endsWith("?"))) {
      ignored.push(raw);
      continue;
    }
    if (!a.title) {
      ignored.push(raw);
      continue;
    }
    lines.push({
      raw,
      section: lineSection,
      title: a.title,
      author: a.author,
      publisher: a.publisher,
      edition: e.edition,
      isbn: i.isbn,
      qty: q.qty,
      qtyInvalid: q.invalid,
      notes: null,
    });
  }
  return { lines, ignored };
}

/** Key used to flag possible repeats within one class (SC-SCH-07). */
export function repeatKey(section: string | null, title: string, isbn: string | null): string {
  if (isbn) return `${section ?? ""}::isbn:${isbn}`;
  const t = title
    .toLowerCase()
    .replace(/\b(for|the|a|an|and|of|new|book|textbook)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return `${section ?? ""}::${t}`;
}

/** Column mapping for spreadsheets (INT-007). Values are zero-based column indexes. */
export type ColumnMapping = Partial<Record<"title" | "author" | "qty" | "class" | "isbn" | "publisher" | "edition" | "notes", number>>;

const HEADER_HINTS: Array<[keyof ColumnMapping, RegExp]> = [
  ["isbn", /isbn/i],
  ["qty", /^(qty|quantity|no\.? ?of ?copies|copies|number|units|no\.?)$/i],
  ["class", /^(class|level|grade|year|arm)$/i],
  ["author", /author|writer/i],
  ["publisher", /publisher|pub\.?$/i],
  ["edition", /edition|ed\.?$/i],
  ["notes", /note|remark|comment/i],
  ["title", /title|book|name of book|subject|description/i],
];

/** Find the header row (first 10 rows) and a column mapping. Returns headerRow null if none found. */
export function detectMapping(rows: string[][]): { headerRow: number | null; mapping: ColumnMapping } {
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const mapping: ColumnMapping = {};
    rows[r]!.forEach((cell, c) => {
      const v = String(cell ?? "").trim();
      if (!v) return;
      for (const [field, re] of HEADER_HINTS) {
        if (mapping[field] === undefined && re.test(v)) {
          mapping[field] = c;
          break;
        }
      }
    });
    if (mapping.title !== undefined && (mapping.qty !== undefined || mapping.author !== undefined || mapping.isbn !== undefined)) return { headerRow: r, mapping };
  }
  // No header: guess first texty column is the title and first numeric column is the quantity.
  const sample = rows.slice(0, 10);
  const width = Math.max(0, ...sample.map((r) => r.length));
  const mapping: ColumnMapping = {};
  for (let c = 0; c < width; c++) {
    const vals = sample.map((r) => String(r[c] ?? "").trim()).filter(Boolean);
    if (!vals.length) continue;
    if (mapping.qty === undefined && vals.every((v) => /^\d+$/.test(v)) && vals.some((v) => Number(v) > 3)) mapping.qty = c;
    else if (mapping.title === undefined && vals.some((v) => /[a-z]{3}/i.test(v))) mapping.title = c;
    else if (mapping.author === undefined && vals.some((v) => /[a-z]{3}/i.test(v))) mapping.author = c;
  }
  return { headerRow: null, mapping };
}

/** Turn one spreadsheet row into a booklist line using a mapping. */
export function lineFromRow(row: string[], mapping: ColumnMapping, defaultSection: string | null): ParsedBooklistLine | null {
  const get = (k: keyof ColumnMapping) => (mapping[k] === undefined ? "" : String(row[mapping[k]!] ?? "").trim());
  const raw = row.map((c) => String(c ?? "").trim()).filter(Boolean).join(" | ");
  if (!raw) return null;
  let qty: number | null = null;
  let qtyInvalid: string | null = null;
  const qv = get("qty").replace(/,/g, "");
  if (qv) {
    if (/^\d+$/.test(qv) && Number(qv) > 0 && Number(qv) <= 100_000) qty = Number(qv);
    else qtyInvalid = qv;
  }
  const isbnRaw = get("isbn");
  const isbn = isbnRaw ? normaliseIsbn(isbnRaw) : null;
  const ed = extractEdition(get("title"));
  return {
    raw,
    section: normaliseClassName(get("class")) ?? (get("class") || defaultSection),
    title: ed.rest,
    author: get("author") || null,
    publisher: get("publisher") || null,
    edition: get("edition") || ed.edition,
    isbn,
    qty,
    qtyInvalid: qtyInvalid ?? (isbnRaw && !isbn ? null : null),
    notes: get("notes") || (isbnRaw && !isbn ? `ISBN as written: ${isbnRaw}` : null),
  };
}
