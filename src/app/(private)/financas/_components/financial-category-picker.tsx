"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useState } from "react";

type Category = { id: string; name: string };

function normalizeSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

const everydayOrder = [
  "alimentacao",
  "moradia",
  "transporte",
  "contas e servicos",
  "saude",
  "lazer",
  "educacao",
  "salario",
  "trabalho autonomo",
  "beneficios",
  "renda de aluguel",
];

const specialCategories = new Set([
  "transferencias enviadas",
  "transferencias recebidas",
  "investimentos",
  "resgates de investimentos",
  "proventos de investimentos",
  "impostos e taxas",
  "seguros",
]);

function entryCategoryGroups(categories: Category[]) {
  const common: { category: Category; rank: number }[] = [];
  const other: Category[] = [];
  const special: Category[] = [];
  for (const category of categories) {
    const name = normalizeSearch(category.name);
    const rank = everydayOrder.indexOf(name);
    if (rank >= 0) common.push({ category, rank });
    else if (specialCategories.has(name)) special.push(category);
    else other.push(category);
  }
  return [
    {
      heading: "Categorias do dia a dia",
      categories: common
        .sort((a, b) => a.rank - b.rank)
        .map(({ category }) => category),
    },
    { heading: "Outras categorias", categories: other },
    {
      heading: "Transferências, investimentos e casos especiais",
      categories: special,
    },
  ].filter((item) => item.categories.length > 0);
}

export function FinancialCategoryPicker({
  categories,
  id,
  errorMessage = null,
  value,
  onValueChange,
  label,
  placeholder = "Selecione uma categoria",
  disabled = false,
  required = false,
  groupForEntry = false,
}: {
  categories: Category[];
  id?: string;
  errorMessage?: string | null;
  value: string;
  onValueChange: (value: string) => void;
  label: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  groupForEntry?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = categories.find((category) => category.id === value);

  const renderCategory = (category: Category) => (
    <CommandItem
      key={category.id}
      value={category.name}
      onSelect={() => {
        onValueChange(category.id);
        setOpen(false);
      }}
    >
      <Check
        aria-hidden="true"
        className={cn(
          "size-4",
          value === category.id ? "opacity-100" : "opacity-0",
        )}
      />
      {category.name}
    </CommandItem>
  );

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            aria-invalid={Boolean(errorMessage)}
            aria-describedby={errorMessage ? `${id}-error` : undefined}
            variant="outline"
            role="combobox"
            aria-label={label}
            aria-expanded={open}
            aria-required={required}
            disabled={disabled}
            className="w-full justify-between font-normal"
          >
            <span
              className={cn("truncate", !selected && "text-muted-foreground")}
            >
              {selected?.name ?? placeholder}
            </span>
            <ChevronsUpDown
              aria-hidden="true"
              className="ml-2 size-4 shrink-0 opacity-50"
            />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[var(--radix-popover-trigger-width)] p-0"
        >
          <Command
            filter={(value, search) =>
              normalizeSearch(value).includes(normalizeSearch(search)) ? 1 : 0
            }
          >
            <CommandInput
              placeholder="Buscar categoria..."
              aria-label="Buscar categoria"
            />
            <CommandList>
              <CommandEmpty>Nenhuma categoria encontrada.</CommandEmpty>
              {groupForEntry
                ? entryCategoryGroups(categories).map(
                    ({ heading, categories }) => (
                      <CommandGroup key={heading} heading={heading}>
                        {categories.map(renderCategory)}
                      </CommandGroup>
                    ),
                  )
                : categories.map(renderCategory)}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {errorMessage && (
        <p
          id={`${id}-error`}
          role="alert"
          className="mt-1 text-xs text-destructive"
        >
          {errorMessage}
        </p>
      )}
    </>
  );
}
