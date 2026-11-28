/** R78: a fork run removes the anvil state folder it made, and no other (e2e/harness/anvilState.ts). */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { anvilStateBefore, anvilStateSince, removeAnvilState } from "../e2e/harness/anvilState.ts";

const root = mkdtempSync(join(tmpdir(), "lingxi-anvil-tmp-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const folder = (name: string) => {
  mkdirSync(join(root, name), { recursive: true });
  writeFileSync(join(root, name, "state.json"), "x".repeat(1_000));
};

describe("a fork run leaves no anvil state behind (R78)", () => {
  it("removes the folder its anvil made, and keeps one made before it and one made after it started", () => {
    folder("anvil-state-28-11-2026-10-10old");
    const before = anvilStateBefore(root);
    folder("anvil-state-29-11-2026-02-30mine");
    const mine = anvilStateSince(before, root);
    expect(mine).toEqual(["anvil-state-29-11-2026-02-30mine"]);
    // another project's anvil starts while this run's tests go on
    folder("anvil-state-29-11-2026-02-33theirs");
    removeAnvilState(mine, root);
    expect(existsSync(join(root, "anvil-state-29-11-2026-02-30mine"))).toBe(false);
    expect(existsSync(join(root, "anvil-state-28-11-2026-10-10old"))).toBe(true);
    expect(existsSync(join(root, "anvil-state-29-11-2026-02-33theirs"))).toBe(true);
  });

  it("does nothing when anvil keeps no state folder", () => {
    const missing = join(root, "no-such");
    expect(anvilStateBefore(missing).size).toBe(0);
    expect(anvilStateSince(new Set(), missing)).toEqual([]);
    expect(() => removeAnvilState([], missing)).not.toThrow();
  });
});
