/**
 * Keeps the PC-hosted site answering (run by pm2, see pm2.config.cjs). Every minute it asks the server's health here
 * and the site's health from outside, and by watchdog-rules.mjs restarts the server when it hangs or the tunnel when
 * it goes stale. Each beat's result is written to ~/lingxi-watchdog.json, which /api/health reports.
 */

import { execFile } from "node:child_process";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { HOST_BUSY_MS, decide, describeBeat, initialWatch, lastFrom } from "./watchdog-rules.mjs";
import { note } from "./noteRestart.mjs";
import { rotateLogs } from "./logRotate.mjs";

const LOCAL = process.env.LINGXI_WATCH_LOCAL ?? "http://127.0.0.1:8790/api/health";
const PUBLIC = process.env.LINGXI_WATCH_PUBLIC ?? "https://lingxi.knole.me/api/health";
const BEAT_MS = 60_000;
const STATUS = join(homedir(), "lingxi-watchdog.json");
// P8: pm2's logs are rotated once an hour: past 5 MB a log is kept compressed and dated, five of each at most
const LOGS = process.env.LINGXI_PM2_LOGS ?? join(homedir(), ".pm2", "logs");
const LOG_MAX_BYTES = 5 * 1024 * 1024;
const LOGS_KEPT = 5;
const ROTATE_EVERY_BEATS = 60;

/** What a health check answered: "ok", "refused" (nothing listening), "timed out", or the HTTP status or failure. */
async function answers(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { "cache-control": "no-cache" } });
    if (!r.ok) return String(r.status);
    return (await r.json()).ok === true ? "ok" : "not ok";
  } catch (e) {
    if (e?.name === "TimeoutError" || e?.name === "AbortError") return "timed out";
    const code = e?.cause?.code;
    return code === "ECONNREFUSED" ? "refused" : code ? String(code).toLowerCase() : "failed";
  }
}

/** Runs one pm2 command; resolves with the first line of its failure, or null when it succeeded. */
const pm2 = (...args) =>
  new Promise((resolve) => {
    // pm2 is installed for the whole user (the logon task resurrects it the same way)
    execFile("cmd.exe", ["/c", "pm2", ...args], { windowsHide: true }, (err) =>
      resolve(err ? err.message.split("\n")[0] : null),
    );
  });

const CONFIG = join(import.meta.dirname, "pm2.config.cjs");

/**
 * Restarts one app. HB7-1: pm2 can keep a dead process's id and refuse every restart ("Process with pid … already
 * exists"); on 2026-12-07 that kept the site down for five hours while each restart here failed. When a restart fails,
 * the app's entry is deleted and started again from pm2.config.cjs, which carries the same settings.
 */
async function restart(name) {
  const failed = await pm2("restart", name);
  if (!failed) return `restarted ${name}`;
  await pm2("delete", name);
  const startFailed = await pm2("start", CONFIG, "--only", name);
  if (startFailed) return `failed: restart (${failed}), then start from the config (${startFailed})`;
  await pm2("save");
  return `restart failed (${failed}); deleted and started ${name} from the config`;
}

let watch = initialWatch();
// R17: the last action is read back from the status this watchdog last wrote, so its own restart does not forget it
let last = { action: null, at: null, result: null };
try {
  last = lastFrom(readFileSync(STATUS, "utf8"));
} catch {
  // no status yet: the first run on this PC
}
/**
 * HB3-12: how late this process's own timers run while `p` is waited for (a tick every second, each measured against
 * when it was due). A PC too busy to run them on time is too busy to judge the server by a 15 s timeout.
 */
async function timedLate(p) {
  const TICK_MS = 1000;
  let late = 0;
  let due = Date.now() + TICK_MS;
  const tick = setInterval(() => {
    late = Math.max(late, Date.now() - due);
    due = Date.now() + TICK_MS;
  }, TICK_MS);
  try {
    return { value: await p, late };
  } finally {
    clearInterval(tick);
  }
}

/** When the next beat is due, to tell how late the beat itself started. */
let beatDue = Date.now();
async function beat() {
  const now = Date.now();
  const startedLate = Math.max(0, now - beatDue);
  beatDue = now + BEAT_MS;
  const {
    value: [localWhy, pubWhy],
    late: checksLate,
  } = await timedLate(Promise.all([answers(LOCAL), answers(PUBLIC)]));
  const hostLateMs = Math.max(startedLate, checksLate);
  const local = localWhy === "ok";
  const pub = pubWhy === "ok";
  const r = decide(
    watch,
    { local: local || (localWhy === "timed out" ? "slow" : false), public: pub, hostLateMs },
    now,
  );
  watch = r.watch;
  // P3b: every missed beat is written down with its reason, so an outage can be read afterwards
  if (!local || !pub)
    process.stdout
      .write(`${new Date(now).toISOString()} missed: ${describeBeat({ local: localWhy, public: pubWhy })} (${watch.localFails} here, ${watch.publicFails} outside in a row)${hostLateMs >= HOST_BUSY_MS ? `; this PC was busy (the watchdog's own timers ran ${Math.round(hostLateMs / 1000)} s late), not counted` : ""}
`);
  if (r.action) {
    // R17: a restart of the server is written in the ledger before it is done, so the start that follows has its cause
    if (r.action === "restart-server")
      note("watchdog", `restart-server: ${describeBeat({ local: localWhy, public: pubWhy })}`);
    const result = await restart(r.action === "restart-server" ? "lingxi-server" : "lingxi-tunnel");
    last = { action: r.action, at: new Date(now).toISOString(), result };
    process.stdout.write(`${last.at} ${r.action}: ${result}\n`);
  }
  try {
    writeFileSync(
      `${STATUS}.tmp`,
      JSON.stringify({
        at: new Date(now).toISOString(),
        local,
        public: pub,
        why: { local: localWhy, public: pubWhy },
        hostLateMs,
        ...watch,
        last,
      }),
    );
    renameSync(`${STATUS}.tmp`, STATUS);
  } catch (e) {
    process.stderr.write(`watchdog status not written: ${e.message}\n`);
  }
}

/** Rotates pm2's logs; a failure is written down and tried again at the next hour, never stopping the watch. */
function rotate() {
  try {
    const done = rotateLogs(LOGS, { maxBytes: LOG_MAX_BYTES, keep: LOGS_KEPT });
    if (done.length) process.stdout.write(`${new Date().toISOString()} rotated: ${done.join(", ")}\n`);
  } catch (e) {
    process.stderr.write(`log rotation failed: ${e.message}\n`);
  }
}

let beats = 0;
await beat();
rotate();
setInterval(() => {
  void beat().catch((e) => process.stderr.write(`watchdog beat failed: ${e.message}\n`));
  if (++beats % ROTATE_EVERY_BEATS === 0) rotate();
}, BEAT_MS);
