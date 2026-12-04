const TONE: Record<string, string> = {
  pending_payment: "bg-amber-50 text-amber-700",
  payment_review: "bg-rose-50 text-rose-700",
  confirmed: "bg-emerald-50 text-emerald-700",
  preparing: "bg-emerald-50 text-emerald-700",
  partially_dispatched: "bg-amber-50 text-amber-700",
  dispatched: "bg-ivory-100 text-ink-900",
  delivered: "bg-ivory-100 text-ink-500",
  cancelled: "bg-ivory-100 text-ink-500",
  expired: "bg-ivory-100 text-ink-500",
};

export const STATUS_LABEL: Record<string, string> = {
  pending_payment: "Waiting for payment",
  payment_review: "Payment review",
  confirmed: "Confirmed",
  preparing: "Preparing",
  partially_dispatched: "Partly sent",
  dispatched: "Dispatched",
  delivered: "Delivered",
  cancelled: "Cancelled",
  expired: "Expired",
};

export function StatusPill({ status }: { status: string }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${TONE[status] ?? "bg-ivory-100"}`}>{STATUS_LABEL[status] ?? status}</span>;
}

export const METHOD_LABEL: Record<string, string> = { paystack: "Paystack", test: "Test payment", manual_transfer: "Bank transfer", pod: "Pay on delivery", credit: "Credit" };
