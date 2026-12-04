/** Words people see for request and line states (DESIGN C-05/C-08). */
export const REQUEST_STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  submitted: "Sent to Bookdemics",
  in_review: "Being reviewed",
  needs_clarification: "Question for you",
  awaiting_school_confirmation: "Please confirm",
  confirmed: "Confirmed",
  partially_quoted: "Partly quoted",
  quoted: "Quoted",
  closed: "Closed",
  cancelled: "Cancelled",
};
export const STAFF_REQUEST_STATUS_LABEL: Record<string, string> = {
  ...REQUEST_STATUS_LABEL,
  submitted: "New",
  needs_clarification: "Waiting on school answer",
  awaiting_school_confirmation: "Waiting on school confirmation",
};
const TONE: Record<string, string> = {
  draft: "bg-ivory-100 text-ink-700",
  submitted: "bg-emerald-50 text-emerald-700",
  in_review: "bg-emerald-50 text-emerald-700",
  needs_clarification: "bg-amber-50 text-amber-700",
  awaiting_school_confirmation: "bg-amber-50 text-amber-700",
  confirmed: "bg-emerald-700 text-white",
  cancelled: "bg-ivory-100 text-ink-500",
};
export const requestTone = (s: string) => TONE[s] ?? "bg-ivory-100 text-ink-700";
export const MATCH_LABEL: Record<string, string> = {
  matched: "Matched",
  suggested: "Check match",
  ambiguous: "Choose edition",
  needs_review: "Bookdemics will source",
  unmatched: "Not matched",
  unavailable: "Unavailable",
};
export const INTAKE_LABEL: Record<string, string> = {
  portal: "School Portal",
  whatsapp: "WhatsApp",
  phone: "Phone call",
  email: "Email",
  walk_in: "Walk-in",
  recommendation: "Recommendation",
  duplicate: "Copied from earlier list",
};
