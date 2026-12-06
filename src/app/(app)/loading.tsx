/** Squelette affiché instantanément pendant le chargement d'une page de l'espace connecté. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="sr-only">…</span>
      <div className="mb-6 space-y-2">
        <div className="skeleton h-7 w-56" />
        <div className="skeleton h-4 w-80 max-w-full" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton h-[92px]" />)}
      </div>
      <div className="mt-6 rounded-lg border border-border bg-surface">
        <div className="border-b border-border px-5 py-4"><div className="skeleton h-5 w-40" /></div>
        <div className="space-y-3 p-5">
          {Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton h-9" />)}
        </div>
      </div>
    </div>
  );
}
