"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, List, Plus, Target } from "lucide-react";
import { toast } from "sonner";
import {
  usePortfolioAllocation,
  useMonthlyPortfolioReview,
  usePortfolioOverview,
} from "@/lib/queries/portfolio";
import { PortfolioDataSkeleton } from "./portfolio-data-skeleton";
import { Button } from "@/components/ui/button";
import { ReferenceRates } from "@/components/reference-rates";
import { PortfolioObjectives } from "@/app/(private)/portfolio/_components/portfolio-objectives";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { PortfolioAllocation } from "@/app/(private)/portfolio/_components/portfolio-allocation";
import {
  useAdminSupportView,
  useShellAuthenticatedUserId,
} from "@/components/app-shell";
import { useAchievementExperience } from "@/components/achievements/achievement-host";
import { PortfolioSourceEvidencePanel } from "./portfolio-source-evidence";
import { MonthlyPortfolioReview } from "@/app/(private)/portfolio/_components/monthly-portfolio-review";
import type { EmergencyReserveCalculation } from "@/lib/emergency-reserve";
import type { ContributionGuidance } from "@/lib/next-contribution-guidance";
import type { PortfolioInsights } from "@/lib/portfolio-insights";
import type { PortfolioConcentration } from "@/lib/portfolio-concentration";
import { getAnalyzableEquityTicker } from "@/lib/analyzable-equity";
import { ManualPositionManager } from "./manual-position-manager";
import { MovementDetails, PositionDetails } from "./portfolio-details";
import {
  PortfolioOverview,
  type ClassifiedPosition,
  type PortfolioPosition,
} from "./portfolio-overview";
import type { PortfolioView } from "./portfolio-navigation";

type Overview = {
  positions: PortfolioPosition[];
  insights: PortfolioInsights;
  valuationDate?: string;
  movements: Parameters<typeof MovementDetails>[0]["movements"];
  referenceRates: Parameters<typeof ReferenceRates>[0]["rates"];
  nextContributionGuidance: ContributionGuidance;
  emergencyReserve?: EmergencyReserveCalculation;
};

const loadErrorMessage = "Não foi possível carregar a carteira.";

