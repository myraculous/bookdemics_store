/**
 * Transactional email (D-019). Sign-in and pay-on-delivery codes go by email instead of SMS.
 * Provider: Resend (https://resend.com; free tier covers early volumes). Without a provider,
 * non-production logs the message so local testing works.
 */
import { env } from "./env";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export async function sendEmail(msg: EmailMessage): Promise<void> {
  const e = env();
  if (e.EMAIL_PROVIDER === "resend" && e.EMAIL_API_KEY) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${e.EMAIL_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: e.EMAIL_FROM, to: [msg.to], subject: msg.subject, text: msg.text }),
    });
    if (!res.ok) throw new Error(`Email provider error ${res.status}`);
    return;
  }
  if (e.APP_ENV !== "production") console.info(`[email] to ${msg.to}: ${msg.subject}\n${msg.text}`);
}

export function codeEmail(code: string, purpose: "sign-in" | "pay-on-delivery"): Omit<EmailMessage, "to"> {
  const what = purpose === "sign-in" ? "sign in to Bookdemics" : "confirm pay on delivery for your Bookdemics order";
  return {
    subject: `${code} is your Bookdemics code`,
    text: `Your code to ${what} is ${code}.\n\nIt expires in 10 minutes. If you didn't ask for it, you can ignore this email.\n\nBookdemics, Abuja`,
  };
}
