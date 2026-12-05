// @vitest-environment happy-dom
/**
 * F4 (journey 32 pictures, 2026-12-05): the wallet a player checked or bought with was held in memory only, so after a
 * reload the shop card offered "1 · 2 · Buy" again to a wallet that had bought its two eggs, and the Pet page asked to
 * check the wallet again. The checked wallet's public address is now kept as a save and read back on the next visit;
 * nothing else about the wallet is stored.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const WHO = "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01";

vi.mock("@lingxi/chain", () => ({
  eggsHeldBy: async () => [3n, 4n],
  founderReadiness: async () => ({ bought: 2 }),
  buyFounderEggs: async () => ({ tx: "0x01", eggs: [] }),
  crownPet: async () => "0x01",
  founderNftBuyer: async () => null,
  founderNumbers: async () => ({}),
  readFounderSale: async () => null,
}));
vi.mock("./network", () => ({
  deployment: { founderEggs: "0x0000000000000000000000000000000000000001" },
  publicClient: {},
  walletAddress: async () => WHO,
}));
vi.mock("./chainHelpers", () => ({ connectWallet: async () => ({}), accountOf: () => ({ address: WHO }) }));
vi.mock("./chainRecords", () => ({ records: {}, store: () => {}, petKey: () => "" }));
vi.mock("./store", () => ({ useGame: { getState: () => ({ pets: [] }) } }));
vi.mock("./test1Lookup", () => ({ test1Lookup: async () => null }));
vi.mock("./live", () => ({ useLive: { getState: () => ({ recrown: () => {} }) } }));
// this tab plays the game, so its saves are written (saveRuntime refuses a tab that does not)
vi.mock("./saveRuntime", async () => {
  const { create } = await import("zustand");
  return {
    saveWrite: (k: string, v: string) => (localStorage.setItem(k, v), true),
    useSaveState: create(() => ({ role: "writer" })),
  };
});

beforeEach(() => localStorage.clear());
afterEach(() => vi.resetModules());

describe("the wallet the founder screens checked", () => {
  it("is still known after a reload, by its public address only (F4)", async () => {
    const first = await import("./founders");
    expect(first.useFounders.getState().wallet).toBeNull();
    await first.checkWallet();
    expect(first.useFounders.getState().wallet).toBe(WHO.toLowerCase());

    // a reload: the module starts again from what the browser kept
    vi.resetModules();
    const again = await import("./founders");
    expect(again.useFounders.getState().wallet).toBe(WHO.toLowerCase());
    expect(again.knownWallets()).toContain(WHO.toLowerCase());
    // nothing but the address is kept
    const kept = Object.keys(localStorage)
      .filter((k) => k.startsWith("lingxi.founders"))
      .map((k) => localStorage.getItem(k));
    expect(kept).toEqual([WHO.toLowerCase()]);
  });

  it("ignores a kept value that is not an address", async () => {
    localStorage.setItem("lingxi.founders.wallet.v1", "not-a-wallet");
    const { useFounders } = await import("./founders");
    expect(useFounders.getState().wallet).toBeNull();
  });
});
