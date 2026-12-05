/** Server environment, validated once (SEC-006). See .env.example. */
import { z } from "zod";

const schema = z.object({
  APP_ENV: z.enum(["development", "test", "staging", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().default("auto"),
  S3_BUCKET: z.string().default("bookdemics-private"),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).default("false"),
  /** Development fallback when no S3 bucket is configured: private files on local disk. Never used in production. */
  STORAGE_LOCAL_DIR: z.string().optional(),
  DEMO_OTP: z.string().regex(/^\d{6}$/).optional(),
  /** Email delivery for sign-in codes (D-019). "resend" sends through the Resend API; empty logs codes outside production. */
  EMAIL_PROVIDER: z.enum(["", "resend"]).default(""),
  EMAIL_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("Bookdemics <orders@example.test>"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;
export function env(): Env {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      throw new Error(`Invalid environment: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
    }
    if (parsed.data.APP_ENV === "production" && parsed.data.DEMO_OTP) {
      throw new Error("DEMO_OTP must not be set in production");
    }
    if (parsed.data.APP_ENV === "production" && (parsed.data.EMAIL_PROVIDER !== "resend" || !parsed.data.EMAIL_API_KEY)) {
      throw new Error("Production needs EMAIL_PROVIDER=resend and EMAIL_API_KEY so customers receive sign-in codes");
    }
    cached = parsed.data;
  }
  return cached;
}
