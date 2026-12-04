/**
 * Source capture (GRW-004, EV-session_started). A session ends after 30 minutes of inactivity.
 */
export const ANON_COOKIE = "bd_anon";
export const SESSION_COOKIE = "bd_sess";
export const SESSION_IDLE_S = 30 * 60;

export interface Touch {
  source?: string;
  medium?: string;
  campaign?: string;
  referral_code?: string;
  landing_path: string;
}

const clip = (v: string | null) => (v ? v.slice(0, 100) : undefined);

export function touchFromUrl(url: URL, referrer: string | null): Touch {
  const p = url.searchParams;
  let source = clip(p.get("utm_source"));
  let medium = clip(p.get("utm_medium"));
  if (!source && referrer) {
    try {
      const host = new URL(referrer).hostname;
      if (host && host !== url.hostname) {
        source = host.replace(/^www\./, "");
        medium = /google|bing|duckduckgo|yahoo/.test(host) ? "organic" : "referral";
      }
    } catch {
      /* ignore bad referrer */
    }
  }
  return {
    source: source ?? "direct",
    medium: medium ?? (source ? undefined : "none"),
    campaign: clip(p.get("utm_campaign")),
    referral_code: clip(p.get("ref")),
    landing_path: url.pathname.slice(0, 200),
  };
}
