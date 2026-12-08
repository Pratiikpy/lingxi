/**
 * Growing-up keepsakes in the browser (plan 47 A5, BUILD-STATUS 404): each kept pet's three days as Keepsakes on X Layer
 * counts them (from the pet's `born` on chain), making one with the wallet that owns the pet (the founders' purchase
 * pattern: read again, refuse before signing, then confirm), a keepsake's page and portrait exactly as the chain draws
 * them, and what the player's wallets hold: each day's frame for the home (with its portrait) and, for a 百日
 * keepsake, the 长命锁 to wear. A keepsake cannot be moved, so whoever holds one made it.
 *
 * Loaded only where the deployment has the keepsakes and a keepsake screen opens or the chain pieces are read (P3).
 */
import { create } from "zustand";
import { type Address, hexToString } from "viem";
import {
  KEEPSAKE_DAYS,
  type KeepsakeDay,
  type KeepsakeDayState,
  type KeepsakeDeployment,
  keepsakeDays,
  keepsakePage,
  keepsakeMadeFrom,
  keepsakesAbi,
  makeKeepsake,
  paidReceipt,
  readName,
} from "@lingxi/chain";
import type { Pet } from "@lingxi/game";
import { accountOf, connectWallet } from "./chainHelpers";
import { records, petKey } from "./chainRecords";
import { deployment, publicClient } from "./network";
import { useFrames } from "./frames";
import { askPieces } from "./passesHere";

const keepDeployment = (): KeepsakeDeployment | undefined => deployment as KeepsakeDeployment | undefined;

/** A keepsake a wallet holds: its token, the pet it is of and the day. */
export interface HeldKeepsake {
  id: bigint;
  petId: string;
  day: KeepsakeDay;
}

interface KeepsakeState {
  /** each kept pet's three days, by chain pet id */
  days: Record<string, KeepsakeDayState[]>;
  reading: Record<string, "reading" | "ok" | "error">;
  /** keepsakes the player's wallets hold, as last read */
  held: HeldKeepsake[];
  /** pages as the chain drew them, by token id */
  pages: Record<string, string>;
}

export const useKeepsakes = create<KeepsakeState>(() => ({ days: {}, reading: {}, held: [], pages: {} }));

/** Read a kept pet's three days from Keepsakes (nothing is signed). Keeps the last reading when X Layer cannot answer. */
export async function readDays(pet: Pet): Promise<KeepsakeDayState[] | null> {
  const d = keepDeployment();
  const r = records[petKey(pet)];
  if (!d?.keepsakes || !r || !/^\d{1,20}$/.test(r.petId)) return null;
  useKeepsakes.setState((s) => ({ reading: { ...s.reading, [r.petId]: s.days[r.petId] ? "ok" : "reading" } }));
  try {
    const days = await keepsakeDays(publicClient, d, BigInt(r.petId), r.bornChain);
    useKeepsakes.setState((s) => ({
      days: { ...s.days, [r.petId]: days },
      reading: { ...s.reading, [r.petId]: "ok" },
    }));
    return days;
  } catch {
    useKeepsakes.setState((s) => ({ reading: { ...s.reading, [r.petId]: "error" } }));
    return null;
  }
}

/**
 * The pet's name as X Layer holds it (PetLook), which a keepsake's page carries for good: "" when none was claimed (the
 * page then says "Lingxi #<id>"), null when X Layer cannot answer or the deployment has no names (P47-3).
 */
export async function chainNameOf(petId: string): Promise<string | null> {
  if (!deployment?.look) return null;
  try {
    return await readName(publicClient, deployment, BigInt(petId));
  } catch {
    return null;
  }
}

/** A keepsake's page, exactly as the chain draws it, read once and kept for the visit. */
export async function pageOf(id: bigint): Promise<string> {
  const d = keepDeployment();
  if (!d?.keepsakes) throw new Error("failed");
  const kept = useKeepsakes.getState().pages[String(id)];
  if (kept) return kept;
  const svg = await keepsakePage(publicClient, d, id);
  useKeepsakes.setState((s) => ({ pages: { ...s.pages, [String(id)]: svg } }));
  return svg;
}

