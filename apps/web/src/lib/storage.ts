/**
 * Private object storage (ADR-003). Objects are keyed by random UUIDs; downloads go
 * through /files/:id which checks permission and redirects to a 60-second signed URL.
 */
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "./env";

/** Local-disk driver for development and tests when S3 isn't configured (never in production). */
export function usingLocalStorage(): boolean {
  const e = env();
  return !(e.S3_ACCESS_KEY_ID && e.S3_SECRET_ACCESS_KEY) && e.APP_ENV !== "production";
}
function localPath(key: string) {
  if (!/^[a-z]+\/[0-9a-f-]{36}$/.test(key)) throw new Error("Invalid storage key");
  const root = env().STORAGE_LOCAL_DIR ?? path.join(process.cwd(), ".data", "storage");
  return path.join(root, key);
}

/** Server-side upload (used by server actions after the content checks). */
export async function putObject(key: string, bytes: Uint8Array, contentType: string) {
  if (usingLocalStorage()) {
    const p = localPath(key);
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, bytes);
    return;
  }
  await s3().send(new PutObjectCommand({ Bucket: env().S3_BUCKET, Key: key, Body: bytes, ContentType: contentType }));
}

export async function getObject(key: string): Promise<Uint8Array> {
  if (usingLocalStorage()) return new Uint8Array(await readFile(localPath(key)));
  const res = await s3().send(new GetObjectCommand({ Bucket: env().S3_BUCKET, Key: key }));
  return (await res.Body?.transformToByteArray()) ?? new Uint8Array();
}

let client: S3Client | undefined;
function s3(): S3Client {
  if (!client) {
    const e = env();
    if (!e.S3_ACCESS_KEY_ID || !e.S3_SECRET_ACCESS_KEY) throw new Error("Object storage is not configured (S3_* variables)");
    client = new S3Client({
      region: e.S3_REGION,
      endpoint: e.S3_ENDPOINT,
      forcePathStyle: e.S3_FORCE_PATH_STYLE === "true",
      credentials: { accessKeyId: e.S3_ACCESS_KEY_ID, secretAccessKey: e.S3_SECRET_ACCESS_KEY },
    });
  }
  return client;
}

export const DOWNLOAD_URL_TTL_S = 60;
export const UPLOAD_URL_TTL_S = 300;

export function presignUpload(key: string, contentType: string, contentLength: number) {
  return getSignedUrl(
    s3(),
    new PutObjectCommand({ Bucket: env().S3_BUCKET, Key: key, ContentType: contentType, ContentLength: contentLength }),
    { expiresIn: UPLOAD_URL_TTL_S, signableHeaders: new Set(["content-length", "content-type"]) },
  );
}

export function presignDownload(key: string, filename: string) {
  const safe = filename.replace(/[^\w.\- ]+/g, "_");
  return getSignedUrl(
    s3(),
    new GetObjectCommand({
      Bucket: env().S3_BUCKET,
      Key: key,
      ResponseContentDisposition: `attachment; filename="${safe}"`,
    }),
    { expiresIn: DOWNLOAD_URL_TTL_S },
  );
}

/** Read the first bytes of an object for content sniffing. */
export async function readHead(key: string, bytes = 64): Promise<Uint8Array> {
  const res = await s3().send(new GetObjectCommand({ Bucket: env().S3_BUCKET, Key: key, Range: `bytes=0-${bytes - 1}` }));
  const body = await res.Body?.transformToByteArray();
  return body ?? new Uint8Array();
}

export async function objectSize(key: string): Promise<number | undefined> {
  const res = await s3().send(new GetObjectCommand({ Bucket: env().S3_BUCKET, Key: key, Range: "bytes=0-0" }));
  const range = res.ContentRange; // "bytes 0-0/12345"
  const total = range ? Number(range.split("/")[1]) : undefined;
  res.Body?.transformToByteArray().catch(() => undefined);
  return total;
}
