/**
 * R81: what the daily backup (backup.mjs) does when Google Drive does not answer, and what it says about it.
 *
 * On 2026-11-29 the 03:30 run copied the data to this PC and failed to reach Drive, and its report gave no reason: the
 * error was cut at 300 characters, and rclone's quoted request address alone ran past that. The address now shortens to
 * its host, so the reason after it is what the report keeps. And rclone retried three times back to back (its default
 * wait between retries is none), so a passing network fault lost the day's copy on Drive: the retries are now spread over
 * several minutes.
 */

/** rclone's own retries for the Drive steps: five, two minutes apart, so a fault of up to about eight minutes passes. */
export const DRIVE_RETRY = ["--retries", "5", "--retries-sleep", "2m"];

/** How much of a failure the report keeps. */
export const REASON_MAX = 300;

/**
 * The reason a backup step failed, short enough for the health report: rclone's NOTICE lines dropped, and every quoted
 * request address shortened to its host, so the error after it survives the cut.
 */
export function failureReason(text, max = REASON_MAX) {
  return String(text)
    .split("\n")
    .filter((l) => l.trim() && !/NOTICE/.test(l))
    .map((l) => l.replace(/"(https?:\/\/[^/"\s]+)[^"]*"/g, '"$1/…"'))
    .join(" ")
    .slice(0, max);
}

/** R91: how often the script itself tries a Drive step rclone does not retry (the check, the prune), and how far apart. */
export const STEP_TRIES = 4;
export const STEP_WAIT_MS = 2 * 60_000;

/** Waits `ms`, holding this one-shot script (it does nothing else meanwhile). */
export const sleepSync = (ms) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/**
 * Runs `step`, and again after a wait when it throws, up to `tries` times in all; the last failure is thrown. rclone's
 * --retries covers its copy, not its check, which compares once (R91), nor the listing and purges of the prune.
 */
export function retrying(step, { tries = STEP_TRIES, waitMs = STEP_WAIT_MS, sleep = sleepSync } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return step();
    } catch (e) {
      if (attempt >= tries) throw e;
      sleep(waitMs);
    }
  }
}
