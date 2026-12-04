import { EVENTS, isEventName, type EventName } from "./dictionary";

export type PropValue = string | number | boolean | null;

export interface Attribution {
  source?: string;
  medium?: string;
  campaign?: string;
  referral_code?: string;
  invite_id?: string;
}

export interface AnalyticsEventInput {
  name: string;
  eventId: string;
  occurredAt?: Date;
  anonymousId?: string | null;
  userId?: string | null;
  organisationId?: string | null;
  channel: "public" | "portal" | "staff";
  device?: "mobile" | "desktop";
  props: Record<string, unknown>;
  attribution?: { first_touch?: Attribution; last_touch?: Attribution };
}

export interface SanitisedEvent extends Omit<AnalyticsEventInput, "props" | "name"> {
  name: EventName;
  props: Record<string, PropValue>;
  dropped: string[];
}

export class AnalyticsValidationError extends Error {}

const MAX_STRING = 120;
const ATTR_KEYS = ["source", "medium", "campaign", "referral_code", "invite_id"] as const;

function cleanAttribution(a?: Attribution): Attribution | undefined {
  if (!a) return undefined;
  const out: Attribution = {};
  for (const k of ATTR_KEYS) {
    const v = a[k];
    if (typeof v === "string" && v.length > 0) out[k] = v.slice(0, MAX_STRING);
  }
  return out;
}

/**
 * Validate and strip an event against the dictionary.
 * - Unknown event names throw.
 * - Missing required properties throw.
 * - Unknown properties are dropped and reported in `dropped`.
 * - Values must be scalars; bigint is converted to a decimal string-safe number when safe, else string.
 */
export function sanitiseEvent(input: AnalyticsEventInput, side?: "server" | "client"): SanitisedEvent {
  if (!isEventName(input.name)) throw new AnalyticsValidationError(`Unknown event: ${input.name}`);
  const spec = EVENTS[input.name];
  if (side && spec.side !== side) {
    throw new AnalyticsValidationError(`Event ${input.name} must be emitted ${spec.side}-side`);
  }
  const allowed = new Set<string>([...spec.required, ...(("optional" in spec ? spec.optional : []) as readonly string[])]);
  const props: Record<string, PropValue> = {};
  const dropped: string[] = [];
  for (const [k, raw] of Object.entries(input.props)) {
    if (!allowed.has(k)) {
      dropped.push(k);
      continue;
    }
    let v: unknown = raw;
    if (typeof v === "bigint") v = Number.isSafeInteger(Number(v)) ? Number(v) : v.toString();
    if (v === null || typeof v === "number" || typeof v === "boolean") props[k] = v as PropValue;
    else if (typeof v === "string") props[k] = v.slice(0, MAX_STRING);
    else if (v === undefined) continue;
    else {
      dropped.push(k);
    }
  }
  for (const r of spec.required) {
    if (!(r in props)) throw new AnalyticsValidationError(`Event ${input.name} missing required property ${r}`);
  }
  const { props: _ignored, name: _n, ...rest } = input;
  return {
    ...rest,
    name: input.name,
    props,
    dropped,
    attribution: {
      first_touch: cleanAttribution(input.attribution?.first_touch),
      last_touch: cleanAttribution(input.attribution?.last_touch),
    },
  };
}
