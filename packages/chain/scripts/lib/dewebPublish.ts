/**
 * The order a DeWEB publish sends a build's files in (R85): every file the pages load first, the pages last.
 *
 * A page names the build's hashed bundles. Files were sent in path order, so `404.html` and `agents.html` went up before
 * the `assets/` they load: a publish that stopped part way (the wallet out of gas, a node that dropped) left those pages
 * on chain naming bundles that never arrived. With the pages last, a stop before the pages leaves the old pages naming
 * the old bundles, which stay on chain until every new file is up and the stale ones are removed, so the copy keeps
 * working as the old build, and a rerun finishes from the file it reached.
 *
 * R107: a page larger than one chunk (the front page, the game's and the proof page's are two each) is cut short on
 * chain between its chunks, so a stop inside the pages would leave that page broken until a rerun. The likeliest stop
 * is the wallet running dry, so the pages are priced before the first is sent, and the publish stops there, the old
 * build whole, unless the wallet holds their cost with a margin (canAffordPages). A node that drops mid-page is still
 * possible: each send is tried four times, and a rerun finishes the page from the chunk it reached.
 */
export const isPage = (path: string): boolean => path.endsWith(".html");

export function uploadOrder<T extends { path: string }>(files: readonly T[]): T[] {
  return [...files.filter((f) => !isPage(f.path)), ...files.filter((f) => isPage(f.path))];
}

/** What the sites contract's `fileInfo` gives: size, content type, sha256, when updated, chunk count. */
export type FileInfo = readonly [number, string, `0x${string}`, number, bigint];

/**
 * Whether a path holds no file (R85): `fileInfo` of a removed or never-written path is all zeros. A removal whose answer
 * the node lost may still have landed, and its retry then reverts on a file already gone; the publish asks this before
 * calling that a failure.
 */
export function isGone(info: FileInfo): boolean {
  return info[0] === 0 && info[4] === 0n && /^0x0*$/.test(info[2]);
}

/** R107: how much more than the pages' priced cost the wallet must hold before the first page is sent. */
export const PAGES_MARGIN_PCT = 25n;

/** Whether `balance` (wei) holds the pages' `cost` (wei) and the margin over it. */
export function canAffordPages(balance: bigint, cost: bigint, marginPct = PAGES_MARGIN_PCT): boolean {
  return balance * 100n >= cost * (100n + marginPct);
}
