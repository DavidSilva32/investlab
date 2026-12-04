"use client";

import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  PortfolioTableFilterBuilder,
  type PortfolioTableFilter,
  type PortfolioTableFilterOption,
} from "@/components/portfolio-table-filter-builder";

type PortfolioTableColumnBase<Row> = {
  id: string;
  label: string;
  header?: ReactNode;
  className?: string;
  stackedCellClassName?: string;
  stackedLabel?: string;
  width: string;
  searchValue?: (row: Row) => string | number | null;
  filterOptions?: PortfolioTableFilterOption[];
  filterType?: "date" | "currency";
  filterable?: boolean;
  render: (row: Row) => ReactNode;
};

export type PortfolioTableColumn<Row> = PortfolioTableColumnBase<Row> &
  (
    | {
        sortable: false;
        value?: (row: Row) => string | number | null;
      }
    | {
        sortable?: true;
        value: (row: Row) => string | number | null;
      }
  );

function isSortableColumn<Row>(
  column: PortfolioTableColumn<Row>,
): column is PortfolioTableColumn<Row> & {
  sortable?: true;
  value: (row: Row) => string | number | null;
} {
  return column.sortable !== false;
}

type Sort = { id: string; direction: "asc" | "desc" };

type PortfolioTableProps<Row extends { id: string }> = {
  columns: PortfolioTableColumn<Row>[];
  rows: Row[];
  emptyMessage: string;
  initialSort: Sort;
  toolbar?: ReactNode;
  toolbarSummary?: string;
  stackOnMobile?: boolean;
};

const collator = new Intl.Collator("pt-BR", {
  numeric: true,
  sensitivity: "base",
});
const PAGE_SIZES = [10, 25, 50] as const;
const DEFAULT_PAGE_SIZE = PAGE_SIZES[0];

