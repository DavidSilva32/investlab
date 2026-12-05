"use client";

import { AssetLogo } from "@/components/asset-logo";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CdiRateIndicator } from "./cdi-rate-indicator";
import { DeleteImportedDataButton } from "@/components/delete-imported-data-button";
import {
  PortfolioTable,
  type PortfolioTableColumn,
} from "@/components/portfolio-table";
import { formatCurrency, formatQuantity } from "@/lib/utils";
import { formatCurrencyCents } from "@/lib/portfolio-money";
import Link from "next/link";
import { useState } from "react";
import {
  BarChart3,
  Info,
  MoreHorizontal,
  Pencil,
  Plus,
  Settings2,
  Trash2,
} from "lucide-react";
import type { PortfolioPosition } from "./portfolio-overview";
import { CdbRateConfiguration } from "./cdb-rate-configuration";
import { ManualPositionManager } from "./manual-position-manager";
import { ManualPortfolioOperations } from "./manual-portfolio-operations";
import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { toast } from "sonner";
import { getApiMessage } from "@/lib/api-message";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const date = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });

export type PortfolioMovement = {
  id: string;
  direction: string;
  occurredAt: string;
  movementType: string;
  product: string;
  assetCode: string | null;
  institution: string | null;
  quantity: string;
  unitPrice: string | null;
  operationValue: string | null;
};

const textValue = (value: string | null) => value ?? "";
const numberValue = (value: string | null) =>
  value === null ? null : Number(value);
const dateValue = (value: string | null) =>
  value === null ? null : new Date(`${value}T00:00:00Z`).getTime();
const formatDate = (value: string | null) =>
  value ? date.format(new Date(`${value}T00:00:00Z`)) : "";
const instrumentKindLabel: Record<
  NonNullable<PortfolioPosition["instrumentKind"]>,
  string
> = {
  EQUITY: "Ação",
  FII: "FII",
  ETF: "ETF",
  FIXED_INCOME: "Renda fixa",
  INVESTMENT_FUND: "Fundo de investimento",
  UNKNOWN: "Tipo não identificado",
};
const currentValueCents = (row: PortfolioPosition) => {
  const hasEstimate =
    row.estimatedValue !== null && row.estimatedValue !== undefined;
  return row.source === "MANUAL" || hasEstimate
    ? (row.canonicalValueCents ?? null)
    : (row.reportedValueCents ?? null);
};

