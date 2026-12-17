"use client";

import {
  SearchablePicker,
  normalizePickerSearch,
} from "@/components/ui/searchable-picker";

type Category = { id: string; name: string };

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
    const name = normalizePickerSearch(category.name);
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
  const options = groupForEntry
    ? entryCategoryGroups(categories).flatMap(({ heading, categories }) =>
        categories.map(({ id, name }) => ({
          value: id,
          label: name,
          group: heading,
        })),
      )
    : categories.map(({ id, name }) => ({ value: id, label: name }));
  return (
    <SearchablePicker
      id={id}
      label={label}
      options={options}
      value={value}
      onValueChange={onValueChange}
      placeholder={placeholder}
      searchLabel="Buscar categoria"
      emptyMessage="Nenhuma categoria encontrada."
      errorMessage={errorMessage}
      disabled={disabled}
      required={required}
    />
  );
}
