import { eq } from "drizzle-orm";
import type { DbOrTx } from "../client";
import { settings } from "../schema";

export const SETTING_DEFAULTS = {
  "sourcing.estimate": { minDays: 3, maxDays: 5, businessDays: true },
  "quote.expiryDays": 7,
  "checkout.reservationMinutes": 15,
  "checkout.manualTransferHoldHours": 24,
  "pod.enabled": true,
  "pod.capKobo": "15000000",
  "payments.testEnabled": true,
  "payments.manualTransferEnabled": true,
  "payments.manualTransferInstructions":
    "Transfer the total to Bookdemics Ltd, Demo Bank, account 0000000000. Use your order number as the reference.",
  "credit.defaultDueBasis": "invoice_date",
  "tax.booksBasisPoints": 0,
  "invoicing.provider": "payvidence_manual",
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;

export async function getSetting<K extends SettingKey>(db: DbOrTx, key: K): Promise<(typeof SETTING_DEFAULTS)[K]> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, key));
  return (row?.value ?? SETTING_DEFAULTS[key]) as (typeof SETTING_DEFAULTS)[K];
}
