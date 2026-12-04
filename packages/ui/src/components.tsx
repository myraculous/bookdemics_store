import type { ButtonHTMLAttributes, ReactNode } from "react";

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(" ");

type Variant = "primary" | "secondary" | "ghost";

export function Button({
  variant = "primary",
  pending = false,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; pending?: boolean }) {
  return (
    <button
      {...rest}
      disabled={pending || rest.disabled}
      aria-busy={pending || undefined}
      className={cx(
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-base font-medium transition-colors disabled:opacity-60",
        variant === "primary" && "bg-emerald-700 text-white hover:bg-emerald-600",
        variant === "secondary" && "border border-line bg-white text-ink-900 hover:bg-ivory-100",
        variant === "ghost" && "text-emerald-700 hover:bg-emerald-50",
        className,
      )}
    >
      {pending ? "Saving…" : children}
    </button>
  );
}

type Tone = "info" | "success" | "warning" | "error";
const toneClass: Record<Tone, string> = {
  info: "border-line bg-ivory-100 text-ink-900",
  success: "border-emerald-700/30 bg-emerald-50 text-emerald-700",
  warning: "border-amber-700/30 bg-amber-50 text-amber-700",
  error: "border-rose-700/30 bg-rose-50 text-rose-700",
};

/** C-14 InlineAlert. Errors use role=alert so screen readers announce them. */
export function InlineAlert({ tone = "info", title, children }: { tone?: Tone; title: string; children?: ReactNode }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cx("rounded-md border p-4", toneClass[tone])}>
      <p className="font-semibold">{title}</p>
      {children ? <div className="mt-1 text-sm">{children}</div> : null}
    </div>
  );
}

/** C-13 EmptyState: heading, one sentence, one action. */
export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line p-8 text-center">
      <h2 className="text-xl">{title}</h2>
      <p className="mx-auto mt-2 max-w-prose text-ink-500">{body}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/** C-18 NextActionBar: sticky bottom on mobile, inline on desktop. */
export function NextActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 flex justify-end gap-2 border-t border-line bg-white/95 p-3 backdrop-blur md:static md:border-0 md:bg-transparent md:p-0">
      {children}
    </div>
  );
}

export type StockStatus = "in_stock" | "low_stock" | "to_source" | "unavailable";

/** C-02 StockBadge — text always present, never colour alone. */
export function StockBadge({ status, count, sourcingLabel = "3–5 days" }: { status: StockStatus; count?: number; sourcingLabel?: string }) {
  const map: Record<StockStatus, { label: string; cls: string }> = {
    in_stock: { label: "In stock", cls: "bg-emerald-50 text-emerald-700" },
    low_stock: { label: `Low stock${count !== undefined ? `: ${count} left` : ""}`, cls: "bg-amber-50 text-amber-700" },
    to_source: { label: `Available to source · ${sourcingLabel}`, cls: "border border-amber-700/40 text-amber-700" },
    unavailable: { label: "Unavailable", cls: "bg-rose-50 text-rose-700" },
  };
  const m = map[status];
  return <span className={cx("inline-flex items-center rounded-full px-2.5 py-0.5 text-sm font-medium", m.cls)}>{m.label}</span>;
}
