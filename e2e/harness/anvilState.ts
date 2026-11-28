/**
 * R78: anvil keeps a running fork's state in a folder of its own under ~/.foundry/anvil/tmp ("anvil-state-…") and
 * removes it when it is stopped gently. On Windows the harness can only end it hard (procs.ts, stopSaving), so every
 * fork run left its folder behind: 66 of them, 10.8 GB, by 2026-11-29, and this PC's disk ran out with the live server
 * on it. The harness notes the folders there just before it starts anvil and again once anvil answers: the one that
 * appeared in between is this run's, and it alone is removed once anvil has stopped. Another anvil on the same machine
 * (another project's, started at another moment) keeps its folder.
 */
import { existsSync, readdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Where anvil keeps a running fork's state (FOUNDRY_HOME when set, as foundry itself reads it). */
export const anvilStateRoot = (): string =>
  join(process.env.FOUNDRY_HOME ?? join(homedir(), ".foundry"), "anvil", "tmp");

/** The state folders there now: noted just before anvil starts. */
export function anvilStateBefore(root = anvilStateRoot()): Set<string> {
  return existsSync(root) ? new Set(readdirSync(root)) : new Set();
}

/** The state folders that appeared since `before`: noted once this run's anvil answers, so they are its own. */
export function anvilStateSince(before: ReadonlySet<string>, root = anvilStateRoot()): string[] {
  return existsSync(root) ? readdirSync(root).filter((n) => !before.has(n)) : [];
}

/** Removes the named state folders (this run's, its anvil now stopped). */
export function removeAnvilState(names: readonly string[], root = anvilStateRoot()): void {
  for (const n of names) rmSync(join(root, n), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
