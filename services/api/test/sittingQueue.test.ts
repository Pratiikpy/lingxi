/**
 * A98: writes of one sitting file go one after another. On Windows two renames onto one file at once fail (EPERM), which
 * reached the player as a server error; on Linux they do not, so a test that only counts failures guards nothing there.
 * Here the disk behaves as Windows does on every system: a rename onto a file another rename is still moving onto fails.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("node:fs/promises", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:fs/promises")>();
  const moving = new Set<string>();
  return {
    ...real,
    rename: async (from: string, to: string) => {
      if (moving.has(to))
        throw Object.assign(new Error(`EPERM: operation not permitted, rename '${from}'`), { code: "EPERM" });
      moving.add(to);
      try {
        await new Promise((r) => setTimeout(r, 5));
        await real.rename(from, to);
      } finally {
        moving.delete(to);
      }
    },
  };
});

const KEY = "c".repeat(32);
const pack = JSON.stringify({ v: 1, pet: { bornAt: 1 } });
const homecoming = (n: number) => JSON.stringify({ v: 1, pet: { bornAt: 1 }, pad: "x".repeat(n) });

describe("one sitting file's writes, one after another (A98)", () => {
  it("twenty homecomings at once to one code are all kept, where renames onto one file collide", async () => {
    const { createSittingStore, keyHashOf } = await import("../src/sitting");
    const t = 1_800_000_000_000;
    const store = createSittingStore(mkdtempSync(join(tmpdir(), "sit-queue-")), () => t, {
      maxBytes: 100_000_000,
      perOwner: 8,
      freeShare: 1,
    });
    const left = await store.leave(pack, keyHashOf(KEY), t + 86_400_000, "203.0.113.98");
    if (!left.ok) throw new Error("not left");
    const sent = await Promise.allSettled(
      Array.from({ length: 20 }, () => store.sendHome(left.code, KEY, homecoming(300))),
    );
    expect(
      sent.filter((r) => r.status === "rejected").map((r) => String((r as PromiseRejectedResult).reason)),
      "no write collided",
    ).toEqual([]);
  });
});