export function PortfolioClient({
  activeView,
  initialObjectivesOpen = false,
  initialClassificationOpen = false,
  initialObjectiveId = null,
  initialObjectiveScreen = null,
  selectedPositionId = null,
}: {
  activeView: Exclude<PortfolioView, "proventos">;
  initialObjectivesOpen?: boolean;
  initialClassificationOpen?: boolean;
  initialObjectiveId?: string | null;
  initialObjectiveScreen?: string | null;
  selectedPositionId?: string | null;
}) {
  const own = useShellAuthenticatedUserId();
  const support = useAdminSupportView();
  const manualPositionTrigger = useRef<HTMLButtonElement>(null);
  const achievements = useAchievementExperience();
  const overviewQuery = usePortfolioOverview<Overview>(
    loadErrorMessage,
    achievements && !support ? (own ?? undefined) : undefined,
  );
  const allocationQuery = usePortfolioAllocation<{
    positions: ClassifiedPosition[];
    classDistribution: PortfolioConcentration;
  }>(activeView === "overview");
  const [monthlyReviewPeriod, setMonthlyReviewPeriod] = useState<string | null>(
    null,
  );
  const monthlyReviewQuery = useMonthlyPortfolioReview(
    monthlyReviewPeriod,
    activeView === "overview",
  );
  const overview = overviewQuery.data;
  const evidencePeriod = monthlyReviewQuery.data?.selectedPeriod;
  const analysisTickersByPositionId = useMemo(() => {
    const tickers = new Map<string, string>();
    for (const position of overview?.positions ?? []) {
      if (!position.classification) continue;
      const ticker = getAnalyzableEquityTicker({
        product: position.product,
        assetCode: position.assetCode,
        sourceType: position.sourceType,
        instrumentKind: position.instrumentKind,
        classification: position.classification,
      });
      if (ticker) tickers.set(position.id, ticker);
    }
    return tickers;
  }, [overview?.positions]);
  const classification = useMemo(() => {
    if (allocationQuery.data) {
      return {
        status: "loaded" as const,
        classDistribution: allocationQuery.data.classDistribution,
      };
    }
    if (allocationQuery.isError) return { status: "unavailable" as const };
    return { status: "loading" as const };
  }, [allocationQuery.data, allocationQuery.isError]);
  const [classificationOpen, setClassificationOpen] = useState(
    initialClassificationOpen,
  );
  const [reviewMissingClass, setReviewMissingClass] = useState(false);
  const classificationFocusReturnRef = useRef<HTMLElement | null>(null);
  const [objectivesRoute, setObjectivesRoute] = useState({
    open: initialObjectivesOpen,
    objectiveId: initialObjectiveId,
    screen: initialObjectiveScreen,
  });

  useEffect(() => {
    if (overviewQuery.isError && overview) {
      toast.error(overviewQuery.error.message);
    }
  }, [overview, overviewQuery.error, overviewQuery.isError]);

  useEffect(() => {
    const syncFromUrl = () => {
      const params = new URLSearchParams(window.location.search);
      setClassificationOpen(params.get("panel") === "classification");
      setObjectivesRoute({
        open: params.get("panel") === "objectives",
        objectiveId: params.get("objective"),
        screen: params.get("screen"),
      });
    };
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  const writeObjectivesRoute = useCallback(
    (
      open: boolean,
      objectiveId: string | null = null,
      screen: string | null = null,
    ) => {
      const params = new URLSearchParams(window.location.search);
      if (open) params.set("panel", "objectives");
      else params.delete("panel");
      if (open && objectiveId) params.set("objective", objectiveId);
      else params.delete("objective");
      if (open && screen) params.set("screen", screen);
      else params.delete("screen");
      const query = params.toString();
      window.history[open ? "pushState" : "replaceState"](
        null,
        "",
        `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`,
      );
      setObjectivesRoute({ open, objectiveId, screen });
    },
    [],
  );

  const writeClassificationRoute = useCallback((open: boolean) => {
    const params = new URLSearchParams(window.location.search);
    if (open) params.set("panel", "classification");
    else params.delete("panel");
    const query = params.toString();
    window.history[open ? "pushState" : "replaceState"](
      null,
      "",
      `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`,
    );
    setClassificationOpen(open);
  }, []);

  if (overviewQuery.isError && !overview)
    return (
      <div role="alert" className="space-y-3 text-sm text-destructive">
        <p>{overviewQuery.error.message}</p>
        <Button
          type="button"
          className="text-foreground underline underline-offset-4"
          onClick={() => void overviewQuery.refetch()}
        >
          Tentar novamente
        </Button>
      </div>
    );
  if (!overview) return <PortfolioDataSkeleton view={activeView} />;
  const selectedPosition = selectedPositionId
    ? overview.positions.find(({ id }) => id === selectedPositionId)
    : undefined;
  return (
    <>
      {activeView === "overview" ? (
        <div className="space-y-5">
          {support === false && (
            <>
              <div className="flex sm:justify-end">
                <Button
                  ref={manualPositionTrigger}
                  type="button"
                  className="min-h-11 w-full sm:w-auto"
                  onClick={() =>
                    window.dispatchEvent(
                      new Event("portfolio:manual-position:create"),
                    )
                  }
                >
                  <Plus aria-hidden="true" />
                  Adicionar posição
                </Button>
              </div>
              <ManualPositionManager
                positions={overview.positions}
                entryOnly
                onCloseAutoFocus={(event) => {
                  event.preventDefault();
                  manualPositionTrigger.current?.focus();
                }}
              />
            </>
          )}
          <PortfolioOverview
            nextContributionGuidance={overview.nextContributionGuidance}
            emergencyReserve={overview.emergencyReserve}
            onReviewClassification={(trigger) => {
              setReviewMissingClass(true);
              classificationFocusReturnRef.current = trigger;
              writeClassificationRoute(true);
            }}
            positions={overview.positions}
            insights={overview.insights}
            classDistribution={
              classification.status === "loaded"
                ? classification.classDistribution
                : null
            }
            classificationStatus={classification.status}
            classificationRetrying={allocationQuery.isFetching}
            onRetryClassification={() => void allocationQuery.refetch()}
            summaryContent={<ReferenceRates rates={overview.referenceRates} />}
            monthlyReviewContent={
              <MonthlyPortfolioReview
                review={monthlyReviewQuery.data}
                selectedPeriod={monthlyReviewPeriod}
                loading={monthlyReviewQuery.isPending}
                error={
                  monthlyReviewQuery.isError
                    ? monthlyReviewQuery.error.message
                    : undefined
                }
                onPeriodChange={(period) => setMonthlyReviewPeriod(period)}
                renderEvidence={
                  own &&
                  !support &&
                  achievements &&
                  evidencePeriod &&
                  monthlyReviewQuery.data?.current
                    ? (notes) => (
                        <PortfolioSourceEvidencePanel
                          key={JSON.stringify([own, evidencePeriod])}
                          owner={own}
                          period={evidencePeriod}
                          currentPositions={overview.positions}
                          valuationDate={overview.valuationDate}
                          notes={notes}
                        />
                      )
                    : undefined
                }
                onRetry={() => void monthlyReviewQuery.refetch()}
              />
            }
          />
          <div className="grid gap-3 border-t pt-4 sm:grid-cols-2">
            <Sheet
              open={objectivesRoute.open}
              onOpenChange={(open) =>
                writeObjectivesRoute(
                  open,
                  open ? objectivesRoute.objectiveId : null,
                  open ? objectivesRoute.screen : null,
                )
              }
            >
              <SheetTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="group h-auto min-h-14 justify-between gap-4 rounded-xl border-primary/20 bg-card px-4 py-3 text-left text-primary shadow-sm hover:border-primary/40 hover:bg-accent hover:text-primary"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Target aria-hidden="true" className="size-5 shrink-0" />
                    <span className="font-medium">Objetivos e destinos</span>
                  </span>
                  <ArrowRight
                    aria-hidden="true"
                    className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
                  />
                </Button>
              </SheetTrigger>
              <SheetContent
                side="right"
                className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden sm:max-w-3xl"
              >
                <SheetHeader className="mb-6 shrink-0 pr-8">
                  <SheetTitle>Objetivos e destinos</SheetTitle>
                  <SheetDescription className="sr-only">
                    Acompanhe como as posições inteiras se distribuem entre a
                    reserva, objetivos pessoais e valores ainda sem destino.
                  </SheetDescription>
                </SheetHeader>
                <div
                  aria-label="Conteúdo dos objetivos e destinos"
                  className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1"
                  role="region"
                >
                  <PortfolioObjectives
                    navigation={objectivesRoute}
                    onNavigationChange={(objectiveId, screen) =>
                      writeObjectivesRoute(true, objectiveId, screen)
                    }
                  />
                </div>
              </SheetContent>
            </Sheet>
            <Sheet
              open={classificationOpen}
              onOpenChange={(open) => {
                if (open) setReviewMissingClass(false);
                writeClassificationRoute(open);
              }}
            >
              <SheetTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="group h-auto min-h-14 justify-between gap-4 rounded-xl border-primary/20 bg-card px-4 py-3 text-left text-primary shadow-sm hover:border-primary/40 hover:bg-accent hover:text-primary"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <List aria-hidden="true" className="size-5 shrink-0" />
                    <span className="font-medium">Classificar posições</span>
                  </span>
                  <ArrowRight
                    aria-hidden="true"
                    className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
                  />
                </Button>
              </SheetTrigger>
              <SheetContent
                side="right"
                onCloseAutoFocus={(event) => {
                  if (classificationFocusReturnRef.current) {
                    event.preventDefault();
                    classificationFocusReturnRef.current.focus();
                    classificationFocusReturnRef.current = null;
                  }
                }}
                className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden p-4 sm:max-w-5xl sm:p-6"
              >
                <SheetHeader className="mb-5 shrink-0 pr-8">
                  <SheetTitle>Classificar posições</SheetTitle>
                  <SheetDescription className="sr-only">
                    Edite a classe, a subclasse ou a geografia das posições.
                  </SheetDescription>
                </SheetHeader>
                <div
                  aria-label="Classificação das posições"
                  className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1"
                  role="region"
                >
                  <PortfolioAllocation
                    reviewMissingClass={reviewMissingClass}
                  />
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      ) : activeView === "positions" ? (
        <>
          {selectedPositionId ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm">
              <p role="status">
                {selectedPosition
                  ? "Mostrando a posição selecionada"
                  : "Essa posição não está mais disponível."}
              </p>
              {selectedPosition ? (
                <Link
                  href="/carteira?view=positions"
                  className="inline-flex min-h-9 items-center rounded-md px-2 font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Ver todas as posições
                </Link>
              ) : null}
            </div>
          ) : null}
          <PositionDetails
            positions={
              selectedPosition ? [selectedPosition] : overview.positions
            }
            analysisTickersByPositionId={analysisTickersByPositionId}
          />
        </>
      ) : (
        <MovementDetails movements={overview.movements} />
      )}
    </>
  );
}
