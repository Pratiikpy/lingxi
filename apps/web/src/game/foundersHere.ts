/**
 * Whether the site plays against a deployment with the founder eggs (plan 47 A3). Every founder screen outside the game
 * asks this first: before the contracts are on X Layer none of them shows (the landing card, the Clearing's plaque),
 * and no founder code is fetched. A build-time constant (vite.config.ts `foundersOnBuild`, chosen from the deployment
 * the build plays against), so the landing page learns it without loading the game's network code (P3).
 */
declare const __FOUNDERS_ON__: boolean | undefined;

export const foundersOnSite = (): boolean => typeof __FOUNDERS_ON__ !== "undefined" && __FOUNDERS_ON__ === true;
