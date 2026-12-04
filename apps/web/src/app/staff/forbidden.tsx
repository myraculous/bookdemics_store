export function Forbidden({ what = "this page" }: { what?: string }) {
  return (
    <div className="max-w-xl">
      <h1 className="text-3xl">No access</h1>
      <p className="mt-4 text-ink-500">Your account doesn&apos;t have a role that can open {what}. Ask an administrator to add one.</p>
    </div>
  );
}
