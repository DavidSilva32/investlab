"use client";

import { WifiOff } from "lucide-react";
import { useSyncExternalStore } from "react";

function subscribe(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

function getSnapshot() {
  return navigator.onLine;
}

function getServerSnapshot() {
  return true;
}

export function NetworkConnectionNotice({
  withinDialog = false,
}: {
  withinDialog?: boolean;
}) {
  const isOnline = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={
        withinDialog
          ? "empty:absolute"
          : "pointer-events-none sticky top-0 z-40"
      }
    >
      {!isOnline && (
        <div className="flex items-center justify-center gap-2 border-y border-status-warning/35 bg-background px-3 py-2 text-sm font-medium text-foreground">
          <WifiOff
            aria-hidden="true"
            className="size-4 shrink-0 text-status-warning"
          />
          <span>Sem conexão com a internet</span>
        </div>
      )}
    </div>
  );
}
