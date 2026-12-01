/**
 * Row V: the village's test clock is a local node's only. On X Layer the variable stops the server at boot; on a
 * local fork the file's shift is read on every call, and a missing file means the real time.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { villageClock } from "../src/boot/village";

const dir = mkdtempSync(join(tmpdir(), "village-clock-"));
afterEach(() => {
  delete process.env.LINGXI_VILLAGE_CLOCK_FILE;
});

describe("the village clock", () => {
  it("is the real time with no clock file set", () => {
    expect(villageClock("https://rpc.xlayer.tech")).toBe(Date.now);
  });

  it("refuses a shifted clock on any node but a local one", () => {
    process.env.LINGXI_VILLAGE_CLOCK_FILE = join(dir, "shift");
    expect(() => villageClock("https://rpc.xlayer.tech")).toThrow("only for a local node");
    expect(() => villageClock("http://127.0.0.1.evil.com:8545")).toThrow("only for a local node");
    expect(() => villageClock("http://127.0.0.1:x@evil.com")).toThrow("only for a local node");
    expect(() => villageClock("http://127.0.0.1:8545/proxy/xlayer")).toThrow("only for a local node");
  });

  it("on a local anvil node reads the shift on every call, the real time without a file", async () => {
    const f = join(dir, "shift");
    process.env.LINGXI_VILLAGE_CLOCK_FILE = f;
    const now = villageClock("http://127.0.0.1:8545", async () => "anvil/v1.7.1");
    await new Promise((r) => setTimeout(r, 0));
    expect(Math.abs(now() - Date.now())).toBeLessThan(1_000);
    writeFileSync(f, String(5 * 86_400_000));
    expect(now() - Date.now()).toBeGreaterThan(5 * 86_400_000 - 1_000);
  });

  it("a local node that is not anvil (a production node or proxy) keeps the real clock, shift file or not", async () => {
    const f = join(dir, "shift2");
    writeFileSync(f, String(5 * 86_400_000));
    process.env.LINGXI_VILLAGE_CLOCK_FILE = f;
    const now = villageClock("http://127.0.0.1:8545", async () => "reth/v1.0.0");
    await new Promise((r) => setTimeout(r, 0));
    expect(Math.abs(now() - Date.now())).toBeLessThan(1_000);
    const silent = villageClock("http://127.0.0.1:8545", async () => Promise.reject(new Error("refused")));
    await new Promise((r) => setTimeout(r, 0));
    expect(Math.abs(silent() - Date.now())).toBeLessThan(1_000);
    rmSync(dir, { recursive: true, force: true });
  });
});
