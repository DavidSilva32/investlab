"use client";

import { skipToken, useQuery } from "@tanstack/react-query";
import { ArrowRight, ChevronDown, Search } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiRequest } from "@/lib/api-client";
import {
  financialEntrySearchPath,
  type FinancialEntrySearchFilters,
  type FinancialEntrySearchResponse,
  type FinancialEntrySearchResult,
} from "@/lib/financial-entry-search";
import { queryKeys } from "@/lib/query-keys";
import { formatCurrency } from "@/lib/utils";

const allCategories = "all-categories";

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: "UTC",
});
const dateLabel = (date: string) =>
  dateFormatter.format(new Date(`${date}T00:00:00Z`));

export function FinancialEntrySearch({
  categories,
  onSelect,
  onFocusResult,
}: {
  categories: { id: string; name: string }[];
  onSelect: (entry: FinancialEntrySearchResult) => void;
  onFocusResult: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [amountInvalid, setAmountInvalid] = useState(false);
  const [submitted, setSubmitted] =
    useState<FinancialEntrySearchFilters | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const shouldFocusResult = useRef(false);
  const query = useQuery({
    queryKey: [...queryKeys.finances.all, "entry-search", submitted],
    queryFn:
      open && submitted
        ? () =>
            apiRequest<FinancialEntrySearchResponse>(
              financialEntrySearchPath,
              { method: "POST", body: JSON.stringify(submitted) },
              "Não foi possível buscar os lançamentos.",
            )
        : skipToken,
    gcTime: 0,
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const rawAmount = amount.trim();
    const parsedAmount = rawAmount.match(
      /^(?:R\$\s*)?(\d{1,12}|\d{1,3}(?:\.\d{3}){1,3})(?:,(\d{1,2}))?$/,
    );
    if (rawAmount && !parsedAmount) {
      setAmountInvalid(true);
      amountRef.current?.focus();
      return;
    }
    setAmountInvalid(false);
    const integer = parsedAmount?.[1].replaceAll(".", "");
    const fraction = parsedAmount?.[2] ?? "";
    const parameters = {
      term: term.trim(),
      categoryId: category || undefined,
      amount: integer ? `${integer}.${fraction.padEnd(2, "0")}` : undefined,
      page: 1,
    };
    if (submitted && JSON.stringify(parameters) === JSON.stringify(submitted)) {
      void query.refetch();
      return;
    }
    setSubmitted(parameters);
  }

  function clearFilters() {
    setCategory("");
    setAmount("");
    setAmountInvalid(false);
    setSubmitted((existing) =>
      existing ? { term: existing.term, page: 1 } : null,
    );
  }

  function showEntry(result: FinancialEntrySearchResult) {
    shouldFocusResult.current = true;
    setOpen(false);
    onSelect(result);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label="Buscar lançamento"
          className="min-h-11 shrink-0"
        >
          <Search aria-hidden="true" className="size-4" />
          Buscar
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto sm:max-w-xl"
        onCloseAutoFocus={(event) => {
          if (!shouldFocusResult.current) return;
          event.preventDefault();
          shouldFocusResult.current = false;
          onFocusResult();
        }}
      >
        <DialogHeader>
          <DialogTitle>Buscar lançamento</DialogTitle>
          <DialogDescription>Neste mês e nos 11 anteriores.</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={submit}>
          <div className="space-y-1.5">
            <Label htmlFor="financial-search-term">Descrição</Label>
            <div className="flex flex-wrap gap-2">
              <Input
                id="financial-search-term"
                value={term}
                onChange={(event) => setTerm(event.target.value)}
                placeholder="Ex.: mercado"
                className="min-h-11 min-w-36 flex-1"
                minLength={2}
                maxLength={120}
                required
              />
              <Button
                type="submit"
                className="min-h-11"
                disabled={term.trim().length < 2 || !/[\p{L}\p{N}]/u.test(term)}
              >
                Buscar
              </Button>
            </div>
          </div>
          <Collapsible className="rounded-lg border">
            <CollapsibleTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                className="group min-h-11 w-full justify-between px-3"
              >
                Filtros
                <ChevronDown
                  aria-hidden="true"
                  className="transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none"
                />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="grid gap-3 px-3 pb-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="financial-search-category">Categoria</Label>
                <Select
                  value={category || allCategories}
                  onValueChange={(value) =>
                    setCategory(value === allCategories ? "" : value)
                  }
                >
                  <SelectTrigger
                    id="financial-search-category"
                    className="min-h-11"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={allCategories}>Todas</SelectItem>
                    {categories.map(({ id, name }) => (
                      <SelectItem key={id} value={id}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="financial-search-amount">
                  Valor exato (R$)
                </Label>
                <Input
                  id="financial-search-amount"
                  className="min-h-11"
                  ref={amountRef}
                  value={amount}
                  inputMode="decimal"
                  onChange={(event) => {
                    setAmount(event.target.value);
                    setAmountInvalid(false);
                  }}
                  aria-invalid={amountInvalid}
                  aria-describedby={
                    amountInvalid ? "financial-search-amount-error" : undefined
                  }
                  placeholder="Ex.: 49,90"
                />
                {amountInvalid && (
                  <p
                    id="financial-search-amount-error"
                    role="alert"
                    className="text-xs text-destructive"
                  >
                    Digite um valor como 49,90.
                  </p>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                className="min-h-11 justify-self-start"
                onClick={clearFilters}
                disabled={
                  !category &&
                  !amount &&
                  !submitted?.categoryId &&
                  !submitted?.amount
                }
              >
                Limpar filtros
              </Button>
            </CollapsibleContent>
          </Collapsible>
        </form>
        {submitted && (
          <div className="space-y-2" aria-label="Resultados da busca">
            {query.isFetching ? (
              <p role="status" className="text-sm text-muted-foreground">
                Buscando lançamentos…
              </p>
            ) : query.isError ? (
              <div className="space-y-2">
                <p role="alert" className="text-sm text-destructive">
                  Não foi possível buscar os lançamentos.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => void query.refetch()}
                >
                  Tentar novamente
                </Button>
              </div>
            ) : (
              query.data && (
                <>
                  <p role="status" className="text-xs text-muted-foreground">
                    {dateLabel(query.data.start)} a {dateLabel(query.data.end)}
                    {query.data.matches.length
                      ? ""
                      : " · Nenhum lançamento encontrado."}
                  </p>
                  <ul className="divide-y">
                    {query.data.matches.map((entry) => (
                      <li key={entry.id}>
                        <button
                          type="button"
                          className="flex min-h-12 w-full items-center gap-2 rounded-md p-2 text-left text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
                          onClick={() => showEntry(entry)}
                        >
                          <span className="min-w-0 flex-1 break-words">
                            <span className="block font-medium">
                              {entry.description}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {dateLabel(entry.date)} · {entry.category}
                              {entry.basis === "expected" ? " · Previsto" : ""}
                            </span>
                          </span>
                          <span className="shrink-0 tabular-nums">
                            {entry.amount === null
                              ? "Sem valor"
                              : formatCurrency(Number(entry.amount))}
                          </span>
                          <ArrowRight
                            aria-hidden="true"
                            className="size-4 shrink-0"
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                  {(submitted.page > 1 || query.data.hasMore) && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-11"
                        disabled={submitted.page === 1}
                        onClick={() =>
                          setSubmitted({
                            ...submitted,
                            page: submitted.page - 1,
                          })
                        }
                      >
                        Anterior
                      </Button>
                      <span className="text-xs text-muted-foreground">
                        Página {submitted.page}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-11"
                        disabled={!query.data.hasMore}
                        onClick={() =>
                          setSubmitted({
                            ...submitted,
                            page: submitted.page + 1,
                          })
                        }
                      >
                        Próxima
                      </Button>
                    </div>
                  )}
                </>
              )
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
