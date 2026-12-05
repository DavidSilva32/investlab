// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRecentTickerStore,
  emptyRecentTickers,
} from "@/app/(private)/analyses/_components/recent-tickers";

const prefix = "investlab:analyses:recent-tickers";
const key = prefix + ":account-a";
const petrobras = { ticker: "PETR4", name: "Petrobras" };
const vale = { ticker: "VALE3", name: "Vale" };

beforeEach(() => window.localStorage.clear());

describe("account-specific recent tickers", () => {
  it("does not access storage without a resolved account", () => {
    const get = vi.spyOn(Storage.prototype, "getItem");
    const set = vi.spyOn(Storage.prototype, "setItem");
    const store = createRecentTickerStore();
    const refresh = vi.fn();
    const dispose = store.subscribe(refresh);
    expect(store.getSnapshot()).toBe(emptyRecentTickers);
    store.save(petrobras);
    window.dispatchEvent(new StorageEvent("storage", { key }));
    expect(refresh).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    dispose();
    get.mockRestore();
    set.mockRestore();
  });

  it("ignores the legacy key, stores separately, and restores only the same account after reload", () => {
    window.localStorage.setItem(prefix, JSON.stringify([vale]));
    const first = createRecentTickerStore("account-a");
    const second = createRecentTickerStore("account-b");
    expect(first.getSnapshot()).toBe(emptyRecentTickers);
    expect(second.getSnapshot()).toBe(emptyRecentTickers);
    first.save(petrobras);
    second.save(vale);
    expect(first.getSnapshot()).toEqual([petrobras]);
    expect(second.getSnapshot()).toEqual([vale]);
    expect(createRecentTickerStore("account-a").getSnapshot()).toEqual([
      petrobras,
    ]);
    expect(window.localStorage.getItem(prefix)).toBe(JSON.stringify([vale]));
  });

  it("validates browser data, handles invalid JSON, and keeps a stable snapshot", () => {
    const store = createRecentTickerStore("account-a");
    window.localStorage.setItem(
      key,
      JSON.stringify([
        null,
        14,
        {},
        { ticker: 17 },
        { ticker: "p1" },
        { ticker: "BBAS3" },
        { ticker: "BBAS3", name: 17 },
        petrobras,
      ]),
    );
    const snapshot = store.getSnapshot();
    expect(snapshot).toEqual([petrobras]);
    expect(store.getSnapshot()).toBe(snapshot);
    window.localStorage.setItem(key, "[");
    expect(store.getSnapshot()).toBe(emptyRecentTickers);
    window.localStorage.setItem(key, "null");
    expect(store.getSnapshot()).toBe(emptyRecentTickers);
    window.localStorage.removeItem(key);
    expect(store.getSnapshot()).toBe(emptyRecentTickers);
  });

  it("refreshes only the matching key or a clear and removes both listeners on dispose", () => {
    const store = createRecentTickerStore("account-a");
    const listener = vi.fn();
    const dispose = store.subscribe(listener);
    window.dispatchEvent(
      new StorageEvent("storage", { key: prefix + ":account-b" }),
    );
    createRecentTickerStore("account-b").save(vale);
    expect(listener).not.toHaveBeenCalled();

    window.dispatchEvent(new StorageEvent("storage", { key }));
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    store.save(petrobras);
    expect(listener).toHaveBeenCalledTimes(3);
    dispose();
    window.dispatchEvent(new StorageEvent("storage", { key }));
    store.save(vale);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("never crashes from blocked reads or writes, even during a storage event", () => {
    const store = createRecentTickerStore("account-a");
    const get = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(() => {
        throw new Error("Storage blocked");
      });
    const listener = vi.fn(() =>
      expect(store.getSnapshot()).toBe(emptyRecentTickers),
    );
    const dispose = store.subscribe(listener);
    expect(store.getSnapshot()).toBe(emptyRecentTickers);
    expect(() => store.save(petrobras)).not.toThrow();
    window.dispatchEvent(new StorageEvent("storage", { key }));
    expect(listener).toHaveBeenCalledOnce();
    dispose();
    get.mockRestore();

    const set = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("No storage capacity");
      });
    expect(() => store.save(petrobras)).not.toThrow();
    expect(store.getSnapshot()).toBe(emptyRecentTickers);
    set.mockRestore();
  });
});
