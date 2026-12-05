type TickerOption = { ticker: string; name: string; logoUrl?: string | null };

export const emptyRecentTickers: readonly TickerOption[] = [];
const recentTickerLimit = 5;

function parseRecentTickers(value: string | null): readonly TickerOption[] {
  if (!value) return emptyRecentTickers;
  try {
    const stored: unknown = JSON.parse(value);
    if (!Array.isArray(stored)) return emptyRecentTickers;
    return stored
      .filter(
        (item): item is TickerOption =>
          typeof item === "object" &&
          item !== null &&
          "ticker" in item &&
          typeof item.ticker === "string" &&
          /^[A-Z]{4}[0-9]{1,2}$/.test(item.ticker) &&
          "name" in item &&
          typeof item.name === "string",
      )
      .slice(0, recentTickerLimit);
  } catch {
    return emptyRecentTickers;
  }
}

export function createRecentTickerStore(scope?: string) {
  // The old shared key has no owner: never read or migrate it.
  const key = scope ? `investlab:analyses:recent-tickers:${scope}` : null;
  const updated = `${key}:updated`;
  let raw: string | null = null;
  let snapshot = emptyRecentTickers;

  function readCurrent() {
    if (!key) return emptyRecentTickers;
    const value = window.localStorage.getItem(key);
    if (value !== raw) {
      raw = value;
      snapshot = parseRecentTickers(value);
    }
    return snapshot;
  }

  return {
    getSnapshot() {
      try {
        return readCurrent();
      } catch {
        return emptyRecentTickers;
      }
    },
    save(option: TickerOption) {
      if (!key) return;
      try {
        const recent = [
          option,
          ...readCurrent().filter((item) => item.ticker !== option.ticker),
        ].slice(0, recentTickerLimit);
        const value = JSON.stringify(recent);
        window.localStorage.setItem(key, value);
        raw = value;
        snapshot = recent;
        window.dispatchEvent(new Event(updated));
      } catch {
        // The analysis remains usable if browser storage is unavailable.
      }
    },
    subscribe(onStoreChange: () => void) {
      if (!key) return () => undefined;
      const onStorage = (event: StorageEvent) => {
        if (event.key === key || event.key === null) onStoreChange();
      };
      window.addEventListener(updated, onStoreChange);
      window.addEventListener("storage", onStorage);
      return () => {
        window.removeEventListener(updated, onStoreChange);
        window.removeEventListener("storage", onStorage);
      };
    },
  };
}
