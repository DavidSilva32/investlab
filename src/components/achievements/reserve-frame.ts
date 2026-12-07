import { cn } from "@/lib/utils";

export function reserveFrameProps(enabled: boolean, className?: string) {
  return {
    className: cn(
      className,
      enabled &&
        "ring-2 ring-amber-500/55 shadow-[0_0_1.25rem_-0.4rem] shadow-amber-400/45 dark:ring-amber-300/65",
    ),
    "data-reserve-frame": enabled ? "farol" : undefined,
  };
}
