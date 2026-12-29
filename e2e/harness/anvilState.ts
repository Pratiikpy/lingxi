/**
 * where a run's anvil keeps the chain states it spills to disk, and their removal.
 *
 * anvil keeps a fork's recent states in memory and spills older ones to disk once there are more than it holds (some
 * hundreds of blocks). By default they go to ~/.foundry/anvil/tmp, and anvil removes them only when stopped gently; the
 * harness stops it hard on Windows, so long runs left their folders there (22 GB by 2026-11-29). An earlier version tried to spot the
 * folder by listing that directory around anvil's start, but anvil makes it only when it first spills, later than that,
 * and the listing could catch another project's anvil. Now each run tells its own anvil where to spill (anvil's
 * `--cache-path`, a folder inside the run's own folder) and removes that folder once anvil has stopped: exact, and
 * nothing anyone else writes is touched. Proven with a real anvil on 2026-11-29: 800 blocks mined, 600 state files in
 * the given folder, none in ~/.foundry/anvil/tmp, and all 600 still there after a hard stop.
 */
import { rmSync } from "node:fs";
import { join } from "node:path";

/** The folder a run's anvil spills its states to: inside the run's own folder, given to anvil as `--cache-path`. */
export const anvilStatesDir = (runDir: string): string => join(runDir, "anvil-states");

/** Removes the run's spilled states, once its anvil has stopped (after a passing run and a failing one alike). */
export function removeAnvilStates(runDir: string): void {
  rmSync(anvilStatesDir(runDir), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
