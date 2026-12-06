import { LoaderCircle } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";

export default function PrivateLoading() {
  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4">
      <div
        role="status"
        className="flex max-w-full flex-col items-center gap-3"
      >
        <BrandLogo />
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle
            aria-hidden="true"
            className="size-4 motion-safe:animate-spin"
          />
          Carregando…
        </p>
      </div>
    </main>
  );
}
