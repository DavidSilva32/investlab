"use client";

import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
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
  renderHeader?: (visibleRows: readonly Row[]) => ReactNode;
  mobileHeaderLabel?: string;
  className?: string;
  mobileRole?: "primary" | "secondary" | "value" | "selection";
  mobileRender?: (row: Row, expanded: boolean) => ReactNode;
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
  preservePageOnRowsChange?: boolean;
  initialSort: Sort;
  toolbar?: ReactNode | ((visibleRows: readonly Row[]) => ReactNode);
  toolbarSummary?: string;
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
  preservePageOnRowsChange = false,
  initialSort,
  toolbar: configuredToolbar,
  toolbarSummary,
}: PortfolioTableProps<Row>) {
  const pageSizeSelectId = `portfolio-table-page-size-${useId()}`;
  const [sort, setSort] = useState(initialSort);
  const [pagination, setPagination] = useState({ rows, page: 0 });
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [appliedFilters, setAppliedFilters] = useState<PortfolioTableFilter[]>(
    [],
  );
  const rowsChanged = pagination.rows !== rows;
  if (rowsChanged && !preservePageOnRowsChange) {
    setPagination({ rows, page: 0 });
  }
  const page = rowsChanged && !preservePageOnRowsChange ? 0 : pagination.page;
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

  if (preservePageOnRowsChange) {
    const lastPage = Math.max(0, Math.ceil(sortedRows.length / pageSize) - 1);
    const nextPage = Math.min(page, lastPage);
    if (rowsChanged || nextPage !== page) {
      setPagination({ rows, page: nextPage });
    }
  }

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

  const pageCount = Math.ceil(sortedRows.length / pageSize);
  const currentPage = Math.min(page, Math.max(0, pageCount - 1));
  const pageRows = sortedRows.slice(
    currentPage * pageSize,
    (currentPage + 1) * pageSize,
  );
  const toolbar =
    typeof configuredToolbar === "function"
      ? configuredToolbar(pageRows)
      : configuredToolbar;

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
      {activeSortColumn ? (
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
        role="table"
        className="table-fixed block min-w-0 md:table md:min-w-262.5"
      >
        <colgroup className="hidden md:table-column-group">
          {columns.map((column) => (
            <col key={column.id} style={{ width: column.width }} />
          ))}
        </colgroup>
        <TableHeader role="rowgroup" className="block md:table-header-group">
          <TableRow role="row" className="block md:table-row">
            {columns.map((column) => {
              const active = activeSortColumn?.id === column.id;
              const Icon = active
                ? sort.direction === "asc"
                  ? ArrowUp
                  : ArrowDown
                : ArrowUpDown;
              if (column.sortable === false) {
                const header = column.renderHeader?.(pageRows) ?? column.header;
                return (
                  <TableHead
                    key={column.id}
                    role="columnheader"
                    className={cn(
                      column.className,
                      "px-3",
                      header
                        ? "flex h-auto items-center py-2.5 md:table-cell md:h-11 md:py-0"
                        : "hidden md:table-cell",
                    )}
                  >
                    {header ? (
                      <div className="flex items-center gap-2 md:block">
                        {header}
                        <span className="text-xs text-muted-foreground md:hidden">
                          {column.mobileHeaderLabel ?? "Selecionar todos"}
                        </span>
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
                  role="columnheader"
                  className={cn(
                    column.className,
                    "px-3",
                    "hidden md:table-cell",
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
            <TableHead role="columnheader" className="sr-only md:hidden">
              Detalhes
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody role="rowgroup" className="block md:table-row-group">
          {pageRows.map((row) => (
            <PortfolioTableBodyRow key={row.id} row={row} columns={columns} />
          ))}
        </TableBody>
        <TableFooter role="rowgroup" className="block md:table-footer-group">
          <TableRow role="row" className="block md:table-row">
            <TableCell
              colSpan={columns.length}
              role="cell"
              className={cn("px-3 py-3", "block md:table-cell")}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p aria-live="polite" className="text-sm text-muted-foreground">
                  Mostrando {firstRow}–{lastRow} de {sortedRows.length}
                </p>
                <div
                  className={cn(
                    "flex flex-wrap items-center justify-end gap-3",
                    "w-full justify-start sm:w-auto",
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
                      <span className="hidden sm:inline">Anterior</span>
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
                      <span className="hidden sm:inline">Próxima</span>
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

const compactColumnClasses = {
  primary: "col-start-2 row-start-1 min-w-0 self-start max-md:font-medium",
  secondary:
    "col-start-2 col-span-2 row-start-2 min-w-0 max-md:text-xs max-md:text-muted-foreground",
  value:
    "col-start-3 row-start-1 max-md:max-w-29 max-md:text-right max-md:font-medium max-md:tabular-nums",
  selection: "col-start-1 row-start-1 self-center max-md:px-1",
};

function PortfolioTableBodyRow<Row extends { id: string }>({
  row,
  columns,
}: {
  row: Row;
  columns: PortfolioTableColumn<Row>[];
}) {
  const [expanded, setExpanded] = useState(false);
  const primary =
    columns.find((column) => column.mobileRole === "primary") ?? columns[0];
  const title = String(
    primary.searchValue?.(row) ?? primary.value?.(row) ?? row.id,
  );
  return (
    <TableRow
      role="row"
      data-compact={expanded ? "expanded" : "collapsed"}
      className="group/portfolio-row grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto_auto] items-start gap-x-1.5 gap-y-0.5 px-2 py-2 md:table-row md:p-0"
    >
      {columns.map((column) => {
        const mode = column === primary ? "primary" : column.mobileRole;
        const mobileContent = column.mobileRender?.(row, expanded);
        return (
          <TableCell
            key={column.id}
            role="cell"
            className={cn(
              column.className,
              "min-w-0 max-md:p-0 max-md:whitespace-normal max-md:wrap-anywhere md:table-cell md:px-3",
              mode
                ? compactColumnClasses[mode]
                : cn(
                    "col-span-full max-md:border-t max-md:border-border/40 max-md:pt-1.5 max-md:text-left",
                    !expanded && "max-md:hidden",
                  ),
            )}
          >
            {expanded && !mode && column.label && (
              <span className="mr-2 text-xs text-muted-foreground md:hidden">
                {column.label}
              </span>
            )}
            {mobileContent !== undefined ? (
              <>
                <div className="hidden md:block">{column.render(row)}</div>
                <div
                  className={cn(
                    "md:hidden",
                    mode === "primary" && !expanded && "line-clamp-2",
                  )}
                >
                  {mobileContent}
                </div>
              </>
            ) : (
              <div
                className={cn(
                  mode === "primary" && !expanded && "max-md:line-clamp-2",
                  mode === "secondary" && !expanded && "max-md:line-clamp-1",
                )}
              >
                {column.render(row)}
              </div>
            )}
          </TableCell>
        );
      })}
      <TableCell
        role="cell"
        className="col-start-4 row-span-2 row-start-1 self-center p-0 md:hidden"
      >
        <Button
          type="button"
          aria-label={`${expanded ? "Ocultar detalhes" : "Ver detalhes"}: ${title}`}
          aria-expanded={expanded}
          title={expanded ? "Ocultar detalhes" : "Ver detalhes"}
          variant="ghost"
          size="icon"
          className="size-11"
          onClick={() => setExpanded((value) => !value)}
        >
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-4 transition-transform motion-reduce:transition-none",
              expanded && "rotate-180",
            )}
          />
        </Button>
      </TableCell>
    </TableRow>
  );
}

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}
