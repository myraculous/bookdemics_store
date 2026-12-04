import { describe, expect, it } from "vitest";
import { AnalyticsValidationError, sanitiseEvent } from "./sanitise";

const base = { eventId: "e1", channel: "public" as const };

describe("analytics allowlist (ADR-010, SC-SEC-03)", () => {
  it("drops non-allowlisted properties such as message text or phone numbers", () => {
    const e = sanitiseEvent({
      ...base,
      name: "request_submitted",
      props: { request_id: "r1", line_count: 3, has_upload: true, intake_source: "whatsapp", message_text: "hello", phone: "+234…" },
    });
    expect(e.props).toEqual({ request_id: "r1", line_count: 3, has_upload: true, intake_source: "whatsapp" });
    expect(e.dropped.sort()).toEqual(["message_text", "phone"]);
  });
  it("rejects unknown events and missing required properties", () => {
    expect(() => sanitiseEvent({ ...base, name: "made_up", props: {} })).toThrow(AnalyticsValidationError);
    expect(() => sanitiseEvent({ ...base, name: "quote_accepted", props: { quote_id: "q" } })).toThrow(/missing required/);
  });
  it("enforces server-side emission for business events", () => {
    expect(() =>
      sanitiseEvent({ ...base, name: "order_confirmed", props: {} }, "client"),
    ).toThrow(/server-side/);
  });
  it("converts bigint kobo and drops nested objects", () => {
    const e = sanitiseEvent({
      ...base,
      name: "payment_verified",
      props: { order_id: "o", amount_kobo: 850_000n, provider: "test", raw: { a: 1 } },
    });
    expect(e.props.amount_kobo).toBe(850_000);
    expect(e.dropped).toEqual(["raw"]);
  });
});
