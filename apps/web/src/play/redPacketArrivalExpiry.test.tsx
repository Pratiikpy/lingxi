// @vitest-environment happy-dom
/**
 * A97: the red packet card a friend opens judges the packet's end by X Layer's clock. On a device whose clock runs two
 * days ahead, a one-day packet with an hour of its day left still offers "Open it"; judged by the device's clock it would
 * say "Expired" and refuse a claim the contract would take.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const CHAIN_NOW = 1_800_000_000; // seconds
const DEVICE_AHEAD_MS = 2 * 86_400_000;

// the sender's pet is drawn on a canvas, which this test's page has none of; what is checked is the button
vi.mock("./Sprite", () => ({ Sprite: () => null }));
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
    packetsAvailable: () => true,
    claimsOf: async () => null,
    readPacket: async () => ({
      sender: "0x0000000000000000000000000000000000000001",
      expiry: CHAIN_NOW + 3_600, // an hour of its day left on X Layer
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
  location.hash = "";
});

describe("the arrival card judges a packet's end by X Layer's clock (A97)", () => {
  it("under a device clock two days ahead, a packet with an hour left still offers Open it", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const { encodePacketLink, usePackets } = await import("../game/packets");
    const { useLang } = await import("../i18n");
    const { PacketArrival } = await import("./RedPacket");
    // this test's page has no animation engine: motion is told to skip
    const { MotionGlobalConfig } = await import("motion/react");
    MotionGlobalConfig.skipAnimations = true;
    useLang.setState({ lang: "en" });
    usePackets.setState({ owed: async () => 0n });
    location.hash = `#packet=${encodePacketLink({ id: "7", key: "a".repeat(64), from: { name: "Momo", line: "gentle" }, letter: "" })}`;
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(PacketArrival)));
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    const button = host.querySelector<HTMLButtonElement>(".rp-open");
    expect(button?.textContent, "it can still be opened").toBe("Open it");
    expect(button?.disabled).toBe(false);
  });
});
