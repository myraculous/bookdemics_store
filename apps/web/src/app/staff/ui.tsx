"use client";
/** Small client helpers for staff forms: pending state and result messages. */
import { Button, InlineAlert } from "@bookdemics/ui";
import { useActionState, type ReactNode } from "react";
import type { StaffActionState } from "@/lib/staff";

export function ActionForm({
  action,
  children,
  submit,
  variant = "primary",
  className = "",
  confirm,
}: {
  action: (prev: StaffActionState, form: FormData) => Promise<StaffActionState>;
  children?: ReactNode;
  submit: string;
  variant?: "primary" | "secondary" | "ghost";
  className?: string;
  confirm?: string;
}) {
  const [state, run, pending] = useActionState(action, null);
  return (
    <form
      action={run}
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {children}
      <Button type="submit" variant={variant} pending={pending} className="mt-2">
        {submit}
      </Button>
      {state?.error ? (
        <div className="mt-2">
          <InlineAlert tone="error" title={state.error} />
        </div>
      ) : null}
      {state?.ok && state.message ? (
        <div className="mt-2">
          <InlineAlert tone="success" title={state.message} />
        </div>
      ) : null}
    </form>
  );
}
