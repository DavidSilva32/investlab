"use client";

import { PortfolioImport } from "@/components/portfolio-import";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

export function DashboardB3ImportSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden p-4 sm:max-w-6xl sm:p-6"
      >
        <SheetHeader className="mb-5 shrink-0 pr-8">
          <SheetTitle>Importar e conciliar</SheetTitle>
          <SheetDescription>
            Revise os dados do arquivo e escolha como tratar cada
            correspondência antes de confirmar.
          </SheetDescription>
        </SheetHeader>
        <div
          aria-label="Importação e conciliação"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1"
          role="region"
        >
          <PortfolioImport />
        </div>
      </SheetContent>
    </Sheet>
  );
}
