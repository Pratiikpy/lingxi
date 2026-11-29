// the tests code addresses under a key of their own, never the one beside a developer's stores (src/pseudonym.ts)
import fs, { readdirSync, rmSync, statSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vitest";

process.env.LINGXI_IP_KEY_FILE ??= join(tmpdir(), "lingxi-test-ip-key");

/**
 * R106: every temp folder a test file makes is removed when the file is done. About 25 files made theirs in the system's
 * temp folder and never removed them (decor-, homes-, lane-, lib-, lx- and more: over twelve thousand by 2026-11-29).
 * Each folder made through mkdtempSync is noted, for the file now running, and removed after it. The temp folder itself
 * is left where it is: R106 first pointed it at a folder of each file's own, and the server's worker threads, which
 * compile their code with tsx and keep its cache there, then started cold in every file and missed their time budgets
 * under the full parallel run (the status check on 0e3ee29).
 */
type Made = { list: string[] };
const registry = globalThis as typeof globalThis & { __lingxiTempMade?: Made; __lingxiTempWrapped?: boolean };
const made: Made = { list: [] };
registry.__lingxiTempMade = made;
if (!registry.__lingxiTempWrapped) {
  registry.__lingxiTempWrapped = true;
  const original = fs.mkdtempSync;
  fs.mkdtempSync = ((prefix: string, options?: unknown) => {
    const dir = original(prefix, options as never);
    registry.__lingxiTempMade?.list.push(String(dir));
    return dir;
  }) as typeof fs.mkdtempSync;
  // so `import { mkdtempSync } from "node:fs"` in a test reaches the one that notes what it makes
  syncBuiltinESMExports();
}
afterAll(() => {
  for (const dir of made.list.splice(0))
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // a file a test left open (Windows will not remove it) keeps the folder
    }
});

// R106's first form left a folder of this name behind, empty, when a handle was still open: an earlier run's are
// cleared, once per process, and only those over an hour old
const OLD_PREFIX = "lingxi-api-test-";
if (!process.env.LINGXI_TEST_TEMP_SWEPT) {
  process.env.LINGXI_TEST_TEMP_SWEPT = "1";
  const hourAgo = Date.now() - 60 * 60_000;
  for (const name of readdirSync(tmpdir()))
    if (name.startsWith(OLD_PREFIX))
      try {
        const at = join(tmpdir(), name);
        if (statSync(at).mtimeMs < hourAgo) rmSync(at, { recursive: true, force: true });
      } catch {
        // gone already, or held: the next run tries again
      }
}
