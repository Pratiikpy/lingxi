/**
 * A64: a papers write cut short must never cost the papers already kept. A pet's papers are written to a temporary file
 * and renamed into place, so a write that stops half way (a full disk, a killed process) leaves that pet's last papers
 * whole. Here the disk write itself is cut short: it puts down the first half of what it was given, then fails.
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const cut = { short: false };

vi.mock("../src/durable", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/durable")>();
  return {
    ...real,
    writeFlushed: (file: string, body: string) => {
      if (!cut.short) return real.writeFlushed(file, body);
      writeFileSync(file, body.slice(0, Math.floor(body.length / 2)));
      throw new Error("ENOSPC: no space left on device, write");
    },
  };
});

afterEach(() => {
  cut.short = false;
});

const signer = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const first = JSON.stringify({ name: "Pip", line: "gentle", pendingLog: [1, 2, 3] });
const second = JSON.stringify({ name: "Pip", line: "gentle", pendingLog: [1, 2, 3, 4, 5, 6] });

describe("a papers write cut short (A64)", () => {
  it("leaves the pet's papers as they were kept, and the next write goes through", async () => {
    const { createPapersStore } = await import("../src/papers");
    const file = join(mkdtempSync(join(tmpdir(), "papers-atomic-")), "papers.json");
    const store = createPapersStore(file);
    store.put("7", { papers: first, signer, at: 1 });
    cut.short = true;
    expect(() => store.put("7", { papers: second, signer, at: 2 })).not.toThrow();
    cut.short = false;
    expect((await createPapersStore(file).get("7"))?.papers, "the kept papers are whole after a cut-short write").toBe(
      first,
    );
    store.put("7", { papers: second, signer, at: 3 });
    expect((await createPapersStore(file).get("7"))?.papers, "and a later write goes through").toBe(second);
  });
});
