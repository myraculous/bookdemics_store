/**
 * Paystack adapter (D-010, ADR-009). Server-side only. Amounts are kobo.
 * Docs: https://paystack.com/docs/api/transaction/
 */
import { createHmac, timingSafeEqual } from "node:crypto";

const BASE = "https://api.paystack.co";

export const paystackConfigured = () => Boolean(process.env.PAYSTACK_SECRET_KEY);

function secret(): string {
  const s = process.env.PAYSTACK_SECRET_KEY;
  if (!s) throw new Error("PAYSTACK_SECRET_KEY is not set");
  return s;
}

export async function initializeTransaction(input: { reference: string; amountKobo: bigint; email: string; callbackUrl: string; orderRef: string }) {
  const res = await fetch(`${BASE}/transaction/initialize`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      reference: input.reference,
      amount: input.amountKobo.toString(),
      currency: "NGN",
      email: input.email,
      callback_url: input.callbackUrl,
      metadata: { order_ref: input.orderRef },
    }),
  });
  const json = (await res.json()) as { status: boolean; message: string; data?: { authorization_url: string } };
  if (!res.ok || !json.status || !json.data) throw new Error(`Paystack initialize failed: ${json.message}`);
  return json.data.authorization_url;
}

export async function verifyTransaction(reference: string) {
  const res = await fetch(`${BASE}/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${secret()}` },
    cache: "no-store",
  });
  const json = (await res.json()) as {
    status: boolean;
    data?: { status: string; amount: number; currency: string; id: number; reference: string; paid_at: string | null };
  };
  if (!res.ok || !json.status || !json.data) return null;
  const d = json.data;
  return {
    success: d.status === "success" && d.currency === "NGN",
    amountKobo: BigInt(d.amount),
    providerReference: String(d.id),
    reference: d.reference,
    paidAt: d.paid_at ? new Date(d.paid_at) : new Date(),
  };
}

/** x-paystack-signature is HMAC-SHA512 of the raw body with the secret key. */
export function validWebhookSignature(rawBody: string, signature: string | null): boolean {
  if (!signature || !paystackConfigured()) return false;
  const expected = createHmac("sha512", secret()).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}
