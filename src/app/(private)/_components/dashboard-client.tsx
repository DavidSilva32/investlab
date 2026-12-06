"use client";

import type { DashboardObjective } from "@/app/(private)/_components/dashboard-destinations-overview";
import { DashboardB3ImportSheet } from "@/app/(private)/_components/dashboard-b3-import-sheet";
import { DashboardBillsCard } from "@/app/(private)/_components/dashboard-bills-card";
import { DashboardGoalChooser } from "@/app/(private)/_components/dashboard-goal-chooser";
import { DashboardSummary } from "@/app/(private)/_components/dashboard-summary";
import { DashboardLearningEntry } from "@/app/(private)/_components/dashboard-learning-entry";
import {
  DashboardFinancesCard,
  useDashboardFinanceOverview,
} from "@/app/(private)/_components/dashboard-finances-card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminSupportView } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { LoaderCircle } from "lucide-react";
import type { PortfolioPosition } from "@/app/(private)/portfolio/_components/portfolio-overview";
import type { PortfolioInsights } from "@/lib/portfolio-insights";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  usePortfolioObjectives,
  usePortfolioOverview,
} from "@/lib/queries/portfolio";

type Overview = {
  positions: PortfolioPosition[];
  insights: PortfolioInsights;
};

export function DashboardClient({
  openImportOnLoad = false,
}: {
  openImportOnLoad?: boolean;
}) {
  const router = useRouter();
  const supportView = useAdminSupportView();
  const [objectivesNavigation, setObjectivesNavigation] = useState({
    open: false,
    objectiveId: null as string | null,
    screen: null as string | null,
  });
  const [importOpen, setImportOpen] = useState(false);
  const [deepLinkDismissed, setDeepLinkDismissed] = useState(false);
  const effectiveImportOpen =
    supportView === false &&
    (importOpen || (openImportOnLoad && !deepLinkDismissed));
  const overviewQuery = usePortfolioOverview<Overview>(
    "Não foi possível carregar o dashboard.",
  );
  const objectivesQuery = usePortfolioObjectives<{
    objectives?: DashboardObjective[];
  }>();
  const financeQuery = useDashboardFinanceOverview();
  const overview = overviewQuery.data;

  const error =
    overviewQuery.error instanceof Error
      ? overviewQuery.error.message
      : "Não foi possível carregar o dashboard.";
  const supportCheckError = supportView === "error";
  const earlyFinanceAction = supportView === false && !openImportOnLoad;
  const showGoalChooser =
    supportView === false &&
    !openImportOnLoad &&
    overview?.positions.length === 0 &&
    objectivesQuery.isSuccess &&
    objectivesQuery.data.objectives?.every(
      (objective) =>
        objective.kind === "RESERVE" &&
        objective.currentValue === null &&
        objective.targetAmount === null,
    ) === true &&
    financeQuery.isSuccess &&
    financeQuery.data.summary.completeness === "no_data" &&
    financeQuery.data.history?.months.every(
      (month) =>
        month.expectedRecordCount === 0 && month.actualRecordCount === 0,
    ) === true;

  return (
    <div className="space-y-4">
      {showGoalChooser && <DashboardGoalChooser />}
      <DashboardFinancesCard
        query={financeQuery}
        offerFirstEntry={!overview && earlyFinanceAction}
      />
      {supportView === false && <DashboardBillsCard variant="summary" />}
      {overviewQuery.isError && (
        <div role="alert" className="space-y-2 text-sm text-destructive">
          <p>{error}</p>
          <Button
            type="button"
            variant="link"
            className="h-auto p-0 text-foreground"
            onClick={() => void overviewQuery.refetch()}
          >
            Tentar novamente
          </Button>
        </div>
      )}
      {!overview && !overviewQuery.isError && (
        <div
          role="status"
          aria-label="Carregando carteira"
          className="space-y-2 rounded-xl border p-4"
        >
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-8 w-full" />
        </div>
      )}
      {supportView === null && (overview?.positions.length ?? 0) > 0 && (
        <p
          className="flex items-center gap-2 text-sm text-muted-foreground"
          role="status"
        >
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          Verificando o modo de visualização. As ações de edição ficam
          indisponíveis até a confirmação.
        </p>
      )}
      {supportView === false && (
        <>
          {!overview && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setImportOpen(true)}
            >
              Importar arquivo da B3
            </Button>
          )}
          <DashboardB3ImportSheet
            open={effectiveImportOpen}
            onOpenChange={(open) => {
              setImportOpen(open);
              if (!open && effectiveImportOpen && openImportOnLoad) {
                setDeepLinkDismissed(true);
                router.replace("/dashboard", { scroll: false });
              }
            }}
          />
        </>
      )}
      {overview && (
        <DashboardSummary
          {...overview}
          showGoalChooser={showGoalChooser}
          manualPositions={overview.positions}
          financeCompleteness={
            financeQuery.isSuccess
              ? financeQuery.data.summary.completeness
              : undefined
          }
          objectivesOpen={objectivesNavigation.open}
          objectivesNavigation={objectivesNavigation}
          onObjectivesOpenChange={(open) =>
            setObjectivesNavigation({
              open,
              objectiveId: null,
              screen: null,
            })
          }
          onObjectivesNavigationChange={(objectiveId, screen) =>
            setObjectivesNavigation((current) => ({
              ...current,
              objectiveId,
              screen: screen ?? null,
            }))
          }
          onOpenReserve={() =>
            setObjectivesNavigation({
              open: true,
              objectiveId: "reserve",
              screen: null,
            })
          }
          onOpenImport={() => setImportOpen(true)}
          onImportOpenChange={setImportOpen}
          supportReadOnly={supportView === true}
          supportChecking={supportView === null}
          supportCheckError={supportCheckError}
          objectives={objectivesQuery.data?.objectives}
          reserveObservation={
            objectivesQuery.data?.objectives?.find(
              (objective) => objective.kind === "RESERVE",
            )?.balanceTracking
          }
          destinationsLoading={objectivesQuery.isPending}
          destinationsUnavailable={objectivesQuery.isError}
          onRetryDestinations={() => void objectivesQuery.refetch()}
        />
      )}
      {overview && supportView === false && <DashboardLearningEntry />}
    </div>
  );
}
