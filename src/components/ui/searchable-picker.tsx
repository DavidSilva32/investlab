"use client";

import { useId, useRef, useState } from "react";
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

export type SearchablePickerOption = {
  value: string;
  label: string;
  group?: string;
  keywords?: readonly string[];
};
export function normalizePickerSearch(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

export function SearchablePicker({
  id,
  label,
  name,
  options,
  value,
  onValueChange,
  placeholder = "Selecione uma opção",
  searchLabel = "Buscar opções",
  emptyMessage = "Nenhuma opção encontrada.",
  errorMessage = null,
  required = false,
  disabled = false,
}: {
  id?: string;
  label: string;
  name?: string;
  options: readonly SearchablePickerOption[];
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  searchLabel?: string;
  emptyMessage?: string;
  errorMessage?: string | null;
  required?: boolean;
  disabled?: boolean;
}) {
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const [open, setOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const selected = options.find((option) => option.value === value);
  const groups = new Map<string | undefined, SearchablePickerOption[]>();
  for (const option of options) {
    const group = groups.get(option.group);
    if (group) group.push(option);
    else groups.set(option.group, [option]);
  }
  const renderOption = (option: SearchablePickerOption) => (
    <CommandItem
      key={option.value}
      value={option.value}
      keywords={[option.label, ...(option.keywords ?? [])]}
      className="min-h-11 wrap-anywhere"
      onSelect={() => {
        onValueChange(option.value);
        setOpen(false);
      }}
    >
      <Check
        aria-hidden="true"
        className={cn(
          "size-4 shrink-0",
          value === option.value ? "opacity-100" : "opacity-0",
        )}
      />
      <span className="min-w-0">{option.label}</span>
    </CommandItem>
  );

  return (
    <>
      {name && (
        <input type="hidden" name={name} value={value} disabled={disabled} />
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={triggerId}
            type="button"
            role="combobox"
            aria-label={label}
            aria-expanded={open}
            aria-invalid={Boolean(errorMessage)}
            aria-describedby={errorMessage ? `${triggerId}-error` : undefined}
            aria-required={required}
            disabled={disabled}
            variant="outline"
            className="min-h-11 w-full min-w-0 justify-between font-normal"
          >
            <span
              className={cn(
                "min-w-0 truncate",
                !selected && "text-muted-foreground",
              )}
            >
              {selected?.label ?? placeholder}
            </span>
            <ChevronsUpDown
              aria-hidden="true"
              className="size-4 shrink-0 opacity-50"
            />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          aria-label={label}
          align="start"
          collisionPadding={8}
          className="flex max-h-[min(24rem,var(--radix-popover-content-available-height))] w-[var(--radix-popover-trigger-width)] max-w-[var(--radix-popover-content-available-width)] flex-col overflow-hidden p-0"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            searchRef.current?.focus();
          }}
        >
          <Command
            label={searchLabel}
            className="h-auto min-h-0"
            filter={(value, search, keywords) =>
              (keywords ?? [value]).some((keyword) =>
                normalizePickerSearch(keyword).includes(
                  normalizePickerSearch(search),
                ),
              )
                ? 1
                : 0
            }
          >
            <CommandInput
              ref={searchRef}
              className="h-11 text-base sm:text-sm"
              placeholder={searchLabel}
              aria-label={searchLabel}
            />
            <CommandList
              label="Opções disponíveis"
              className="min-h-0 flex-1 overscroll-contain"
            >
              <CommandEmpty>{emptyMessage}</CommandEmpty>
              {[...groups].map(([heading, items]) =>
                heading ? (
                  <CommandGroup key={heading} heading={heading}>
                    {items.map(renderOption)}
                  </CommandGroup>
                ) : (
                  items.map(renderOption)
                ),
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {errorMessage && (
        <p
          id={`${triggerId}-error`}
          role="alert"
          className="mt-1 text-xs text-destructive"
        >
          {errorMessage}
        </p>
      )}
    </>
  );
}
