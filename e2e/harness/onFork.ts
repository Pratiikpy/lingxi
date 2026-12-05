/**
 * The deployment record as it stands on the pinned fork (e2e/fork.json). The record names every Lingxi contract on X
 * Layer, and some were deployed after the block the fork is pinned at: on the fork their addresses hold no code. A
 * server handed such an address reads it and fails: from 9490ce74 the record named FounderEggs (block 77676681, the
 * fork is at 76250000), so every read of the numbers failed and /api/numbers answered 503 on every page that asks.
 * Each contract the record dates (`<name>Block`) after the fork's block is left out, with its block and transaction;
 * a spec that needs one deploys its own on the fork (VillageBook, the founder eggs, the season pass, the keepsakes).
 */
export function onFork<T extends Record<string, unknown>>(deployment: T, forkBlock: number): T {
  const later = Object.keys(deployment)
    .filter((k) => k.endsWith("Block") && typeof deployment[k] === "number" && (deployment[k] as number) > forkBlock)
    .map((k) => k.slice(0, -"Block".length))
    .filter((name) => name in deployment);
  const drop = new Set(later.flatMap((name) => [name, `${name}Block`, `${name}Tx`]));
  return Object.fromEntries(Object.entries(deployment).filter(([k]) => !drop.has(k))) as T;
}
