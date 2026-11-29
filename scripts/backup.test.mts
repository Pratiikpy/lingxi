/**
 * R5: the daily backup (deploy/backup.mjs), run for real on a scratch data folder, with a local folder standing in
 * for Google Drive. The server's address key (data/ip-key) never leaves this PC: it is in the local copy, which sits
 * on the same disk as the key, and not in the Drive copy, since with the key a coded IPv4 address can be reversed by
 * trying every address. Drive keeps 30 days, so what is removed from the server is gone from every copy within a
 * month. Needs rclone (as the backup does); without it the test says so and is skipped.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const hasRclone = (() => {
  try {
    execFileSync("rclone", ["version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

const scratch = mkdtempSync(join(tmpdir(), "lingxi-backup-"));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const day = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!hasRclone)("the daily backup (R5)", () => {
  const data = join(scratch, "data");
  const local = join(scratch, "local");
  const drive = join(scratch, "drive");
  mkdirSync(join(data, "sitting"), { recursive: true });
  writeFileSync(join(data, "ip-key"), "k".repeat(32));
  writeFileSync(join(data, "agents.json"), "{}");
  writeFileSync(join(data, "sitting", "p1.json"), "{}");
  // Drive already holds a copy from 40 days ago and one from 10 days ago
  for (const d of [day(40), day(10)]) {
    mkdirSync(join(drive, d), { recursive: true });
    writeFileSync(join(drive, d, "agents.json"), "{}");
  }

  const run = spawnSync(process.execPath, [join(root, "deploy", "backup.mjs")], {
    env: { ...process.env, LINGXI_DATA_DIR: data, LINGXI_BACKUP_DIR: local, LINGXI_BACKUP_REMOTE: drive },
    encoding: "utf8",
  });
  const today = day(0);

  it("completes, and says so", () => {
    expect(run.status, run.stdout + run.stderr).toBe(0);
    const last = JSON.parse(readFileSync(join(local, "last.json"), "utf8")) as Record<string, unknown>;
    expect(last).toMatchObject({ local: true, drive: true, error: null });
  });

  it("keeps the address key on this PC: in the local copy, not in the Drive copy", () => {
    expect(existsSync(join(local, today, "ip-key")), "local copy has the key").toBe(true);
    expect(existsSync(join(drive, today, "ip-key")), "Drive copy has no key").toBe(false);
    expect(existsSync(join(drive, today, "agents.json")), "the stores are in Drive").toBe(true);
    expect(existsSync(join(drive, today, "sitting", "p1.json"))).toBe(true);
  });

  it("removes Drive copies older than 30 days and keeps the newer ones", () => {
    const left = readdirSync(drive).sort();
    expect(left).toEqual([day(10), today].sort());
  });
});

describe("a Drive failure keeps its reason, and a passing one is retried over minutes (R81)", () => {
  it("shortens rclone's quoted request address, so the error after it survives the cut", async () => {
    const { failureReason } = await import("../deploy/backupReason.mjs");
    const url = `https://www.googleapis.com/drive/v3/files?alt=json&fields=${"files%28id%2Cname%2Csize".repeat(12)}&q=x`;
    const err = [
      "2026/11/29 03:34:45 NOTICE: gdrive: This remote uses rclone's shared Google Drive client_id",
      `2026/11/29 03:34:45 ERROR : arena.json.d/0.json: Failed to copy: couldn't list directory: Get "${url}": dial tcp: lookup www.googleapis.com: no such host`,
    ].join("\n");
    const r = failureReason(err);
    expect(r.length).toBeLessThanOrEqual(300);
    expect(r).toContain('Get "https://www.googleapis.com/…"');
    expect(r).toContain("no such host");
    expect(r).not.toContain("NOTICE");
  });

  it("spreads rclone's retries over minutes for the copy, rather than three back to back", async () => {
    const { DRIVE_RETRY } = await import("../deploy/backupReason.mjs");
    expect(DRIVE_RETRY).toEqual(["--retries", "5", "--retries-sleep", "2m"]);
    const script = readFileSync(join(root, "deploy", "backup.mjs"), "utf8");
    // the copy carries them; the check compares once whatever they say, so the script retries it itself (R91)
    expect(script.match(/\.\.\.DRIVE_RETRY/g)?.length).toBe(1);
    expect(script).toMatch(/\["copy", dest, `\$\{REMOTE\}\/\$\{date\}`, \.\.\.stayHere, \.\.\.DRIVE_RETRY\]/);
    expect(script).toContain("failureReason(");
  });
});

describe("the Drive steps rclone does not retry are retried by the backup itself (R91)", () => {
  it("a step that fails and then works is tried again after the wait, and its answer kept", async () => {
    const { retrying } = await import("../deploy/backupReason.mjs");
    const waits: number[] = [];
    let calls = 0;
    const out = retrying(
      () => {
        calls++;
        if (calls < 3) throw new Error("couldn't list directory");
        return "checked";
      },
      { tries: 4, waitMs: 120_000, sleep: (ms) => void waits.push(ms) },
    );
    expect(out).toBe("checked");
    expect(calls).toBe(3);
    expect(waits).toEqual([120_000, 120_000]);
  });

  it("a step that keeps failing throws its last failure after the last try, with no wait after it", async () => {
    const { retrying } = await import("../deploy/backupReason.mjs");
    const waits: number[] = [];
    let calls = 0;
    expect(() =>
      retrying(
        () => {
          calls++;
          throw new Error(`fault ${calls}`);
        },
        { tries: 4, waitMs: 1, sleep: (ms) => void waits.push(ms) },
      ),
    ).toThrow("fault 4");
    expect(waits).toHaveLength(3);
  });

  it("the check and the prune are retried; a prune that keeps failing leaves the day's checked copy counted", () => {
    const script = readFileSync(join(root, "deploy", "backup.mjs"), "utf8");
    expect(script).toMatch(/retrying\(\(\) =>\s*execFileSync\("rclone", \["check"/);
    const drive = script.indexOf("status.drive = true;");
    const prune = script.indexOf('["lsf", "--dirs-only", REMOTE]');
    expect(drive).toBeGreaterThan(0);
    expect(prune, "the prune runs after today's copy is counted").toBeGreaterThan(drive);
    expect(script).toMatch(/status\.error = `older Drive copies not removed: \$\{failureReason\(/);
  });
});
