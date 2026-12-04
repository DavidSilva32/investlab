"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  PortfolioClassificationList,
  type BulkClassification,
  type PortfolioPosition,
} from "@/app/(private)/portfolio/_components/portfolio-classification-list";
import { getApiMessage } from "@/lib/api-message";
import { apiRequest } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";

const loadErrorMessage = "Não foi possível carregar as posições.";

export function PortfolioAllocation({
  reviewMissingClass = false,
}: {
  reviewMissingClass?: boolean;
}) {
  const [saving, setSaving] = useState(false);
  const allocationQuery = useQuery({
    queryKey: queryKeys.portfolio.allocation(),
    queryFn: () =>
      apiRequest<{
        positions: PortfolioPosition[];
      }>("/api/portfolio/allocation", undefined, loadErrorMessage),
  });
  const positions = allocationQuery.data?.positions ?? null;
  const error = allocationQuery.error?.message ?? null;

  async function patchClassification(
    body: unknown,
    successMessage: (result: { count?: number; message?: string }) => string,
  ) {
    setSaving(true);
    try {
      const response = await fetch("/api/portfolio/allocation", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        toast.error(
          getApiMessage(result, "Não foi possível salvar a classificação."),
        );
        return false;
      }
      toast.success(
        getApiMessage(
          result,
          successMessage(result as { count?: number; message?: string }),
        ),
      );
      window.dispatchEvent(new Event("portfolio:updated"));
      return true;
    } catch {
      toast.error("Não foi possível salvar a classificação.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function saveSingle(position: PortfolioPosition, formData: FormData) {
    const assetClass = formData.get("assetClass") as string | null;
    const geography = formData.get("geography") as string | null;
    return patchClassification(
      {
        positionId: position.id,
        assetClass: assetClass === "__not_informed__" ? null : assetClass,
        subClass: String(formData.get("subClass") || "").trim() || null,
        geography: geography === "__not_informed__" ? null : geography,
      },
      () => "Classificação salva.",
    );
  }

  async function saveBulk(input: BulkClassification) {
    return patchClassification(
      input,
      (result) =>
        `Classificação aplicada a ${result.count} ${result.count === 1 ? "posição" : "posições"}.`,
    );
  }

  return (
    <div className="space-y-4">
      {error ? (
        <div role="alert" className="space-y-3 text-sm text-destructive">
          <p>{error}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void allocationQuery.refetch()}
          >
            Tentar novamente
          </Button>
        </div>
      ) : positions === null ? (
        <div
          role="status"
          aria-label="Carregando classificação da carteira"
          aria-busy="true"
          className="space-y-4"
        >
          <span className="sr-only">Carregando posições…</span>
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-9 w-36" />
          </div>
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="rounded-lg border p-4">
              <Skeleton className="h-4 w-48 max-w-full" />
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            </div>
          ))}
        </div>
      ) : positions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Adicione posições para começar a classificar.
        </p>
      ) : (
        <PortfolioClassificationList
          positions={positions}
          saving={saving}
          onSave={saveSingle}
          onSaveBulk={saveBulk}
          reviewMissingClass={reviewMissingClass}
        />
      )}
    </div>
  );
}