const positionColumns = (
  onAdjustRate: (position: PortfolioPosition) => void,
  onDelete: (position: PortfolioPosition) => void,
  analysisTickersByPositionId: ReadonlyMap<string, string>,
): PortfolioTableColumn<PortfolioPosition>[] => [
  {
    id: "product",
    mobileRole: "primary",
    mobileRender: (row, expanded) => (expanded ? undefined : row.product),
    label: "Produto",
    width: "17%",
    value: (row) => row.product,
    searchValue: (row) =>
      [row.product, row.indexer, row.sourceType].filter(Boolean).join(" "),
    render: (row) => {
      const analysisTicker = analysisTickersByPositionId.get(row.id);
      return (
        <div className="flex items-center gap-2 sm:gap-3">
          <span className="shrink-0 scale-90 sm:scale-100 max-md:group-data-[compact=collapsed]/portfolio-row:hidden">
            <AssetLogo ticker={row.assetCode} name={row.product} size="lg" />
          </span>
          <div className="min-w-0">
            <span className="font-medium">{row.product}</span>
            {analysisTicker && (
              <Link
                href={`/analises?ticker=${encodeURIComponent(analysisTicker)}`}
                prefetch={false}
                aria-label={`Analisar ação ${analysisTicker}`}
                className="flex min-h-11 w-fit items-center gap-1.5 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-md:group-data-[compact=collapsed]/portfolio-row:hidden"
              >
                <BarChart3 aria-hidden="true" className="size-4 shrink-0" />
                Analisar
              </Link>
            )}
            {row.sourceType && (
              <span className="block text-xs text-muted-foreground max-md:group-data-[compact=collapsed]/portfolio-row:hidden">
                Tipo informado pela B3: {row.sourceType}
              </span>
            )}
            {row.indexer && (
              <span className="block text-xs text-muted-foreground max-md:group-data-[compact=collapsed]/portfolio-row:hidden">
                {row.indexer}
              </span>
            )}
            {row.source === "MANUAL" &&
              row.informationalCdiPercentage != null && (
                <span className="block text-xs text-muted-foreground max-md:group-data-[compact=collapsed]/portfolio-row:hidden">
                  Premissa informativa: {Number(row.informationalCdiPercentage)}
                  % do CDI. Não usada para calcular rendimento.
                </span>
              )}
          </div>
        </div>
      );
    },
  },
  {
    id: "instrumentKind",
    label: "Tipo",
    width: "9%",
    value: (row) => row.instrumentKind ?? "UNKNOWN",
    searchValue: (row) => row.instrumentKind ?? "UNKNOWN",
    filterOptions: Object.entries(instrumentKindLabel).map(
      ([value, label]) => ({ value, label }),
    ),
    render: (row) => (
      <Badge variant="outline">
        {instrumentKindLabel[row.instrumentKind ?? "UNKNOWN"]}
      </Badge>
    ),
  },
  {
    id: "assetCode",
    mobileRole: "secondary",
    label: "Código",
    width: "10%",
    value: (row) => textValue(row.assetCode),
    searchValue: (row) =>
      [row.assetCode, row.originalAssetCode].filter(Boolean).join(" "),
    render: (row) => (
      <div className="space-y-0.5">
        <span>{row.assetCode ?? row.originalAssetCode ?? "—"}</span>
        {row.assetCode &&
          row.originalAssetCode &&
          row.originalAssetCode !== row.assetCode && (
            <span className="block text-xs text-muted-foreground">
              Código recebido: {row.originalAssetCode}
            </span>
          )}
      </div>
    ),
  },
  {
    id: "source",
    label: "Origem",
    width: "9%",
    value: (row) =>
      row.source === "MANUAL" ? "Manual" : row.source === "B3" ? "B3" : "",
    searchValue: (row) =>
      row.source === "MANUAL" ? "Manual" : row.source === "B3" ? "B3" : "",
    filterOptions: [
      { value: "Manual", label: "Manual" },
      { value: "B3", label: "B3" },
    ],
    render: (row) =>
      row.source === "MANUAL" ? (
        <Badge variant="outline">Manual</Badge>
      ) : row.source === "B3" ? (
        <Badge variant="secondary">B3</Badge>
      ) : (
        "—"
      ),
  },
  {
    id: "quantity",
    label: "Quantidade",
    width: "12%",
    className: "text-right",
    value: (row) => Number(row.quantity),
    searchValue: (row) => formatQuantity(Number(row.quantity)),
    render: (row) => formatQuantity(Number(row.quantity)),
  },
  {
    id: "institution",
    label: "Instituição",
    width: "15%",
    value: (row) => textValue(row.institution),
    searchValue: (row) => row.institution,
    render: (row) => row.institution ?? "—",
  },
  {
    id: "issuedAt",
    label: "Emissão",
    width: "11%",
    value: (row) => dateValue(row.issuedAt),
    searchValue: (row) => formatDate(row.issuedAt),
    render: (row) => formatDate(row.issuedAt) || "—",
  },
  {
    id: "maturityAt",
    label: "Vencimento",
    width: "11%",
    value: (row) => dateValue(row.maturityAt),
    searchValue: (row) => formatDate(row.maturityAt),
    render: (row) => formatDate(row.maturityAt) || "—",
  },
  {
    id: "totalValue",
    mobileRole: "value",
    label: "Valor atual",
    width: "16%",
    className: "text-right",
    value: (row) => row.canonicalValueCents ?? row.reportedValueCents ?? null,
    searchValue: (row) => formatCurrencyCents(currentValueCents(row)),
    render: (row) => {
      const isDiCdb =
        /^CDB\b/i.test(row.product) && /^(DI|CDI)$/i.test(row.indexer ?? "");
      const hasEstimate =
        row.estimatedValue !== null && row.estimatedValue !== undefined;
      const currentValue = currentValueCents(row);
      const reportedValue = row.reportedTotalValue ?? row.totalValue;

      return (
        <div className="flex items-center justify-end gap-1">
          <span className="font-medium tabular-nums">
            {formatCurrencyCents(currentValue ?? null)}
          </span>
          <Dialog>
            <DialogTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 text-muted-foreground"
                aria-label={`Consultar origem e estimativa de ${row.product}`}
              >
                <Info aria-hidden="true" className="size-3.5" />
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
              <DialogHeader>
                <DialogTitle>Valor atual de {row.product}</DialogTitle>
                <DialogDescription>
                  Origem do valor e detalhes da estimativa, quando disponíveis.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-sm">
                {row.source === "MANUAL" ? (
                  <>
                    <p>
                      {row.currency === "BRL"
                        ? "Valor informado manualmente."
                        : reportedValue
                          ? `${Number(reportedValue).toLocaleString("pt-BR")} ${row.currency ?? ""} informado manualmente.`
                          : "Sem conversão para reais."}
                    </p>
                    {row.positionDate && (
                      <p className="text-muted-foreground">
                        Valor observado em{" "}
                        {date.format(new Date(`${row.positionDate}T00:00:00Z`))}
                      </p>
                    )}
                    {row.conversionDate && (
                      <p className="text-muted-foreground">
                        Conversão informada em{" "}
                        {date.format(
                          new Date(`${row.conversionDate}T00:00:00Z`),
                        )}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    {hasEstimate ? (
                      <>
                        <p className="text-muted-foreground">
                          {row.estimatedThrough
                            ? `${row.cdbEstimateStatus === "provisional" ? "Estimativa parcial até " : "Estimativa até "}${date.format(new Date(`${row.estimatedThrough}T00:00:00Z`))}`
                            : "Valor estimado."}
                        </p>
                        {row.cdbEstimateLimitation && (
                          <p className="text-status-warning">
                            {row.cdbEstimateLimitation}
                          </p>
                        )}
                        {row.cdbProjectedFromDate &&
                          row.cdbProjectedThroughDate && (
                            <p className="text-status-warning">
                              Trecho projetado: de{" "}
                              {date.format(
                                new Date(
                                  `${row.cdbProjectedFromDate}T00:00:00Z`,
                                ),
                              )}{" "}
                              a{" "}
                              {date.format(
                                new Date(
                                  `${row.cdbProjectedThroughDate}T00:00:00Z`,
                                ),
                              )}
                            </p>
                          )}
                      </>
                    ) : (
                      <p className="text-muted-foreground">
                        Último valor informado pela B3.
                      </p>
                    )}
                    {row.cdbEstimateStatus === "unavailable" && (
                      <p className="text-status-warning">
                        {row.cdbEstimateLimitation ??
                          "A estimativa com taxas CDI oficiais não está disponível."}
                      </p>
                    )}
                    {isDiCdb && (
                      <CdiRateIndicator percentage={row.cdiPercentage} />
                    )}
                    <p className="text-muted-foreground">
                      Último valor informado pela B3:{" "}
                      {formatCurrencyCents(row.reportedValueCents ?? null)}
                      {row.estimationBaseDate
                        ? ` · data-base CURVA de ${date.format(new Date(`${row.estimationBaseDate}T00:00:00Z`))}`
                        : ""}
                    </p>
                  </>
                )}
              </div>
            </DialogContent>
          </Dialog>
        </div>
      );
    },
  },
  {
    id: "actions",
    label: "Ações",
    width: "7%",
    className: "text-right",
    sortable: false,
    value: () => "",
    render: (row) => {
      const isDiCdb =
        /^CDB\b/i.test(row.product) && /^(DI|CDI)$/i.test(row.indexer ?? "");
      if (row.source !== "MANUAL" && row.source !== "B3") return null;

      return (
        <div className="flex justify-end">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label={`Ações para ${row.product}`}
              >
                <MoreHorizontal aria-hidden="true" className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {isDiCdb && row.assetCode && (
                <DropdownMenuItem onSelect={() => onAdjustRate(row)}>
                  <Settings2 aria-hidden="true" />
                  Ajustar taxa
                </DropdownMenuItem>
              )}
              {row.source === "MANUAL" && isDiCdb && row.assetCode && (
                <DropdownMenuSeparator />
              )}
              {row.source === "B3" && (
                <DropdownMenuItem
                  className="text-status-danger focus:text-status-danger"
                  onSelect={() => onDelete(row)}
                >
                  <Trash2 aria-hidden="true" />
                  Excluir posição
                </DropdownMenuItem>
              )}
              {row.source === "MANUAL" && (
                <>
                  <DropdownMenuItem
                    onSelect={() =>
                      window.dispatchEvent(
                        new CustomEvent("portfolio:manual-position:edit", {
                          detail: { id: row.id },
                        }),
                      )
                    }
                  >
                    <Pencil aria-hidden="true" />
                    Editar posição
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-status-danger focus:text-status-danger"
                    onSelect={() =>
                      window.dispatchEvent(
                        new CustomEvent("portfolio:manual-position:remove", {
                          detail: { id: row.id },
                        }),
                      )
                    }
                  >
                    <Trash2 aria-hidden="true" />
                    Excluir posição
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      );
    },
  },
];
const movementColumns = (
  onDelete: (movement: PortfolioMovement) => void,
): PortfolioTableColumn<PortfolioMovement>[] => [
  {
    id: "occurredAt",
    mobileRole: "secondary",
    label: "Data",
    width: "12%",
    value: (row) => new Date(`${row.occurredAt}T00:00:00Z`).getTime(),
    searchValue: (row) => formatDate(row.occurredAt),
    render: (row) => date.format(new Date(`${row.occurredAt}T00:00:00Z`)),
  },
  {
    id: "movementType",
    label: "Tipo",
    width: "17%",
    value: (row) => row.movementType,
    searchValue: (row) =>
      `${row.direction === "CREDITO" ? "Crédito" : "Débito"} ${row.movementType}`,
    render: (row) => {
      const isCredit = row.direction === "CREDITO";

      return (
        <Badge
          variant="outline"
          className={
            isCredit
              ? "border-primary/30 bg-primary/5 text-primary"
              : "border-status-danger/30 bg-status-danger/5 text-status-danger"
          }
        >
          {isCredit ? "Crédito" : "Débito"} · {row.movementType}
        </Badge>
      );
    },
  },
  {
    id: "product",
    mobileRole: "primary",
    label: "Produto / código",
    width: "22%",
    value: (row) => row.product,
    searchValue: (row) =>
      [row.product, row.assetCode].filter(Boolean).join(" "),
    render: (row) => (
      <div>
        <span className="font-medium">{row.product}</span>
        {row.assetCode && (
          <span className="block text-xs text-muted-foreground">
            {row.assetCode}
          </span>
        )}
      </div>
    ),
  },
  {
    id: "institution",
    label: "Instituição",
    width: "14%",
    value: (row) => textValue(row.institution),
    searchValue: (row) => row.institution,
    render: (row) => row.institution ?? "—",
  },
  {
    id: "quantity",
    label: "Quantidade",
    width: "12%",
    className: "text-right",
    value: (row) => Number(row.quantity),
    searchValue: (row) => formatQuantity(Number(row.quantity)),
    render: (row) => formatQuantity(Number(row.quantity)),
  },
  {
    id: "unitPrice",
    label: "Preço unitário",
    width: "12%",
    className: "text-right",
    value: (row) => numberValue(row.unitPrice),
    searchValue: (row) =>
      row.unitPrice ? formatCurrency(Number(row.unitPrice)) : "",
    render: (row) =>
      row.unitPrice ? formatCurrency(Number(row.unitPrice)) : "—",
  },
  {
    id: "operationValue",
    mobileRole: "value",
    label: "Valor",
    width: "11%",
    className: "text-right",
    value: (row) => numberValue(row.operationValue),
    searchValue: (row) =>
      row.operationValue ? formatCurrency(Number(row.operationValue)) : "",
    render: (row) =>
      row.operationValue ? formatCurrency(Number(row.operationValue)) : "—",
  },
  {
    id: "actions",
    label: "Ações",
    width: "7%",
    className: "text-right",
    sortable: false,
    value: () => "",
    render: (row) => (
      <div className="flex justify-end">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={`Ações para ${row.product}`}
            >
              <MoreHorizontal aria-hidden="true" className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              className="text-status-danger focus:text-status-danger"
              onSelect={() => onDelete(row)}
            >
              <Trash2 aria-hidden="true" />
              Excluir movimentação
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    ),
  },
];

export function PositionDetails({
  positions,
  analysisTickersByPositionId = new Map(),
}: {
  positions: PortfolioPosition[];
  analysisTickersByPositionId?: ReadonlyMap<string, string>;
}) {
  const [ratePosition, setRatePosition] = useState<PortfolioPosition | null>(
    null,
  );
  const [rateDialogKey, setRateDialogKey] = useState(0);
  const [rateDialogOpen, setRateDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [positionToDelete, setPositionToDelete] =
    useState<PortfolioPosition | null>(null);
  const [deletingPosition, setDeletingPosition] = useState(false);
  const removePosition = async () => {
    if (!positionToDelete) return;
    setDeletingPosition(true);
    try {
      const response = await fetch(
        `/api/imports?documentType=B3_POSITION_XLSX&id=${positionToDelete.id}`,
        { method: "DELETE" },
      );
      const body: unknown = await response.json();
      if (!response.ok) {
        toast.error(getApiMessage(body, "Não foi possível excluir a posição."));
        return;
      }
      toast.success(
        getApiMessage(body, "Posição removida do fechamento atual."),
      );
      window.dispatchEvent(new Event("portfolio:updated"));
      setPositionToDelete(null);
    } catch {
      toast.error("Não foi possível comunicar com o servidor.");
    } finally {
      setDeletingPosition(false);
    }
  };
  const rateAssetCodes = positions
    .filter(
      (position) =>
        position.assetCode &&
        /^CDB\b/i.test(position.product) &&
        /^(DI|CDI)$/i.test(position.indexer ?? ""),
    )
    .map((position) => position.assetCode!);

  return (
    <div className="space-y-4 sm:space-y-5">
      <Card className="min-w-0 overflow-hidden">
        <CardHeader className="gap-3 border-b bg-muted/20 px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="text-base">Posições na carteira</CardTitle>
              <CardDescription className="mt-0.5">
                Valores, instituições e vencimentos registrados
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <PortfolioTable
            columns={positionColumns(
              (position) => {
                setRatePosition(position);
                setRateDialogKey((key) => key + 1);
                setRateDialogOpen(true);
              },
              setPositionToDelete,
              analysisTickersByPositionId,
            )}
            rows={positions}
            initialSort={{ id: "product", direction: "asc" }}
            emptyMessage="Importe um arquivo da B3 ou adicione uma posição manual."
            toolbarSummary={`${positions.length} ${positions.length === 1 ? "posição disponível" : "posições disponíveis"}`}
            toolbar={
              <>
                <Button
                  type="button"
                  size="sm"
                  className="w-full sm:w-auto"
                  onClick={() =>
                    window.dispatchEvent(
                      new Event("portfolio:manual-position:create"),
                    )
                  }
                >
                  <Plus aria-hidden="true" className="mr-1.5 size-4" />
                  Adicionar posição
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="shrink-0"
                      aria-label="Mais ações das posições"
                    >
                      <MoreHorizontal aria-hidden="true" className="size-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {rateAssetCodes.length > 0 && (
                      <>
                        <DropdownMenuItem
                          onSelect={() => {
                            setRatePosition(null);
                            setRateDialogKey((key) => key + 1);
                            setRateDialogOpen(true);
                          }}
                        >
                          <Settings2 aria-hidden="true" />
                          Ajustar taxas
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                      </>
                    )}
                    <DropdownMenuItem
                      className="text-status-danger focus:text-status-danger"
                      onSelect={() => setDeleteDialogOpen(true)}
                    >
                      <Trash2 aria-hidden="true" />
                      Excluir posições importadas
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            }
          />
        </CardContent>
      </Card>
      <CdbRateConfiguration
        key={`${ratePosition ? `position:${ratePosition.id}` : "bulk"}:${rateDialogKey}`}
        open={rateDialogOpen}
        onOpenChange={setRateDialogOpen}
        assetCode={ratePosition?.assetCode ?? undefined}
        currentPercentage={ratePosition?.cdiPercentage}
        assetCodes={ratePosition ? undefined : rateAssetCodes}
      />
      <DeleteImportedDataButton
        documentType="B3_POSITION_XLSX"
        label="posições importadas"
        hideTrigger
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
      />
      <ConfirmActionDialog
        open={positionToDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deletingPosition) setPositionToDelete(null);
        }}
        hideTrigger
        title="Excluir posição?"
        description="Tem certeza que deseja excluir esta posição?"
        confirmLabel="Excluir"
        loading={deletingPosition}
        onConfirm={() => void removePosition()}
      />
      <ManualPositionManager positions={positions} managementOnly />
    </div>
  );
}

export function MovementDetails({
  movements,
}: {
  movements: PortfolioMovement[];
}) {
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [movementToDelete, setMovementToDelete] =
    useState<PortfolioMovement | null>(null);
  const [deletingMovement, setDeletingMovement] = useState(false);

  const removeMovement = async () => {
    if (!movementToDelete) return;
    setDeletingMovement(true);
    try {
      const response = await fetch(
        `/api/imports?documentType=B3_MOVEMENT_XLSX&id=${movementToDelete.id}`,
        { method: "DELETE" },
      );
      const body: unknown = await response.json();
      if (!response.ok) {
        toast.error(
          getApiMessage(body, "Não foi possível excluir a movimentação."),
        );
        return;
      }
      toast.success(getApiMessage(body, "Movimentação excluída."));
      window.dispatchEvent(new Event("portfolio:updated"));
      setMovementToDelete(null);
    } catch {
      toast.error("Não foi possível comunicar com o servidor.");
    } finally {
      setDeletingMovement(false);
    }
  };
  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <CardHeader className="border-b bg-muted/10 px-5 py-4 sm:px-6">
          <div className="min-w-0 space-y-1">
            <CardTitle className="text-base">Movimentações</CardTitle>
            <CardDescription>Histórico registrado da carteira</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <PortfolioTable
            columns={movementColumns(setMovementToDelete)}
            rows={movements}
            initialSort={{ id: "occurredAt", direction: "desc" }}
            emptyMessage="Importe um arquivo de movimentações da B3 para visualizá-las."
            toolbarSummary={`${movements.length} ${movements.length === 1 ? "movimentação registrada" : "movimentações registradas"}`}
            toolbar={
              <>
                <Button
                  type="button"
                  size="sm"
                  className="w-full sm:w-auto"
                  onClick={() =>
                    window.dispatchEvent(
                      new Event("portfolio:manual-operation:create"),
                    )
                  }
                >
                  <Plus aria-hidden="true" className="mr-1.5 size-4" />
                  Registrar operação
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="shrink-0"
                      aria-label="Mais ações das movimentações"
                    >
                      <MoreHorizontal aria-hidden="true" className="size-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      className="text-status-danger focus:text-status-danger"
                      onSelect={() => setDeleteDialogOpen(true)}
                    >
                      <Trash2 aria-hidden="true" />
                      Excluir movimentações
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            }
          />
        </CardContent>
      </Card>
      <DeleteImportedDataButton
        documentType="B3_MOVEMENT_XLSX"
        label="movimentações"
        hideTrigger
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
      />
      <ConfirmActionDialog
        open={movementToDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deletingMovement) setMovementToDelete(null);
        }}
        hideTrigger
        title="Excluir movimentação?"
        description="Tem certeza que deseja excluir esta movimentação?"
        confirmLabel="Excluir"
        loading={deletingMovement}
        onConfirm={() => void removeMovement()}
      />
      <ManualPortfolioOperations showTrigger={false} initiallyCollapsed />
    </div>
  );
}
