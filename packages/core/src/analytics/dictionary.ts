/**
 * Event dictionary allowlist. Source of truth: docs/PRD_MD.md §6.
 * Only listed properties are kept; anything else is dropped (ADR-010).
 * Never add free text, names, phones, emails, file names, message bodies,
 * quote line contents or supplier costs here.
 */
export type EventSide = "server" | "client";

export interface EventSpec {
  side: EventSide;
  required: readonly string[];
  optional?: readonly string[];
}

export const EVENTS = {
  session_started: { side: "server", required: ["landing_path"], optional: ["source", "medium", "campaign", "referral_code"] },
  landing_viewed: { side: "client", required: ["page_type", "slug"] },
  search_performed: { side: "client", required: ["query_type", "result_count", "has_filters"] },
  edition_viewed: { side: "client", required: ["sku_id", "title_id", "stock_status"] },
  cart_item_added: { side: "server", required: ["sku_id", "qty", "unit_price_kobo", "stock_status"] },
  checkout_started: { side: "server", required: ["cart_value_kobo", "item_count"] },
  order_confirmed: {
    side: "server",
    required: ["order_id", "order_type", "value_kobo", "discount_kobo", "payment_method", "is_repeat"],
    optional: ["term_id"],
  },
  payment_verified: { side: "server", required: ["order_id", "amount_kobo", "provider"] },
  order_fulfilled: { side: "server", required: ["order_id", "order_type", "value_kobo"], optional: ["term_id"] },
  sourcing_enquiry_submitted: { side: "server", required: ["qty"], optional: ["sku_id"] },
  stock_alert_subscribed: { side: "server", required: ["sku_id", "alert_type"] },
  reorder_started: { side: "server", required: ["source_order_id", "lines"] },
  share_clicked: { side: "client", required: ["object_type", "object_id"] },
  referral_landing: { side: "server", required: ["referral_code", "referrer_type"] },
  school_registered: { side: "server", required: ["created_by"] },
  school_invite_sent: { side: "server", required: ["invite_id", "intake_source"], optional: ["request_id"] },
  school_invite_opened: { side: "server", required: ["invite_id"] },
  school_invite_accepted: { side: "server", required: ["invite_id", "is_new_user"] },
  request_created: { side: "server", required: ["request_id", "created_by", "intake_source", "line_count"] },
  request_submitted: { side: "server", required: ["request_id", "line_count", "has_upload", "intake_source"] },
  request_confirmed_by_school: { side: "server", required: ["request_id"], optional: ["invite_id", "minutes_since_invite_open"] },
  import_completed: { side: "server", required: ["import_id", "file_type", "rows_total", "rows_valid", "rows_flagged"] },
  recommendation_requested: { side: "server", required: ["rec_request_id", "classes_count"] },
  recommendation_approved: { side: "server", required: ["rec_request_id", "proposed_count", "approved_count"] },
  request_duplicated: { side: "server", required: ["source_request_id", "new_request_id", "changed_lines"] },
  quote_sent: { side: "server", required: ["quote_id", "version", "line_count", "value_kobo"], optional: ["hours_since_request_confirmed"] },
  quote_accepted: { side: "server", required: ["quote_id", "version", "value_kobo", "payment_terms"] },
  quote_declined: { side: "server", required: ["quote_id", "version", "reason_code"] },
  invoice_linked: { side: "server", required: ["order_id", "invoice_id", "amount_kobo", "basis_date"] },
  payment_recorded: { side: "server", required: ["payment_id", "amount_kobo", "method", "is_reversal"], optional: ["order_id", "invoice_id"] },
  balance_overdue: { side: "server", required: ["invoice_id", "amount_kobo", "days_overdue"] },
  whatsapp_fallback_recorded: { side: "server", required: ["step", "reason_code"], optional: ["request_id"] },
  referral_link_shared: { side: "client", required: ["referral_code"] },
} as const satisfies Record<string, EventSpec>;

export type EventName = keyof typeof EVENTS;
export const isEventName = (n: string): n is EventName => Object.hasOwn(EVENTS, n);
