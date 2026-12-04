/**
 * Provider interfaces (ADR-008, ADR-009, ADR-011, ADR-012).
 * Every provider has a working manual or test implementation so flows never block on credentials.
 */
import type { Kobo } from "./money";

export interface PaymentInit {
  reference: string;
  amountKobo: Kobo;
  email?: string;
  callbackUrl: string;
  metadata?: Record<string, string>;
}

export interface PaymentVerification {
  reference: string;
  status: "success" | "failed" | "pending";
  amountKobo: Kobo;
  currency: "NGN";
  providerReference: string;
  paidAt?: Date;
}

export interface PaymentProvider {
  readonly id: "paystack" | "test" | "manual_transfer";
  readonly label: string;
  initialize(input: PaymentInit): Promise<{ redirectUrl?: string; instructions?: string }>;
  verify(reference: string): Promise<PaymentVerification>;
  parseWebhook?(rawBody: string, signature: string | null): Promise<{ eventId: string; reference: string } | null>;
}

export interface InvoiceLineExport {
  sku: string;
  isbn13: string | null;
  description: string;
  qty: number;
  unitPriceKobo: Kobo;
  lineTotalKobo: Kobo;
}

export interface InvoicingProvider {
  readonly id: "manual" | "payvidence";
  exportLines(orderRef: string, lines: InvoiceLineExport[]): { filename: string; csv: string; text: string };
}

export interface NotificationMessage {
  dedupeKey: string;
  category: "transactional" | "marketing";
  to: { email?: string; phone?: string };
  subject?: string;
  text: string;
  link?: string;
}

export interface NotificationChannel {
  readonly id: "email" | "sms" | "whatsapp" | "manual";
  send(msg: NotificationMessage): Promise<{ status: "sent" | "manual_share_pending" | "failed"; providerId?: string }>;
}

export interface TranscriptionProvider {
  readonly id: "none" | string;
  transcribe(storageKey: string): Promise<{ text: string } | null>;
}
