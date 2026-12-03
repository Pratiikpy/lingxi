// @vitest-environment happy-dom
/**
 * A42: a packet's end is X Layer's. A device whose clock runs two days ahead of the chain still sees a one-day packet
 * that has not ended as open: its link is offered and no take-back. Judged by the device's clock it would look ended,
 * offering a take-back the chain would refuse and hiding the link its friends still need.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const CHAIN_NOW = 1_800_000_000; // seconds
const DEVICE_AHEAD_MS = 2 * 86_400_000;

vi.mock("../game/gameClock", () => ({ now: () => CHAIN_NOW * 1000 + DEVICE_AHEAD_MS }));
vi.mock("../game/chain", async (importOriginal) => {
  const real = await importOriginal<typeof import("../game/chain")>();
  return {
    ...real,
    deployment: { ...(real.deployment ?? {}), redPacket: "0x7acceb7ab1cff102fe2660f511e88d42010e806b" },
    publicClient: { getBlock: async () => ({ timestamp: BigInt(CHAIN_NOW) }) },
  };
});
vi.mock("../game/packets", async (importOriginal) => {
  const real = await importOriginal<typeof import("../game/packets")>();
  return {
    ...real,
    readPacket: async () => ({
      sender: "0x0000000000000000000000000000000000000001",
      expiry: CHAIN_NOW + 86_400 - 3_600, // a one-day packet with an hour of its day left
      count: 5,
      claimed: 1,
      paid: 1,
      lucky: false,
      petOwnersOnly: false,
      token: "0x0000000000000000000000000000000000000002",
      key: "0x0000000000000000000000000000000000000003",
      remaining: 2_400_000n,
      floor: 0n,
      extra: 0n,
    }),
  };
});

let root: ReturnType<typeof createRoot> | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("a packet's end is X Layer's (A42)", () => {
  it("under a device clock two days ahead, a packet that has not ended on chain offers its link and no take-back", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const { usePackets } = await import("../game/packets");
    const { useLang } = await import("../i18n");
    const { SentList } = await import("./RedPacket");
    useLang.setState({ lang: "en" });
    usePackets.setState({
      sent: [{ id: "7", link: "https://lingxi.knole.me/play.html?packet=x", total: "3", count: 5, at: 0 }],
    });
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(SentList)));
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(host.textContent).toContain("1/5 opened");
    expect(host.textContent, "the link is still offered").toContain("Copy link");
    expect(host.textContent, "and no take-back the chain would refuse").not.toContain("Take back the rest");
  });
});