/** The chain's own portrait of a keepsake (Keepsakes.portraitOf), an SVG document. */
async function portraitOf(id: bigint): Promise<string> {
  const d = keepDeployment();
  if (!d?.keepsakes) throw new Error("failed");
  const bytes = await publicClient.readContract({
    address: d.keepsakes,
    abi: keepsakesAbi,
    functionName: "portraitOf",
    args: [id],
  });
  return hexToString(bytes);
}

/**
 * Make a kept pet's keepsake of `day` at the price on screen. The pet must be kept by a wallet (not this device's own
 * key), the wallet that opens must be that one, and the day must be open with a save on or after it: each is checked
 * against the chain before anything is signed. Returns the transaction and the keepsake's token.
 */
export async function makeOne(
  pet: Pet,
  day: KeepsakeDay,
  shownPrice: bigint,
  onStep: (s: "wallet" | "confirm") => void,
): Promise<{ tx: string; id: bigint }> {
  const d = keepDeployment();
  const r = records[petKey(pet)];
  if (!d?.keepsakes || !r) throw new Error("failed");
  if (r.device) throw new Error("deviceKept");
  onStep("wallet");
  const wallet = await connectWallet();
  const who = accountOf(wallet).address;
  if (who.toLowerCase() !== r.owner.toLowerCase()) throw new Error("otherWallet");
  const days = await keepsakeDays(publicClient, d, BigInt(r.petId), r.bornChain);
  useKeepsakes.setState((s) => ({ days: { ...s.days, [r.petId]: days } }));
  const state = days.find((x) => x.day === day);
  if (!state) throw new Error("BadDay()");
  if (state.made !== null) throw new Error("AlreadyMade()");
  if (state.price !== shownPrice) throw new Error("PriceMoved()");
  const block = await publicClient.getBlock();
  if (Number(block.timestamp) < state.readyAt) throw new Error("TooEarly()");
  // the contract keeps the latest save's day: a save on or after the keepsake's day must have been made
  if (r.lastDay < day) throw new Error("NotSaved()");
  onStep("confirm");
  const out = await makeKeepsake(publicClient, wallet, d, BigInt(r.petId), day, state.price);
  await readDays(pet);
  askPieces(who);
  return out;
}

/** How long a keepsake X Layer has not confirmed yet is followed after the row has said so (HB8-18). */
const FOLLOW_MS = 10 * 60_000;

/**
 * A keepsake sent and not confirmed yet (StillPending, HB8-18), followed until X Layer confirms it: its token, or null
 * when it was turned down or still not confirmed. The pet's days are read again either way.
 */
export async function followKeepsake(pet: Pet, tx: string): Promise<bigint | null> {
  const d = keepDeployment();
  if (!d?.keepsakes) return null;
  try {
    const id = keepsakeMadeFrom(
      await paidReceipt(publicClient, tx as `0x${string}`, "keepsake", { waitMs: FOLLOW_MS }),
      d.keepsakes,
    );
    const owner = records[petKey(pet)]?.owner;
    if (owner) askPieces(owner);
    return id;
  } catch {
    return null;
  } finally {
    await readDays(pet);
  }
}

/** The most keepsakes read one by one; past it only the pets on this device are asked about. */
const SCAN_MOST = 2_000;

/**
 * The keepsakes the wallets hold (a keepsake cannot be moved, so these are the ones they made), and what they give: a
 * frame for each day held and, for a 百日, the 长命锁. Each frame's portrait is read from the chain and kept for the
 * scene. Null when X Layer cannot answer.
 */
