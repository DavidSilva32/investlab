"use client";

import { notifyAchievementEvidenceUpdated } from "@/components/achievements/use-automatic-achievement-evaluation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ChevronDown,
  Info,
  LoaderCircle,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { getApiMessage } from "@/lib/api-message";
import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SearchablePicker } from "@/components/ui/searchable-picker";
import { AssetSubclassInput } from "@/components/ui/asset-subclass-input";
import {
  DatePickerField,
  getTodayDateIso,
} from "@/components/ui/date-picker-field";
import {
  portfolioAssetClassOptions,
  portfolioAssetGeographyOptions,
  portfolioAssetGeographyLabels,
  portfolioAssetGeographyHelpText,
} from "@/lib/portfolio-classification-options";
import { Label } from "@/components/ui/label";
import {
  getStrategyAssetClassColor,
  neutralAssetClassColor,
  strategyAssetClassById,
} from "@/lib/strategy-allocation";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PortfolioPosition } from "./portfolio-overview";
import { formatCurrency, formatQuantity } from "@/lib/utils";
import {
  formatAmountInput,
  formatBrazilianAmountValue,
  getCurrencyInputSelection,
  parseBrazilianAmount,
  resolveCurrencyInputSelection,
  type CurrencyInputSelection,
} from "@/lib/currency-input";

type ManualPosition = PortfolioPosition & {
  source?: string;
  currency?: string;
  positionDate?: string;
  convertedValueBrl?: string | null;
  conversionDate?: string | null;
  informationalCdiPercentage?: string | null;
  valueBasis?: "unit_price" | "total_value";
  reportedTotalValue?: string | null;
  duplicateAssetCode?: boolean;
  classification?: {
    assetClass: string | null;
    subClass: string | null;
    geography: string | null;
  };
};

function createdPositionHref(response: unknown) {
  if (!response || typeof response !== "object" || !("position" in response)) {
    return null;
  }
  const position = response.position;
  if (!position || typeof position !== "object" || !("id" in position)) {
    return null;
  }
  const id = position.id;
  if (
    typeof id !== "string" ||
    !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)
  ) {
    return null;
  }
  return `/carteira?view=positions&position=${id}`;
}

type FormValues = {
  product: string;
  assetClass: string;
  subClass: string;
  geography: string;
  assetCode: string;
  institution: string;
  quantity: string;
  currency: string;
  valueBasis: "unit_price" | "total_value";
  unitPrice: string;
  totalValue: string;
  positionDate: string;
  convertedValueBrl: string;
  conversionDate: string;
};

function manualAssetClassColor(assetClass: string | null | undefined) {
  return assetClass === strategyAssetClassById.fixed_income.label
    ? getStrategyAssetClassColor("fixed_income")
    : neutralAssetClassColor;
}

function manualAssetClassBadgeStyle(assetClass: string | null | undefined) {
  if (assetClass !== strategyAssetClassById.fixed_income.label)
    return undefined;

  const color = getStrategyAssetClassColor("fixed_income");
  return {
    borderColor: color,
    color,
    backgroundColor: `color-mix(in srgb, ${color} 10%, var(--card))`,
  };
}

const currencyOptions = [
  { value: "BRL", label: "BRL · Real" },
  { value: "USD", label: "USD · Dólar" },
  { value: "EUR", label: "EUR · Euro" },
];

