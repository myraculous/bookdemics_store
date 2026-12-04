"use client";
/** Shared client form wrapper: pending state and result messages. */
import { Button, InlineAlert } from "@bookdemics/ui";
import { useActionState, type ReactNode } from "react";
export type FormState = { ok?: boolean; error?: string; message?: string } | null;

export function ActionForm({
  action,
  children,
  submit,
  variant = "primary",
  className = "",
  confirm,
  hideSuccess = false,
  testId,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  children?: ReactNode;
  submit: string;
  variant?: "primary" | "secondary" | "ghost";
  className?: string;
  confirm?: string;
  hideSuccess?: boolean;
  testId?: string;
}) {
  const [state, run, pending] = useActionState(action, null);
  return (
    <form
      action={run}
      className={className}
      data-testid={testId}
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
      {state?.ok && state.message && !hideSuccess ? (
        <div className="mt-2">
          <InlineAlert tone="success" title={state.message} />
        </div>
      ) : null}
    </form>
  );
}
