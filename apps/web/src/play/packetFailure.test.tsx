/**
 * HB4-8 (X05): a red packet turned down in the wallet is said in the game's own words, in both languages, never as the
 * wallet's English; any other failure keeps its first line.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { packetFailure } from "./packetFailure";

describe("a red packet turned down in the wallet (HB4-8)", () => {
  it("is said in the player's language, with nothing sent", () => {
    for (const m of ["User rejected the request.", "MetaMask Tx Signature: User denied transaction signature."]) {
      const en = packetFailure(m, "en");
      const zh = packetFailure(m, "zh");
      expect(en).toMatch(/^Nothing was signed, so the packet wasn't sent/);
      expect(zh).toMatch(/^没有签名，所以红包没有发出/);
      expect(en + zh).not.toMatch(/User rejected|User denied/);
    }
    expect(packetFailure("nonce too low\nmore", "en")).toBe("Didn't send: nonce too low");
  });
  it("is what the red packet card shows for a failure it has no words of its own for", () => {
    const src = readFileSync(new URL("./RedPacket.tsx", import.meta.url), "utf8");
    expect(src).toContain("packetFailure(error, lang");
    expect(src).not.toMatch(/`Didn't send: \$\{error\}`/);
  });
});
