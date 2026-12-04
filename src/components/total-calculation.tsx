import type { ReactNode } from "react";

export function TotalCalculation({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  return (
    <details className="mt-2 min-w-0">
      <summary
        aria-label={`Como foi calculado? ${label}`}
        className="min-h-11 w-fit max-w-full cursor-pointer rounded-md py-2 text-sm font-medium text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Como foi calculado?
      </summary>
      <div className="min-w-0 space-y-2 border-t pt-2 text-sm">{children}</div>
    </details>
  );
}
