/**
 * HB8-18: every write the game sends waits for X Layer through `paidReceipt`, never through viem's own wait alone. That
 * wait was seen to miss a purchase mined in the block its watcher dropped (the fork, a quiet chain) and to give up on a
 * node error, and every caller then told a write that went through as one that changed nothing. `paidReceipt` looks
 * again, reads the receipt straight, and ends in StillPending rather than a failure.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "src");

describe("the chain package's writes (HB8-18)", () => {
  it("all wait for their receipt through paidReceipt", () => {
    const direct = readdirSync(SRC)
      .filter((f) => f.endsWith(".ts") && f !== "receipts.ts")
      .flatMap((f) =>
        readFileSync(join(SRC, f), "utf8")
          .split("\n")
          .flatMap((line, i) => (/\.waitForTransactionReceipt\(/.test(line) ? [`${f}:${i + 1}`] : [])),
      );
    expect(direct).toEqual([]);
  });
});
