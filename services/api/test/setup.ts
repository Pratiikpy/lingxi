// the tests code addresses under a key of their own, never the one beside a developer's stores (src/pseudonym.ts)
import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vitest";

const systemTemp = tmpdir();
// set once for the whole run, in the system's temp folder: later test files in the same process read the same key
process.env.LINGXI_IP_KEY_FILE ??= join(systemTemp, "lingxi-test-ip-key");

// R106: every temp folder a test file makes goes into one of the file's own, removed when the file is done. About 25
// files made theirs straight in the system's temp folder and never removed them (decor-, homes-, lane-, lib-, lx- and
// more: thousands by 2026-11-29). The system's temp folder is read afresh on each call (os.tmpdir: TEMP or TMP on
// Windows, TMPDIR elsewhere), so pointing it here reaches every mkdtemp the file and its children make.
const PREFIX = "lingxi-api-test-";
// a folder whose last removal step met a handle still open stays behind, empty: an earlier run's are cleared, once per
// process, and only those over an hour old, so a run going on beside this one keeps its own
if (!process.env.LINGXI_TEST_TEMP_SWEPT) {
  process.env.LINGXI_TEST_TEMP_SWEPT = "1";
  const hourAgo = Date.now() - 60 * 60_000;
  for (const name of readdirSync(systemTemp))
    if (name.startsWith(PREFIX))
      try {
        const at = join(systemTemp, name);
        if (statSync(at).mtimeMs < hourAgo) rmSync(at, { recursive: true, force: true });
      } catch {
        // gone already, or held: the next run tries again
      }
}
const own = mkdtempSync(join(systemTemp, PREFIX));
for (const key of ["TEMP", "TMP", "TMPDIR"]) process.env[key] = own;
afterAll(() => {
  for (const key of ["TEMP", "TMP", "TMPDIR"]) process.env[key] = systemTemp;
  try {
    rmSync(own, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // a file a test left open (Windows will not remove it) keeps the folder; the next run's is a new one
  }
});