const manualPositionTypes = [
  { id: "cdb", label: "CDB", assetClass: "Renda fixa", subClass: "CDB" },
  {
    id: "tesouro-selic",
    label: "Tesouro Selic",
    assetClass: "Renda fixa",
    subClass: "Tesouro Selic",
  },
  {
    id: "tesouro-prefixado",
    label: "Tesouro Prefixado",
    assetClass: "Renda fixa",
    subClass: "Tesouro Prefixado",
  },
  {
    id: "tesouro-ipca",
    label: "Tesouro IPCA+",
    assetClass: "Renda fixa",
    subClass: "Tesouro IPCA+",
  },
  { id: "other-fixed", label: "Outra renda fixa", assetClass: "Renda fixa" },
  {
    id: "br-stock",
    label: "Ação brasileira",
    assetClass: "Renda variável",
    subClass: "Ação",
    geography: "Brasil",
  },
  {
    id: "foreign-stock",
    label: "Ação estrangeira",
    assetClass: "Renda variável",
    subClass: "Ação",
    geography: "Exterior",
  },
  { id: "bdr", label: "BDR", assetClass: "Renda variável", subClass: "BDR" },
  {
    id: "fii",
    label: "Fundo imobiliário (FII)",
    assetClass: "Renda variável",
    subClass: "FII",
  },
  {
    id: "br-etf",
    label: "ETF de ações no Brasil",
    assetClass: "Renda variável",
    subClass: "ETF de ações",
    geography: "Brasil",
  },
  {
    id: "foreign-etf",
    label: "ETF de ações no exterior",
    assetClass: "Renda variável",
    subClass: "ETF de ações",
    geography: "Exterior",
  },
  {
    id: "fixed-etf",
    label: "ETF de renda fixa",
    assetClass: "Renda fixa",
    subClass: "ETF de renda fixa",
  },
  { id: "fund", label: "Fundo de investimento", assetClass: "Fundos" },
  { id: "crypto", label: "Cripto", assetClass: "Criptoativos" },
  { id: "property", label: "Imóvel", assetClass: "Imóveis" },
  { id: "other", label: "Outro", assetClass: "Outros" },
] satisfies ReadonlyArray<{
  id: string;
  label: string;
  assetClass: (typeof portfolioAssetClassOptions)[number];
  subClass?: string;
  geography?: (typeof portfolioAssetGeographyOptions)[number];
}>;

const emptyValues = (): FormValues => ({
  product: "",
  assetClass: "",
  subClass: "",
  geography: "__not_informed__",
  assetCode: "",
  institution: "",
  quantity: "1",
  currency: "BRL",
  valueBasis: "total_value",
  unitPrice: "",
  totalValue: "",
  positionDate: getTodayDateIso(),
  convertedValueBrl: "",
  conversionDate: "",
});

function fromPosition(position: ManualPosition): FormValues {
  return {
    product: position.product,
    assetClass: position.classification?.assetClass ?? "",
    subClass: position.classification?.subClass ?? "",
    geography: position.classification?.geography ?? "__not_informed__",
    assetCode: position.assetCode ?? "",
    institution: position.institution ?? "",
    quantity: position.quantity,
    currency: position.currency ?? "BRL",
    valueBasis: position.valueBasis ?? "total_value",
    unitPrice: position.unitPrice ?? "",
    totalValue: position.reportedTotalValue ?? position.totalValue ?? "",
    positionDate: position.positionDate ?? "",
    convertedValueBrl: position.convertedValueBrl ?? "",
    conversionDate: position.conversionDate ?? "",
  };
}

