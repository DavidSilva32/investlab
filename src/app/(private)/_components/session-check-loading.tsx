import { LoaderCircle } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";

export function SessionCheckLoading() {
  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4 py-8">
      <div
        role="status"
        className="flex w-full max-w-sm flex-col items-center gap-5 rounded-2xl border bg-card px-6 py-9 text-center shadow-sm sm:py-12"
      >
        <BrandLogo className="gap-3 [&>span]:text-3xl [&>svg]:size-14 sm:[&>span]:text-4xl sm:[&>svg]:size-16" />
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle
            aria-hidden="true"
            className="size-4 motion-safe:animate-spin"
          />
          Verificando sua sessão…
        </p>
      </div>
    </main>
  );
}
