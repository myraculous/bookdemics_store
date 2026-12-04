/**
 * Authentication (ADR-002, A-007). Customers and school contacts sign in with a
 * one-time code by email or phone; staff use email + password + TOTP.
 * Authorisation (staff roles, organisation membership) is our own — see authz.ts.
 */
import { getDb, schema } from "@bookdemics/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { emailOTP, phoneNumber, twoFactor } from "better-auth/plugins";
import { env } from "./env";

const demoOtp = () => env().DEMO_OTP;

function deliverOtp(channel: "email" | "sms", to: string, code: string) {
  // Providers arrive in SL-4 (ADR-011). Until then, codes are logged in non-production only.
  if (env().APP_ENV !== "production") console.info(`[auth] ${channel} OTP for ${to}: ${code}`);
}

function createAuth() {
  return betterAuth({
    appName: "Bookdemics",
    baseURL: env().APP_URL,
    secret: env().BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        twoFactor: schema.twoFactor,
      },
    }),
    emailAndPassword: { enabled: true, minPasswordLength: 10 },
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
    // SEC-008: per-IP limits. Sign-in allows 10/min so several staff behind one office IP are not locked out.
    rateLimit: {
      enabled: true,
      window: 60,
      max: 60,
      customRules: { "/sign-in/email": { window: 60, max: 10 }, "/email-otp/send-verification-otp": { window: 60, max: 5 }, "/phone-number/send-otp": { window: 60, max: 5 }, "/phone-number/verify": { window: 60, max: 10 } },
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        allowedAttempts: 5,
        generateOTP: () => demoOtp() ?? undefined,
        async sendVerificationOTP({ email, otp }) {
          deliverOtp("email", email, otp);
        },
      }),
      phoneNumber({
        otpLength: 6,
        allowedAttempts: 5,
        async sendOTP({ phoneNumber: phone, code }) {
          deliverOtp("sms", phone, code);
        },
        signUpOnVerification: {
          getTempEmail: (phone) => `${phone.replace(/\D/g, "")}@phone.bookdemics.invalid`,
          getTempName: () => "Customer",
        },
      }),
      twoFactor({ issuer: "Bookdemics" }),
      nextCookies(),
    ],
  });
}

type Auth = ReturnType<typeof createAuth>;
let instance: Auth | undefined;
export function auth(): Auth {
  instance ??= createAuth();
  return instance;
}
