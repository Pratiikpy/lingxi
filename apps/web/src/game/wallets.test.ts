// @vitest-environment happy-dom
/**
 * HB7-8 (W12): with Rabby and OKX Wallet both in the browser, the game asked `window.okxwallet ?? window.ethereum`
 * without a word, so a player who meant to pay with Rabby was asked by OKX Wallet. With two wallets announced
 * (EIP-6963) the game now asks which to use, once, asks only that one, and keeps the answer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const RABBY_ADDR = "0x9965507d1a55bcc2695c58ba16fb37d819b0a4dc";
const OKX_ADDR = "0x976ea74026e726554db657fa54763abd0c3a0aa9";

function wallet(name: string, rdns: string, address: string) {
  const request = vi.fn(async ({ method }: { method: string }) =>
    method === "eth_requestAccounts" ? [address] : null,
  );
  return { info: { uuid: rdns, name, icon: "data:image/svg+xml,<svg/>", rdns }, provider: { request } };
}

let announce: () => void = () => {};
beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
});
afterEach(() => {
  window.removeEventListener("eip6963:requestProvider", announce);
  delete (window as { okxwallet?: unknown }).okxwallet;
  delete (window as { ethereum?: unknown }).ethereum;
});

/** Rabby and OKX Wallet, each announcing itself when asked, OKX also as window.okxwallet (as it injects itself) */
function twoWallets() {
  const rabby = wallet("Rabby Wallet", "io.rabby", RABBY_ADDR);
  const okx = wallet("OKX Wallet", "com.okex.wallet", OKX_ADDR);
  (window as { okxwallet?: unknown }).okxwallet = okx.provider;
  (window as { ethereum?: unknown }).ethereum = rabby.provider;
  announce = () => {
    for (const w of [rabby, okx])
      window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ ...w }) }));
  };
  window.addEventListener("eip6963:requestProvider", announce);
  return { rabby, okx };
}

describe("two wallets in one browser (HB7-8)", () => {
  it("asks which wallet to use, asks only the chosen one, and keeps the choice", async () => {
    const { rabby, okx } = twoWallets();
    const { walletAddress } = await import("./network");
    const { useWallets } = await import("./wallets");
    const first = walletAddress();
    await vi.waitFor(() => expect(useWallets.getState().asking).not.toBeNull());
    expect(useWallets.getState().asking!.options.map((o) => o.info.name)).toEqual(["Rabby Wallet", "OKX Wallet"]);
    expect(okx.provider.request, "nothing asked of a wallet before the player chooses").not.toHaveBeenCalled();
    useWallets.getState().asking!.answer("io.rabby");
    expect(await first).toBe(RABBY_ADDR);
    expect(okx.provider.request, "OKX Wallet was never asked").not.toHaveBeenCalled();
    // the next ask goes straight to the chosen wallet, with no question
    expect(await walletAddress()).toBe(RABBY_ADDR);
    expect(useWallets.getState().asking).toBeNull();
    expect(rabby.provider.request).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem("lingxi.wallet.v1")).toBe("io.rabby");
  });

  it("a question turned down is a wallet turned down: nothing asked of either wallet, the paid words say nothing was signed", async () => {
    const { rabby, okx } = twoWallets();
    const { walletAddress } = await import("./network");
    const { useWallets } = await import("./wallets");
    const { passProblem } = await import("./paidProblem");
    const ask = walletAddress();
    await vi.waitFor(() => expect(useWallets.getState().asking).not.toBeNull());
    useWallets.getState().asking!.answer(null);
    const e = await ask.catch((x: unknown) => x);
    expect(passProblem(e)).toBe("rejected");
    expect(rabby.provider.request).not.toHaveBeenCalled();
    expect(okx.provider.request).not.toHaveBeenCalled();
  });

  it("one wallet: no question, that wallet", async () => {
    const rabby = wallet("Rabby Wallet", "io.rabby", RABBY_ADDR);
    announce = () =>
      window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ ...rabby }) }));
    window.addEventListener("eip6963:requestProvider", announce);
    const { walletAddress } = await import("./network");
    const { useWallets } = await import("./wallets");
    expect(await walletAddress()).toBe(RABBY_ADDR);
    expect(useWallets.getState().asking).toBeNull();
  });
});
