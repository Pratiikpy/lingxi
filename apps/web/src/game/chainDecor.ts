/**
 * On-chain decor (plan 4.6): which shop pieces and keepsakes the player's wallets hold on X Layer, read again on
 * start and after every purchase or claim, and given to the home so they can be placed. A piece sold or sent away
 * leaves the home the next time this is read. Where the deployment has them, the season passes' pieces and courtyards
 * (plan 47 A4) and the growing-up keepsakes' frames and lock (A5) are read with them, their code fetched only then.
 */

import { piecesHeld } from "@lingxi/chain";
import { CHAIN_WEAR, PASS_DECOR, PASS_PIECES, syncChainDecor, syncChainWear, syncYard } from "@lingxi/world";
import { deployment, deviceWallets, publicClient, recordOf } from "./chain";
import { useDesigns } from "./designs";
import { framedKeepsakes } from "./frames";
import { useLive } from "./live";
import { KEEPSAKES_BUILT, PASSES_BUILT, keepsakesOn, onPiecesAsked, passWallet, passesOn } from "./passesHere";
import { useGame } from "./store";
import { useWorld } from "./world";

/** The wallets to read: every wallet that owns a pet on this device, the one connected to the market, and a pass's. */
export function chainWallets(extra?: string | null): `0x${string}`[] {
  const all = [
    ...deviceWallets(),
    ...(extra ? [extra.toLowerCase()] : []),
    ...(useDesigns.getState().wallet ? [useDesigns.getState().wallet!.toLowerCase()] : []),
    ...(passesOn() || keepsakesOn() ? [passWallet()].filter((w): w is string => !!w) : []),
  ];
  return [...new Set(all)].filter((w): w is `0x${string}` => /^0x[0-9a-f]{40}$/.test(w)).slice(0, 8);
}

/** The pass and keepsake pieces the last reading kept, held over when X Layer cannot be read this time. */
function lastPassPieces(): string[] {
  const w = useWorld.getState().world;
  return [
    ...(w.decor?.chainHeld ?? []).filter((id) => Object.hasOwn(PASS_DECOR, id)),
    ...(w.wardrobe?.chainHeld ?? []).filter(
      (id) => Object.hasOwn(PASS_PIECES, id) && !CHAIN_WEAR.some((p) => p.id === id),
    ),
  ];
}

/** What the passes and keepsakes give these wallets: pieces, and the seasons whose courtyard is open. */
async function passPieces(wallets: `0x${string}`[]): Promise<{ pieces: string[]; seasons: string[] | null }> {
  if (!passesOn() && !keepsakesOn()) return { pieces: [], seasons: [] };
  const active = useGame.getState().pet;
  const activePetId = active ? recordOf(active)?.petId : undefined;
  const [passes, keeps] = await Promise.all([
    PASSES_BUILT && passesOn()
      ? import("./passes").then((m) => m.passHoldings(wallets))
      : Promise.resolve({ pieces: [], seasons: [] }),
    KEEPSAKES_BUILT && keepsakesOn()
      ? import("./keepsakes").then((m) => m.keepsakeHoldings(wallets, activePetId))
      : Promise.resolve({ pieces: [] }),
  ]);
  // a reading that failed keeps what was last read (pieces, and the courtyard as it was)
  if (!passes || !keeps) return { pieces: lastPassPieces(), seasons: passes ? passes.seasons : null };
  return { pieces: [...passes.pieces, ...keeps.pieces], seasons: passes.seasons };
}

// a pass bought or a keepsake made asks for the pieces to be read again (passesHere.ts)
onPiecesAsked((wallet) => void syncChainPieces(wallet));

// a friend's home arriving with keepsake frames: their portraits are drawn from the chain by token id (plan 47 A5)
useLive.subscribe((s, before) => {
  if (s.homeDecor === before.homeDecor || !KEEPSAKES_BUILT || !keepsakesOn()) return;
  const ids = framedKeepsakes(s.homeDecor);
  if (!ids.length) return;
  void import("./keepsakes")
    .then((m) => m.showVisitedPortraits(ids))
    // the code could not be fetched: the frames keep their cream mount, and the next visit asks again
    .catch(() => undefined);
});

/** Read what the wallets hold and update the home and the wardrobe. Quietly keeps the last reading when X Layer cannot be read. */
export async function syncChainPieces(extra?: string | null): Promise<string[] | null> {
  const shop = !!deployment?.itemShop && !!deployment.items;
  if (!shop && !passesOn() && !keepsakesOn()) return null;
  const wallets = chainWallets(extra);
  try {
    const [held, more] = await Promise.all([
      shop && wallets.length ? piecesHeld(publicClient, deployment!, wallets) : Promise.resolve([]),
      wallets.length ? passPieces(wallets) : Promise.resolve({ pieces: [], seasons: [] }),
    ]);
    const all = [...held, ...more.pieces];
    const w = useWorld.getState().world;
    // decorations for the home (plan 4.6), limited outfits for the wardrobe (plan 4.9), and the courtyard (plan 47)
    let next = syncChainWear(syncChainDecor(w, all), all);
    if (more.seasons) next = syncYard(next, more.seasons);
    if (next !== w) useWorld.getState().setWorld(next);
    return all;
  } catch {
    return null;
  }
}