export function PortfolioTable<Row extends { id: string }>({
  columns,
  rows,
  emptyMessage,
  initialSort,
  toolbar,
  toolbarSummary,
  stackOnMobile = false,
}: PortfolioTableProps<Row>) {
  const pageSizeSelectId = `portfolio-table-page-size-${useId()}`;
  const [sort, setSort] = useState(initialSort);
  const [pagination, setPagination] = useState({ rows, page: 0 });
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [appliedFilters, setAppliedFilters] = useState<PortfolioTableFilter[]>(
    [],
  );
  if (pagination.rows !== rows) setPagination({ rows, page: 0 });
  const page = pagination.rows === rows ? pagination.page : 0;
  const sortableColumns = columns.filter(isSortableColumn);
  const activeSortColumn =
    sortableColumns.find((item) => item.id === sort.id) ?? sortableColumns[0];
  const filterColumns = columns
    .filter((column) => isSortableColumn(column) && column.filterable !== false)
    .map((column) => ({
      id: column.id,
      label: column.label,
      options: column.filterOptions,
      filterType: column.filterType,
    }));
  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      return appliedFilters.every((filter) => {
        const column = columns.find((item) => item.id === filter.columnId);
        if (!column || !isSortableColumn(column)) return false;
        const rowValue = (column.searchValue ?? column.value)(row);
        if (rowValue === null) return false;
        if (column.filterOptions) return String(rowValue) === filter.value;
        if (column.filterType === "date")
          return String(rowValue) === filter.value;
        if (column.filterType === "currency") {
          const amount = Number(rowValue);
          const filterAmount = Number(filter.value);
          return (
            Number.isFinite(amount) &&
            Number.isFinite(filterAmount) &&
            Math.round(amount * 100) === Math.round(filterAmount * 100)
          );
        }
        const valueTerms = normalize(filter.value).split(/\s+/).filter(Boolean);
        const normalizedRowValue = normalize(String(rowValue));
        return valueTerms.every((term) => normalizedRowValue.includes(term));
      });
    });
  }, [appliedFilters, columns, rows]);
  const sortedRows = useMemo(() => {
    const sortColumn =
      columns.find(
        (column) => column.id === sort.id && isSortableColumn(column),
      ) ?? columns.find(isSortableColumn);
    const sortValue = sortColumn?.value;
    if (!sortValue) return [...filteredRows];
    return [...filteredRows].sort((left, right) => {
      const leftValue = sortValue(left);
      const rightValue = sortValue(right);
      if (leftValue === rightValue) return 0;
      if (leftValue === null) return 1;
      if (rightValue === null) return -1;
      const result =
        typeof leftValue === "number" && typeof rightValue === "number"
          ? leftValue - rightValue
          : collator.compare(String(leftValue), String(rightValue));
      return sort.direction === "asc" ? result : -result;
    });
  }, [columns, filteredRows, sort]);

  const clearFilters = () => {
    setAppliedFilters([]);
    setPagination({ rows, page: 0 });
  };

  const toggleSort = (id: string) => {
    setPagination({ rows, page: 0 });
    setSort((current) =>
      current.id === id
        ? { id, direction: current.direction === "asc" ? "desc" : "asc" }
        : { id, direction: "asc" },
    );
  };

  if (!rows.length) {
    return (
      <div className="min-w-0">
        {toolbar ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-5">
            <p className="text-sm text-muted-foreground">
              {toolbarSummary ?? "Nenhum registro"}
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {toolbar}
            </div>
          </div>
        ) : null}
        <p className="p-12 text-center text-sm text-muted-foreground">
          {emptyMessage}
        </p>
      </div>
    );
  }

  const pageCount = Math.ceil(sortedRows.length / pageSize);
  const hasActiveFilters = appliedFilters.length > 0;
  const filterControls = (
    <PortfolioTableFilterBuilder
      columns={filterColumns}
      activeFilters={appliedFilters}
      onApply={(filters) => {
        setAppliedFilters(filters);
        setPagination({ rows, page: 0 });
      }}
      onClear={clearFilters}
    />
  );

  if (sortedRows.length === 0 && hasActiveFilters) {
    return (
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
          {filterControls}
          {toolbar ? (
            <div className="flex items-center gap-2">{toolbar}</div>
          ) : null}
        </div>
        <div className="space-y-2 p-8 text-center">
          <p className="text-sm text-muted-foreground">
            Nenhum resultado encontrado.
          </p>
        </div>
      </div>
    );
  }
  const currentPage = Math.min(page, pageCount - 1);
  const pageRows = sortedRows.slice(
    currentPage * pageSize,
    (currentPage + 1) * pageSize,
  );
  const firstRow = currentPage * pageSize + 1;
  const lastRow = Math.min((currentPage + 1) * pageSize, sortedRows.length);

  return (
    <div className="min-w-0">
      {toolbar ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
          <p className="text-sm text-muted-foreground">
            {hasActiveFilters
              ? `${sortedRows.length} de ${rows.length} ${rows.length === 1 ? "registro" : "registros"}`
              : (toolbarSummary ??
                `${rows.length} ${rows.length === 1 ? "registro" : "registros"}`)}
          </p>
          <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
            {filterControls}
            {toolbar}
          </div>
        </div>
      ) : null}
      {!toolbar ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
          <p className="text-sm text-muted-foreground">
            {hasActiveFilters
              ? `${sortedRows.length} de ${rows.length} registros`
              : `${rows.length} registros`}
          </p>
          {filterControls}
        </div>
      ) : null}
      {stackOnMobile && activeSortColumn ? (
        <div className="flex items-center gap-2 px-3 py-2 md:hidden">
          <Select
            value={activeSortColumn.id}
            onValueChange={(id) => toggleSort(id)}
          >
            <SelectTrigger
              aria-label="Ordenar por"
              className="h-9 min-w-0 flex-1"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sortableColumns.map((column) => (
                <SelectItem key={column.id} value={column.id}>
                  {column.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => toggleSort(activeSortColumn.id)}
            aria-label={
              sort.direction === "asc"
                ? "Mudar para ordem decrescente"
                : "Mudar para ordem crescente"
            }
          >
            {sort.direction === "asc" ? (
              <ArrowUp aria-hidden="true" />
            ) : (
              <ArrowDown aria-hidden="true" />
            )}
          </Button>
        </div>
      ) : null}
      <Table
        role={stackOnMobile ? "table" : undefined}
        className={cn(
          "min-w-262.5 table-fixed",
          stackOnMobile && "block min-w-0 md:table md:min-w-262.5",
        )}
      >
        <colgroup
          className={stackOnMobile ? "hidden md:table-column-group" : undefined}
        >
          {columns.map((column) => (
            <col key={column.id} style={{ width: column.width }} />
          ))}
        </colgroup>
        <TableHeader
          role={stackOnMobile ? "rowgroup" : undefined}
          className={stackOnMobile ? "block md:table-header-group" : undefined}
        >
          <TableRow
            role={stackOnMobile ? "row" : undefined}
            className={stackOnMobile ? "block md:table-row" : undefined}
          >
            {columns.map((column) => {
              const active = activeSortColumn?.id === column.id;
              const Icon = active
                ? sort.direction === "asc"
                  ? ArrowUp
                  : ArrowDown
                : ArrowUpDown;
              if (column.sortable === false) {
                return (
                  <TableHead
                    key={column.id}
                    role={stackOnMobile ? "columnheader" : undefined}
                    className={cn(
                      column.className,
                      "px-3",
                      stackOnMobile &&
                        (column.header
                          ? "flex h-auto items-center py-2.5 md:table-cell md:h-11 md:py-0"
                          : "hidden md:table-cell"),
                    )}
                  >
                    {stackOnMobile && column.header ? (
                      <span className="sr-only">Seleção de lançamentos</span>
                    ) : null}
                    {column.header ? (
                      <div
                        className={
                          stackOnMobile
                            ? "flex items-center gap-2 md:block"
                            : undefined
                        }
                      >
                        {column.header}
                        {stackOnMobile ? (
                          <span className="text-xs text-muted-foreground md:hidden">
                            Selecionar todos
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <span
                        className={cn(
                          "block py-1 font-normal",
                          column.className?.includes("text-right") &&
                            "text-right",
                        )}
                      >
                        {column.label}
                      </span>
                    )}
                  </TableHead>
                );
              }
              return (
                <TableHead
                  key={column.id}
                  role={stackOnMobile ? "columnheader" : undefined}
                  className={cn(
                    column.className,
                    "px-3",
                    stackOnMobile && "hidden md:table-cell",
                  )}
                  aria-sort={
                    active
                      ? sort.direction === "asc"
                        ? "ascending"
                        : "descending"
                      : undefined
                  }
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => toggleSort(column.id)}
                    className={cn(
                      "h-auto rounded-sm px-0 py-1 text-left font-normal hover:bg-transparent hover:text-foreground focus-visible:ring-1",
                      column.className?.includes("text-right") && "ml-auto",
                    )}
                  >
                    {column.label}
                    <Icon className="size-3.5" aria-hidden="true" />
                  </Button>
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>
        <TableBody
          role={stackOnMobile ? "rowgroup" : undefined}
          className={stackOnMobile ? "block md:table-row-group" : undefined}
        >
          {pageRows.map((row) => (
            <TableRow
              key={row.id}
              role={stackOnMobile ? "row" : undefined}
              className={
                stackOnMobile
                  ? "grid min-w-0 grid-cols-2 items-start gap-x-3 gap-y-2 px-3 py-3 md:table-row md:p-0"
                  : undefined
              }
            >
              {columns.map((column) => (
                <TableCell
                  key={column.id}
                  role={stackOnMobile ? "cell" : undefined}
                  className={cn(
                    column.className,
                    "px-3",
                    stackOnMobile &&
                      "block min-w-0 p-0 wrap-anywhere md:table-cell md:wrap-normal md:px-3 md:py-3",
                    stackOnMobile && column.stackedCellClassName,
                  )}
                >
                  {stackOnMobile && column.stackedLabel ? (
                    <span className="block text-xs text-muted-foreground md:hidden">
                      {column.stackedLabel}{" "}
                    </span>
                  ) : null}
                  {column.render(row)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
        <TableFooter
          role={stackOnMobile ? "rowgroup" : undefined}
          className={stackOnMobile ? "block md:table-footer-group" : undefined}
        >
          <TableRow
            role={stackOnMobile ? "row" : undefined}
            className={stackOnMobile ? "block md:table-row" : undefined}
          >
            <TableCell
              colSpan={columns.length}
              role={stackOnMobile ? "cell" : undefined}
              className={cn(
                "px-3 py-3",
                stackOnMobile && "block md:table-cell",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p aria-live="polite" className="text-sm text-muted-foreground">
                  Mostrando {firstRow}–{lastRow} de {sortedRows.length}
                </p>
                <div
                  className={cn(
                    "flex flex-wrap items-center justify-end gap-3",
                    stackOnMobile && "w-full justify-start sm:w-auto",
                  )}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      htmlFor={pageSizeSelectId}
                      className="whitespace-nowrap text-sm text-muted-foreground"
                    >
                      Registros por página
                    </label>
                    <Select
                      value={String(pageSize)}
                      onValueChange={(value) => {
                        setPageSize(Number(value));
                        setPagination({ rows, page: 0 });
                      }}
                    >
                      <SelectTrigger
                        id={pageSizeSelectId}
                        aria-label="Registros por página"
                        className="h-8 w-[4.5rem]"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PAGE_SIZES.map((size) => (
                          <SelectItem key={size} value={String(size)}>
                            {size}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="Página anterior"
                      onClick={() =>
                        setPagination({ rows, page: currentPage - 1 })
                      }
                      disabled={currentPage === 0}
                    >
                      <ChevronLeft aria-hidden="true" className="size-4" />
                      <span
                        className={
                          stackOnMobile ? "hidden sm:inline" : undefined
                        }
                      >
                        Anterior
                      </span>
                    </Button>
                    <span className="min-w-16 text-center text-sm tabular-nums text-muted-foreground">
                      Página {currentPage + 1} de {pageCount}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="Próxima página"
                      onClick={() =>
                        setPagination({ rows, page: currentPage + 1 })
                      }
                      disabled={currentPage >= pageCount - 1}
                    >
                      <span
                        className={
                          stackOnMobile ? "hidden sm:inline" : undefined
                        }
                      >
                        Próxima
                      </span>
                      <ChevronRight aria-hidden="true" className="size-4" />
                    </Button>
                  </div>
                </div>
              </div>
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
}

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}
