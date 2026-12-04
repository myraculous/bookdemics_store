/**
 * Upload policy (SEC-004, ADR-003). File types are verified by content (magic bytes),
 * not by extension or the browser-supplied MIME type.
 */
export const MB = 1024 * 1024;

export type UploadKind = "spreadsheet" | "document" | "pdf" | "image" | "audio";

export const UPLOAD_LIMITS: Record<UploadKind, number> = {
  spreadsheet: 20 * MB,
  document: 20 * MB,
  pdf: 20 * MB,
  image: 20 * MB,
  audio: 25 * MB,
};
export const MAX_FILES_PER_SUBMISSION = 10;

const EXT: Record<string, { kind: UploadKind; mime: string }> = {
  xlsx: { kind: "spreadsheet", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  csv: { kind: "spreadsheet", mime: "text/csv" },
  docx: { kind: "document", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  txt: { kind: "document", mime: "text/plain" },
  pdf: { kind: "pdf", mime: "application/pdf" },
  jpg: { kind: "image", mime: "image/jpeg" },
  jpeg: { kind: "image", mime: "image/jpeg" },
  png: { kind: "image", mime: "image/png" },
  m4a: { kind: "audio", mime: "audio/mp4" },
  aac: { kind: "audio", mime: "audio/aac" },
  mp3: { kind: "audio", mime: "audio/mpeg" },
  ogg: { kind: "audio", mime: "audio/ogg" },
  opus: { kind: "audio", mime: "audio/ogg" },
  wav: { kind: "audio", mime: "audio/wav" },
};

export function extensionOf(filename: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(filename);
  return m ? m[1]!.toLowerCase() : "";
}

export type UploadCheck =
  | { ok: true; kind: UploadKind; mime: string }
  | { ok: false; reason: "type_not_allowed" | "too_large" | "empty" | "content_mismatch" };

/** Check a declared file before issuing an upload URL. */
export function checkDeclaredUpload(filename: string, bytes: number): UploadCheck {
  const spec = EXT[extensionOf(filename)];
  if (!spec) return { ok: false, reason: "type_not_allowed" };
  if (bytes <= 0) return { ok: false, reason: "empty" };
  if (bytes > UPLOAD_LIMITS[spec.kind]) return { ok: false, reason: "too_large" };
  return { ok: true, ...spec };
}

const startsWith = (b: Uint8Array, sig: number[], offset = 0) => sig.every((v, i) => b[offset + i] === v);

/** Verify the first bytes of an uploaded object match its declared extension. */
export function sniffMatches(filename: string, head: Uint8Array): boolean {
  const ext = extensionOf(filename);
  switch (ext) {
    case "xlsx":
    case "docx":
      return startsWith(head, [0x50, 0x4b, 0x03, 0x04]); // ZIP container
    case "pdf":
      return startsWith(head, [0x25, 0x50, 0x44, 0x46]); // %PDF
    case "png":
      return startsWith(head, [0x89, 0x50, 0x4e, 0x47]);
    case "jpg":
    case "jpeg":
      return startsWith(head, [0xff, 0xd8, 0xff]);
    case "ogg":
    case "opus":
      return startsWith(head, [0x4f, 0x67, 0x67, 0x53]); // OggS
    case "wav":
      return startsWith(head, [0x52, 0x49, 0x46, 0x46]) && startsWith(head, [0x57, 0x41, 0x56, 0x45], 8);
    case "m4a":
      return startsWith(head, [0x66, 0x74, 0x79, 0x70], 4); // ....ftyp
    case "mp3":
      return startsWith(head, [0x49, 0x44, 0x33]) || (head[0] === 0xff && ((head[1] ?? 0) & 0xe0) === 0xe0);
    case "aac":
      return head[0] === 0xff && ((head[1] ?? 0) & 0xf6) === 0xf0;
    case "csv":
    case "txt":
      return isProbablyText(head);
    default:
      return false;
  }
}

function isProbablyText(head: Uint8Array): boolean {
  for (const b of head) {
    if (b === 0) return false;
    if (b < 0x09 || (b > 0x0d && b < 0x20 && b !== 0x1b)) return false;
  }
  return true;
}
