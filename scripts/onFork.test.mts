/**
 * The e2e harness hands its server the deployment record as it stands on the pinned fork (e2e/harness/onFork.ts): a
 * contract the record dates after the fork's block has no code there, and from 9490ce74 FounderEggs made every read of
 * the numbers fail (/api/numbers 503 on every page of CI run 47494341573).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { onFork } from "../e2e/harness/onFork.ts";

const root = join(import.meta.dirname, "..");
const read = (f: string) => JSON.parse(readFileSync(join(root, f), "utf8")) as Record<string, unknown>;

describe("the deployment record on the pinned fork", () => {
  it("leaves out every contract deployed after the fork's block, with its block and transaction", () => {
    const d = { registry: "0xa", registryBlock: 10, later: "0xb", laterBlock: 30, laterTx: "0xt", rpc: "x" };
    expect(onFork(d, 20)).toEqual({ registry: "0xa", registryBlock: 10, rpc: "x" });
  });

  it("keeps a contract deployed at the fork's block", () => {
    expect(onFork({ a: "0xa", aBlock: 20 }, 20)).toEqual({ a: "0xa", aBlock: 20 });
  });

  it("on the real record and fork: no contract named that the fork has not got, every earlier one kept", () => {
    const fork = read("e2e/fork.json") as { block: number };
    const d = read("packages/chain/deployments/xlayer.json");
    const kept = onFork(d, fork.block);
    for (const [k, v] of Object.entries(kept))
      if (k.endsWith("Block") && typeof v === "number") expect(v, k).toBeLessThanOrEqual(fork.block);
    expect(kept.founderEggs).toBeUndefined();
    expect(kept.founderLook).toBeUndefined();
    expect(kept.registry).toBe(d.registry);
    expect(kept.extras).toBe(d.extras);
  });
});
