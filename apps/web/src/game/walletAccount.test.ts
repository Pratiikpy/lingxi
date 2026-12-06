// @vitest-environment happy-dom
/**
 * HB7-5 (W10): Rabby switched to another account with the Pet page open, and the season pass card still said "Your
 * wallet holds this pass" for an account that holds none. The cards follow the wallet's `accountsChanged`.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const OLD = "0x9965507d1a55bcc2695c58ba16fb37d819b0a4dc";
const NEW = "0x976EA74026E726554dB657fA54763abd0C3a0aa9";

vi.mock("./network", () => ({
  deployment: { founderEggs: "0x01", seasonPass: "0x02" },
  injected: () => (globalThis as { __wallet?: unknown }).__wallet ?? null,
}));
const readEggs = vi.fn(async () => []);
const readHeld = vi.fn(async () => []);
vi.mock("./founders", async () => {
  const { create } = await import("zustand");
  return { useFounders: create(() => ({ wallet: OLD })), readEggs };
});
vi.mock("./passes", async () => {
  const { create } = await import("zustand");
  return { usePasses: create(() => ({ wallet: OLD, held: { [OLD]: ["blossom"] } })), readHeld };
});

afterEach(() => vi.clearAllMocks());

describe("the cards follow the wallet's account (HB7-5)", () => {
  it("show the account the player switched to, and read what it holds", async () => {
    const listeners: Array<(a: unknown) => void> = [];
    (globalThis as { __wallet?: unknown }).__wallet = { on: (_: string, f: (a: unknown) => void) => listeners.push(f) };
    const { followWalletAccount, accountChanged } = await import("./walletAccount");
    followWalletAccount();
    expect(listeners).toHaveLength(1);
    await accountChanged([NEW]);
    const { useFounders } = await import("./founders");
    const { usePasses } = await import("./passes");
    expect(useFounders.getState().wallet).toBe(NEW.toLowerCase());
    expect(usePasses.getState().wallet).toBe(NEW.toLowerCase());
    expect(readEggs).toHaveBeenCalledWith(NEW.toLowerCase());
    expect(readHeld).toHaveBeenCalledWith(NEW.toLowerCase());
    // the site disconnected in the wallet: no wallet on screen, nothing read
    await accountChanged([]);
    expect(usePasses.getState().wallet).toBeNull();
    expect(useFounders.getState().wallet).toBeNull();
  });
});