function Field({
  id,
  label,
  value,
  onChange,
  type = "text",
  required = false,
  step,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  step?: string;
  placeholder?: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        required={required}
        step={step}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

function currencyPrefix(currency: string) {
  if (currency === "BRL") return "R$ ";
  if (currency === "USD") return "US$ ";
  if (currency === "EUR") return "€ ";
  return `${currency} `;
}

function AmountField({
  id,
  label,
  value,
  onChange,
  prefix,
  required = false,
  describedBy,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  prefix: string;
  required?: boolean;
  describedBy?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const selectionRef = useRef<CurrencyInputSelection | null>(null);
  const displayValue = formatBrazilianAmountValue(value, prefix);

  useLayoutEffect(() => {
    const input = inputRef.current;
    const selection = selectionRef.current;
    if (!input || !selection) return;
    const resolved = resolveCurrencyInputSelection(input.value, selection);
    input.setSelectionRange(resolved.start, resolved.end, resolved.direction);
    selectionRef.current = null;
  }, [displayValue]);

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        ref={inputRef}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={displayValue}
        required={required}
        aria-describedby={describedBy}
        onChange={(event) => {
          const rawValue = event.target.value;
          const nextValue = formatAmountInput(rawValue, prefix);
          const start = event.target.selectionStart!;
          const end = event.target.selectionEnd!;
          selectionRef.current = getCurrencyInputSelection(
            rawValue,
            nextValue,
            start,
            end,
            event.target.selectionDirection,
          );
          onChange(nextValue ? String(parseBrazilianAmount(nextValue)) : "");
        }}
      />
    </div>
  );
}

export function ManualPositionManager({
  positions,
  entryOnly = false,
  showCreateButton = true,
  managementOnly = false,
  onCloseAutoFocus,
}: {
  positions: PortfolioPosition[];
  entryOnly?: boolean;
  showCreateButton?: boolean;
  managementOnly?: boolean;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const manualPositions = positions.filter(
    (position) => (position as ManualPosition).source === "MANUAL",
  ) as ManualPosition[];
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ManualPosition | null>(null);
  const [values, setValues] = useState<FormValues>(emptyValues);
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [positionToRemove, setPositionToRemove] =
    useState<ManualPosition | null>(null);
  const [assetClassError, setAssetClassError] = useState(false);

  useEffect(() => {
    const openCreateForm = () => {
      setEditing(null);
      setValues(emptyValues());
      setOpen(true);
    };
    if (window.location.hash === "#manual-positions") openCreateForm();
    window.addEventListener("portfolio:manual-position:create", openCreateForm);
    return () =>
      window.removeEventListener(
        "portfolio:manual-position:create",
        openCreateForm,
      );
  }, []);

  const set = (field: keyof FormValues, value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  const startCreate = () => {
    setEditing(null);
    setValues(emptyValues());
    setOpen(true);
  };
  const startEdit = useCallback((position: ManualPosition) => {
    setEditing(position);
    setValues(fromPosition(position));
    setOpen(true);
  }, []);
  const estimatedTotal = Number(values.quantity) * Number(values.unitPrice);
  const unitTotal =
    values.valueBasis === "unit_price" && estimatedTotal > 0
      ? formatBrazilianAmountValue(
          estimatedTotal.toString(),
          currencyPrefix(values.currency),
        )
      : "";
  const selectedManualType = manualPositionTypes.find(
    (type) =>
      type.assetClass === values.assetClass &&
      (type.subClass ?? "") === values.subClass &&
      (type.geography ?? "__not_informed__") === values.geography,
  );
  const currencyField = (
    <div className="space-y-2">
      <Label htmlFor="manual-currency">Moeda</Label>
      <Select
        value={values.currency}
        onValueChange={(value) => set("currency", value)}
      >
        <SelectTrigger
          id="manual-currency"
          className={editing ? undefined : "h-11 w-fit"}
        >
          <SelectValue>{editing ? undefined : values.currency}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {currencyOptions.map((option) => (
            <SelectItem value={option.value} key={option.value}>
              {option.label}
            </SelectItem>
          ))}
          {!currencyOptions.some(
            (option) => option.value === values.currency,
          ) && (
            <SelectItem value={values.currency}>{values.currency}</SelectItem>
          )}
        </SelectContent>
      </Select>
    </div>
  );

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!values.assetClass) {
      setAssetClassError(true);
      return;
    }
    setAssetClassError(false);
    setSaving(true);
    const payload = {
      product: values.product,
      assetClass: values.assetClass,
      subClass: values.subClass.trim() || null,
      geography:
        values.geography === "__not_informed__" ? null : values.geography,
      assetCode: values.assetCode || null,
      institution: values.institution || null,
      quantity: Number(values.quantity),
      currency: values.currency,
      valueBasis: values.valueBasis,
      unitPrice:
        values.valueBasis === "unit_price" ? Number(values.unitPrice) : null,
      totalValue:
        values.valueBasis === "total_value" ? Number(values.totalValue) : null,
      positionDate: values.positionDate,
      convertedValueBrl:
        values.currency === "BRL" || !values.convertedValueBrl
          ? null
          : Number(values.convertedValueBrl),
      conversionDate:
        values.currency === "BRL" || !values.conversionDate
          ? null
          : values.conversionDate,
    };
    try {
      const response = await fetch("/api/positions/manual", {
        method: editing ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          editing ? { ...payload, id: editing.id } : payload,
        ),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        toast.error(getApiMessage(body, "Não foi possível salvar a posição."));
        return;
      }
      const message = getApiMessage(
        body,
        editing ? "Posição atualizada." : "Posição adicionada.",
      );
      const href = editing ? null : createdPositionHref(body);
      if (href) {
        toast.success(message, {
          duration: 10000,
          action: (
            <Button asChild size="sm">
              <a href={href}>Ver posição</a>
            </Button>
          ),
        });
      } else {
        toast.success(message);
      }
      setOpen(false);
      window.dispatchEvent(new Event("portfolio:updated"));
      notifyAchievementEvidenceUpdated();
    } catch {
      toast.error("Não foi possível salvar a posição.");
    } finally {
      setSaving(false);
    }
  };
  const remove = useCallback(async (position: ManualPosition) => {
    setRemovingId(position.id);
    try {
      const response = await fetch("/api/positions/manual", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: position.id }),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        toast.error(getApiMessage(body, "Não foi possível remover a posição."));
        return;
      }
      toast.success(getApiMessage(body, "Posição removida."));
      setPositionToRemove(null);
      window.dispatchEvent(new Event("portfolio:updated"));
      notifyAchievementEvidenceUpdated();
    } catch {
      toast.error("Não foi possível remover a posição.");
    } finally {
      setRemovingId(null);
    }
  }, []);

  useEffect(() => {
    const findManualPosition = (event: Event) => {
      const id = (event as CustomEvent<{ id?: string }>).detail?.id;
      return manualPositions.find((position) => position.id === id);
    };
    const editPosition = (event: Event) => {
      const position = findManualPosition(event);
      if (position) startEdit(position);
    };
    const removePosition = (event: Event) => {
      const position = findManualPosition(event);
      if (position) setPositionToRemove(position);
    };
    window.addEventListener("portfolio:manual-position:edit", editPosition);
    window.addEventListener("portfolio:manual-position:remove", removePosition);
    return () => {
      window.removeEventListener(
        "portfolio:manual-position:edit",
        editPosition,
      );
      window.removeEventListener(
        "portfolio:manual-position:remove",
        removePosition,
      );
    };
  }, [manualPositions, startEdit]);

  return (
    <>
      {!managementOnly ? (
        <section
          id={entryOnly ? undefined : "manual-positions"}
          hidden={entryOnly}
          className="scroll-mt-20 space-y-4 rounded-xl border bg-muted/10 p-4 sm:p-5"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3 className="text-base font-semibold">Posições manuais</h3>
              <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
                Registre ativos que não vieram da importação. Valores em moeda
                estrangeira entram no patrimônio após informar a conversão para
                reais.
              </p>
            </div>
            {showCreateButton ? (
              <Button
                type="button"
                onClick={startCreate}
                className="w-full shrink-0 bg-brand text-brand-foreground hover:bg-brand/90 sm:w-auto"
              >
                <Plus className="mr-2 h-4 w-4" /> Adicionar posição
              </Button>
            ) : null}
          </div>
          {manualPositions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhuma posição manual cadastrada.
            </p>
          ) : (
            <Collapsible defaultOpen>
              <CollapsibleTrigger className="group flex min-h-12 w-full items-center justify-between rounded-lg border bg-card px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                <span>
                  {manualPositions.length} posições manuais cadastradas
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className="size-4 transition-transform group-data-[state=open]:rotate-180"
                />
              </CollapsibleTrigger>
              <CollapsibleContent>
                <ul className="mt-2 max-h-96 divide-y overflow-y-auto rounded-lg border bg-card px-3 sm:px-4">
                  {manualPositions.map((position) => (
                    <li
                      key={position.id}
                      className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="wrap-break-word font-medium">
                          {position.product}{" "}
                          {position.assetCode && (
                            <span className="text-muted-foreground">
                              · {position.assetCode}
                            </span>
                          )}
                        </p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {formatQuantity(Number(position.quantity))}{" "}
                          {Number(position.quantity) === 1
                            ? "unidade"
                            : "unidades"}{" "}
                          ·{" "}
                          {position.reportedTotalValue
                            ? `${Number(position.reportedTotalValue).toLocaleString("pt-BR")} ${position.currency ?? "BRL"}`
                            : "valor não informado"}
                          {position.totalValue && position.currency !== "BRL"
                            ? ` · ${formatCurrency(Number(position.totalValue))} em reais (conversão em ${position.conversionDate ?? "data não informada"})`
                            : ""}
                          {position.positionDate
                            ? ` · valor de ${new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(new Date(`${position.positionDate}T00:00:00Z`))}`
                            : ""}
                        </p>
                        {position.informationalCdiPercentage !== null &&
                          position.informationalCdiPercentage !== undefined && (
                            <p className="mt-1 text-xs text-muted-foreground">
                              Premissa informativa:{" "}
                              {Number(position.informationalCdiPercentage)}% do
                              CDI. Não usada para calcular rendimento.
                            </p>
                          )}
                        {position.duplicateAssetCode && (
                          <p className="text-xs text-status-warning">
                            Código repetido em outra posição manual; confira se
                            os ativos são distintos.
                          </p>
                        )}
                      </div>
                      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
                        {position.classification?.assetClass && (
                          <Badge
                            variant="outline"
                            className="gap-1.5 bg-muted/20"
                            style={manualAssetClassBadgeStyle(
                              position.classification.assetClass,
                            )}
                          >
                            <span
                              aria-hidden="true"
                              className="size-2 rounded-full"
                              style={{
                                backgroundColor: manualAssetClassColor(
                                  position.classification.assetClass,
                                ),
                              }}
                            />
                            {position.classification.assetClass}
                          </Badge>
                        )}
                        <Badge variant="secondary">Manual</Badge>
                        <span className="flex-1 sm:hidden" />
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          aria-label={`Editar ${position.product}`}
                          onClick={() => startEdit(position)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          aria-label={`Remover ${position.product}`}
                          onClick={() => setPositionToRemove(position)}
                          disabled={removingId !== null}
                        >
                          {removingId === position.id ? (
                            <LoaderCircle
                              aria-hidden="true"
                              className="size-4 animate-spin"
                            />
                          ) : (
                            <Trash2 aria-hidden="true" className="size-4" />
                          )}
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </CollapsibleContent>
            </Collapsible>
          )}
        </section>
      ) : null}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-0 sm:max-w-2xl"
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <DialogHeader className="border-b px-6 pb-5 pt-6 sm:px-8">
            <DialogTitle>
              {editing ? "Editar posição" : "Adicionar posição manual"}
            </DialogTitle>
            <DialogDescription>
              Registre o saldo, não uma compra.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-5">
            <div className="space-y-4 px-6 sm:px-8">
              <div className="grid min-w-0 items-start gap-4 sm:grid-cols-2 [&_input]:h-11">
                <Field
                  id="manual-product"
                  label="Nome do investimento"
                  placeholder="Ex.: Tesouro Selic"
                  value={values.product}
                  onChange={(value) => set("product", value)}
                  required
                />
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="manual-asset-class">
                    Tipo de investimento
                  </Label>
                  <SearchablePicker
                    id="manual-asset-class"
                    label="Tipo de investimento"
                    searchLabel="Buscar tipo de investimento"
                    placeholder="Selecione um tipo"
                    value={
                      editing
                        ? values.assetClass
                        : (selectedManualType?.id ?? "")
                    }
                    options={
                      editing
                        ? portfolioAssetClassOptions.map((value) => ({
                            value,
                            label: value,
                          }))
                        : manualPositionTypes.map(({ id, label }) => ({
                            value: id,
                            label,
                          }))
                    }
                    onValueChange={(value) => {
                      if (editing) {
                        setValues((current) => ({
                          ...current,
                          assetClass: value,
                          subClass: "",
                        }));
                      } else {
                        manualPositionTypes
                          .filter((option) => option.id === value)
                          .forEach((type) => {
                            setValues((current) => ({
                              ...current,
                              assetClass: type.assetClass,
                              subClass: type.subClass ?? "",
                              geography: type.geography ?? "__not_informed__",
                            }));
                          });
                      }
                      setAssetClassError(false);
                    }}
                    errorMessage={
                      assetClassError
                        ? "Selecione o tipo do investimento."
                        : null
                    }
                    required
                  />
                </div>
              </div>
              <div
                className={
                  editing
                    ? "grid min-w-0 items-start gap-4 sm:grid-cols-2"
                    : "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-4 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] [&_input]:h-11"
                }
              >
                <div className="min-w-0 space-y-2">
                  {values.valueBasis === "unit_price" ? (
                    <AmountField
                      id="manual-unit-price"
                      label={`Preço por unidade (${values.currency})`}
                      describedBy="manual-amount-help"
                      prefix={currencyPrefix(values.currency)}
                      value={values.unitPrice}
                      onChange={(value) => set("unitPrice", value)}
                      required
                    />
                  ) : (
                    <AmountField
                      id="manual-total-value"
                      label={
                        !editing || values.currency === "BRL"
                          ? "Quanto vale no total?"
                          : `Quanto vale no total? (${values.currency})`
                      }
                      describedBy={editing ? "manual-amount-help" : undefined}
                      prefix={currencyPrefix(values.currency)}
                      value={values.totalValue}
                      onChange={(value) => set("totalValue", value)}
                      required
                    />
                  )}
                  {editing && (
                    <p
                      id="manual-amount-help"
                      className="flex items-start gap-1.5 text-xs text-muted-foreground"
                    >
                      <Info
                        aria-hidden="true"
                        className="mt-px size-3.5 shrink-0 text-brand"
                      />
                      {values.valueBasis === "unit_price"
                        ? "Informe o preço de uma cota ou ação. Calculamos o total pela quantidade."
                        : "Informe o saldo total desse investimento no extrato."}
                    </p>
                  )}
                </div>
                {!editing && currencyField}
                <div
                  className={
                    editing ? "min-w-0" : "col-span-2 min-w-0 sm:col-span-1"
                  }
                >
                  <DatePickerField
                    id="manual-position-date"
                    label="Data desse valor"
                    value={values.positionDate}
                    onChange={(value) => set("positionDate", value)}
                    required
                  />
                </div>
              </div>
              {!editing && values.currency !== "BRL" && (
                <p className="text-xs text-muted-foreground">
                  Para incluir no total em reais, informe a conversão em Editar.
                </p>
              )}
              {unitTotal && (
                <p className="text-sm font-medium" role="status">
                  Total calculado (aprox.): {unitTotal}
                </p>
              )}
              {editing && (
                <details
                  className="group rounded-lg border"
                  open={
                    editing.valueBasis === "unit_price" ||
                    (editing.currency != null && editing.currency !== "BRL") ||
                    editing.quantity !== "1"
                  }
                  onInvalidCapture={(event) => {
                    event.currentTarget.open = true;
                  }}
                >
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                    <span>
                      <span className="block">Mais detalhes</span>
                      <span className="block text-xs font-normal text-muted-foreground">
                        Moeda, quantidade, preço por unidade e classificação
                      </span>
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className="size-4 shrink-0 group-open:rotate-180"
                    />
                  </summary>
                  <div className="min-w-0 space-y-4 border-t p-3">
                    <div className="grid min-w-0 gap-4 sm:grid-cols-3">
                      {currencyField}
                      <Field
                        id="manual-quantity"
                        label="Quantidade"
                        type="number"
                        step="any"
                        value={values.quantity}
                        onChange={(value) => set("quantity", value)}
                        required
                      />
                      <div className="min-w-0 space-y-2">
                        <Label htmlFor="manual-value-basis">
                          Forma de informar o valor
                        </Label>
                        <Select
                          value={values.valueBasis}
                          onValueChange={(value: FormValues["valueBasis"]) =>
                            set("valueBasis", value)
                          }
                        >
                          <SelectTrigger id="manual-value-basis">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="total_value">
                              Valor total
                            </SelectItem>
                            <SelectItem value="unit_price">
                              Preço por unidade
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    {values.currency !== "BRL" && (
                      <div className="space-y-3 rounded-lg border p-4">
                        <p className="text-xs text-muted-foreground">
                          Não consultamos cotações. Se quiser informar o
                          equivalente em reais, inclua a data da conversão.
                        </p>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <AmountField
                            id="manual-converted-value"
                            label="Valor convertido para BRL (opcional)"
                            prefix="R$ "
                            value={values.convertedValueBrl}
                            onChange={(value) =>
                              set("convertedValueBrl", value)
                            }
                          />
                          <DatePickerField
                            id="manual-conversion-date"
                            label="Data da conversão"
                            value={values.conversionDate}
                            onChange={(value) => set("conversionDate", value)}
                          />
                        </div>
                      </div>
                    )}
                    <div className="grid min-w-0 gap-4 border-t pt-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="manual-sub-class">Subclasse</Label>
                        <AssetSubclassInput
                          id="manual-sub-class"
                          name="subClass"
                          assetClass={values.assetClass}
                          value={values.subClass}
                          onChange={(value) => set("subClass", value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="manual-geography">Geografia</Label>
                        <Select
                          value={values.geography}
                          onValueChange={(value) => set("geography", value)}
                        >
                          <SelectTrigger id="manual-geography">
                            <SelectValue placeholder="Não informado" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__not_informed__">
                              Não informado
                            </SelectItem>
                            {portfolioAssetGeographyOptions.map((geography) => (
                              <SelectItem key={geography} value={geography}>
                                {portfolioAssetGeographyLabels[geography]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground">
                          {portfolioAssetGeographyHelpText}
                        </p>
                      </div>
                      <Field
                        id="manual-ticker"
                        label="Ticker ou código (opcional)"
                        placeholder="Ex.: VOO"
                        value={values.assetCode}
                        onChange={(value) => set("assetCode", value)}
                      />
                      <Field
                        id="manual-institution"
                        label="Instituição (opcional)"
                        value={values.institution}
                        onChange={(value) => set("institution", value)}
                      />
                    </div>
                  </div>
                </details>
              )}
            </div>
            <DialogFooter className="border-t px-6 py-4 sm:px-8">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="bg-brand text-brand-foreground hover:bg-brand/90"
              >
                {saving ? "Salvando…" : "Salvar posição"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmActionDialog
        open={positionToRemove !== null}
        onOpenChange={() => setPositionToRemove(null)}
        hideTrigger
        title={
          positionToRemove
            ? `Remover ${positionToRemove.product}?`
            : "Remover posição?"
        }
        description="A posição manual será removida da carteira. Essa ação não altera outras posições."
        confirmLabel="Remover posição"
        loading={removingId !== null}
        onConfirm={() => void remove(positionToRemove!)}
      />
    </>
  );
}
