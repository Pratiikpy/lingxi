/**
 * HB8-18: what every screen does with a write sent and not confirmed yet (game/sent.ts). It says so, stays busy while
 * the write is followed, and then says how it ended: gone through, turned down on X Layer, or still not confirmed. It
 * never says the write "didn't go through", and a flow that goes on after its write goes on once X Layer confirms it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

let mined: (r: { status: "success" | "reverted"; transactionHash: string } | null) => void = () => {};

vi.mock("@lingxi/chain", async (orig) => ({
  ...(await orig<object>()),
  paidReceipt: vi.fn(
    () =>
      new Promise((resolve, reject) => {
        mined = (r) => (r ? resolve(r) : reject(new Error("still pending")));
      }),
  ),
}));
vi.mock("./network", () => ({ publicClient: {} }));

afterEach(() => vi.clearAllMocks());

const pending = async () => {
  const { StillPending } = await import("@lingxi/chain");
  return new StillPending("purchase", "0xd9a7");
};

describe("a write sent and not confirmed yet (HB8-18)", () => {
  it("is said to be on its way, then gone through once X Layer confirms it, and the screen's own step runs", async () => {
    const { whileSent } = await import("./sent");
    const said: string[] = [];
    const confirmed = vi.fn();
    const run = whileSent(await pending(), (t) => said.push(t), "en", "purchase", confirmed);
    await vi.waitFor(() => expect(said).toHaveLength(1));
    expect(said[0]).toContain("isn't confirmed yet");
    expect(said[0]).toContain("Don't send it again");
    mined({ status: "success", transactionHash: "0xd9a7" });
    expect(await run).toBe(true);
    expect(confirmed).toHaveBeenCalledOnce();
    expect(said[1]).toBe("X Layer has confirmed it: it went through.");
    expect(said.join(" ")).not.toMatch(/didn't go through|nothing changed/i);
  });

  it("is said to be turned down on X Layer when it was, and still unconfirmed when it stays so, in Chinese too", async () => {
    const { whileSent } = await import("./sent");
    const said: string[] = [];
    const turnedDown = whileSent(await pending(), (t) => said.push(t), "zh", "purchase");
    await vi.waitFor(() => expect(said).toHaveLength(1));
    expect(said[0]).toContain("还没有确认");
    mined({ status: "reverted", transactionHash: "0xd9a7" });
    await turnedDown;
    expect(said[1]).toContain("被拒绝了");
    const still = whileSent(await pending(), (t) => said.push(t), "en", "purchase");
    await vi.waitFor(() => expect(said).toHaveLength(3));
    mined(null);
    await still;
    expect(said[3]).toContain("still hasn't confirmed it");
  });

  it("leaves any other error to the screen's own words", async () => {
    const { whileSent } = await import("./sent");
    const say = vi.fn();
    expect(await whileSent(new Error("User rejected the request"), say, "en", "purchase")).toBe(false);
    expect(say).not.toHaveBeenCalled();
  });

  it("lets a flow go on after its write once X Layer confirms it, and keeps the pending error when it does not", async () => {
    const { withFollow } = await import("./sent");
    const states: string[] = [];
    const o = {
      what: "save",
      onSent: () => states.push("sent"),
      onConfirmed: () => states.push("confirmed"),
      fromReceipt: (r: { transactionHash: string }) => r.transactionHash,
    };
    const p = await pending();
    const goesOn = withFollow(() => Promise.reject(p), o as never);
    await vi.waitFor(() => expect(states).toEqual(["sent"]));
    mined({ status: "success", transactionHash: "0xd9a7" });
    expect(await goesOn).toBe("0xd9a7");
    expect(states).toEqual(["sent", "confirmed"]);
    const stays = withFollow(() => Promise.reject(p), o as never);
    await vi.waitFor(() => expect(states).toHaveLength(3));
    mined(null);
    await expect(stays).rejects.toBe(p);
    const refused = withFollow(() => Promise.reject(p), o as never);
    await vi.waitFor(() => expect(states).toHaveLength(4));
    mined({ status: "reverted", transactionHash: "0xd9a7" });
    await expect(refused).rejects.toMatchObject({ name: "RevertedOnChain" });
  });
});