export async function keepsakeHoldings(
  wallets: readonly Address[],
  activePetId?: string,
): Promise<{ pieces: string[] } | null> {
  const d = keepDeployment();
  if (!d?.keepsakes || wallets.length === 0) return { pieces: [] };
  const address = d.keepsakes;
  const mine = new Set(wallets.map((w) => w.toLowerCase()));
  try {
    const next = Number(await publicClient.readContract({ address, abi: keepsakesAbi, functionName: "nextId" }));
    let ids: bigint[];
    if (next - 1 <= SCAN_MOST) ids = Array.from({ length: Math.max(0, next - 1) }, (_, i) => BigInt(i + 1));
    else {
      const pets = Object.values(records)
        .map((r) => r.petId)
        .filter((p) => /^\d{1,20}$/.test(p));
      const made = await publicClient.multicall({
        allowFailure: false,
        contracts: pets.flatMap((p) =>
          KEEPSAKE_DAYS.map((day) => ({
            address,
            abi: keepsakesAbi,
            functionName: "made" as const,
            args: [BigInt(p), BigInt(day)] as const,
          })),
        ),
      });
      ids = (made as bigint[]).filter((x) => x > 0n);
    }
    if (!ids.length) {
      useKeepsakes.setState({ held: [] });
      useFrames.getState().choose({});
      return { pieces: [] };
    }
    const owners = (await publicClient.multicall({
      allowFailure: false,
      contracts: ids.map((id) => ({ address, abi: keepsakesAbi, functionName: "ownerOf" as const, args: [id] })),
    })) as Address[];
    const ours = ids.filter((_, i) => mine.has((owners[i] ?? "").toLowerCase()));
    const pages = ours.length
      ? await publicClient.multicall({
          allowFailure: false,
          contracts: ours.map((id) => ({ address, abi: keepsakesAbi, functionName: "page" as const, args: [id] })),
        })
      : [];
    const held: HeldKeepsake[] = ours.map((id, i) => {
      const p = pages[i] as { petId: bigint; day: number };
      return { id, petId: String(p.petId), day: p.day as KeepsakeDay };
    });
    useKeepsakes.setState({ held });
    // each day's frame shows the active pet's keepsake of that day, else the first held; the choice is shared with the
    // home, so a friend who visits sees the same keepsake once the server has checked it on chain
    const chosen: Record<string, string> = {};
    for (const day of KEEPSAKE_DAYS) {
      const of = held.filter((k) => k.day === day);
      const pick = of.find((k) => k.petId === activePetId) ?? of[0];
      if (!pick) continue;
      const frame = `frame-${day}`;
      chosen[frame] = String(pick.id);
      if (useFrames.getState().portraits[frame]?.id === String(pick.id)) continue;
      void portraitOf(pick.id)
        .then((svg) => useFrames.getState().setPortrait(frame, String(pick.id), svg))
        // the frame stays drawn with its cream mount until a later reading brings the portrait
        .catch(() => undefined);
    }
    useFrames.getState().choose(chosen);
    const days = new Set(held.map((k) => k.day));
    return {
      pieces: [...[...days].map((day) => `frame-${day}`), ...(days.has(100) ? ["longevity-lock"] : [])],
    };
  } catch {
    return null;
  }
}

/** The most portraits a friend's home can ask for: a frame for each day, in the home and in its courtyard. */
const VISIT_MOST = 6;

/**
 * The portraits for a friend's frames, drawn from the chain by each keepsake's token id (Keepsakes.portraitOf), as the
 * owner's own are. The server has already checked each keepsake against the friend's linked wallets; the picture
 * itself comes from X Layer, never from the server or the friend. A portrait already read is not read again; one the
 * chain cannot give now leaves the frame's cream mount, and is asked for again on the next visit.
 */
export function showVisitedPortraits(ids: readonly string[]): void {
  if (!keepDeployment()?.keepsakes) return;
  const have = useFrames.getState().byKeepsake;
  const want = [...new Set(ids.filter((id) => /^[1-9][0-9]{0,19}$/.test(id) && !have[id]))].slice(0, VISIT_MOST);
  for (const id of want)
    void portraitOf(BigInt(id))
      .then((svg) => useFrames.getState().setKeepsakePortrait(id, svg))
      // X Layer cannot give it now: the frame keeps its cream mount, and the next visit asks again
      .catch(() => undefined);
}
