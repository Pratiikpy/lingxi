// @vitest-environment happy-dom
/**
 * HB4-7 (W14, Half B batch 4, journey 37 with Rabby on the fork): the own-wallet tape-out's cost read "BEM <0.0001
 * (TapeOut's protocol fee) · you have <0.0001" while it took 0.02 BEM and the wallet held 1,000: BEM has 8 decimals and
 * the card read it as if it had OKB's 18. The fee and the wallet's BEM are shown as BEM is counted.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { leave, visit } from "../game/testGame";

afterEach(() => leave());

describe("the own-wallet tape-out's cost (HB4-7)", () => {
  it("shows TapeOut's BEM fee and the wallet's BEM in BEM, 8 decimals", async () => {
    await visit({ at: Date.UTC(2026, 11, 6, 9) });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const { useGame } = await import("../game/store");
    const { useChain } = await import("../game/chain");
    const { SelfTape } = await import("./SelfTape");
    useGame.getState().hatch("gentle", "Kiri");
    const quote = {
      nands: 295,
      latches: 8,
      mint: { nand: 295n, latch: 8n },
      mintPrice: 10n ** 12n,
      protocolFee: 2_000_000n,
      feeIn: "bem" as const,
      tapeoutFee: 0n,
      okbNeeded: 1_300_000_000_000_000n,
      bemNeeded: 2_000_000n,
      gasEstimate: 1_730_000_000_000_000n,
      okbTotal: 3_030_000_000_000_000n,
      okbBalance: 10n * 10n ** 18n,
      bemBalance: 1_000n * 10n ** 8n,
      bem: "0x0000000000000000000000000000000000000001" as const,
      enough: true,
      signatures: 4,
    };
    useChain.setState({ quoteSelf: async () => quote, busy: "idle" } as never);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(SelfTape, { pet: useGame.getState().pet!, behind: true })));
    await act(async () => (host.querySelector("button") as HTMLButtonElement).click());
    const rows = host.querySelector(".st-rows")!.textContent!;
    expect(rows).toContain("BEM0.02 (TapeOut's protocol fee)");
    expect(rows).toContain("you have 1000");
    expect(rows).not.toContain("<0.0001 (TapeOut");
    act(() => root.unmount());
    host.remove();
  });
});
