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
  });

  it("on a local node reads the shift on every call, the real time without a file", () => {
    const f = join(dir, "shift");
    process.env.LINGXI_VILLAGE_CLOCK_FILE = f;
    const now = villageClock("http://127.0.0.1:8545");
    expect(Math.abs(now() - Date.now())).toBeLessThan(1_000);
    writeFileSync(f, String(5 * 86_400_000));
    expect(now() - Date.now()).toBeGreaterThan(5 * 86_400_000 - 1_000);
    rmSync(dir, { recursive: true, force: true });
  });
});
