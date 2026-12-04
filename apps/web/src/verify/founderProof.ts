/**
 * What the proof page shows of a founder (plan 47 A3): its number, read from FounderEggs; the transaction that bought
 * its egg and the one that used it, both found among FounderEggs' own events on X Layer; and whether the colours its
 * on-chain picture is drawn in are the colours the game draws it in (its line's dawn palette for a founder, its line's
 * everyday palette otherwise), alongside the page's pixel-for-pixel check of the drawing itself.
 */
import { type Address, type Hex, type PublicClient, parseAbiItem } from "viem";
import { type FounderDeployment, founderNumbers, readFounderSale } from "@lingxi/chain";
import { ROLES, type Palette } from "@lingxi/art";
import { paletteOf } from "../scene/palette";

export interface FounderProof {
  /** the founder number, 0 when the pet is not a founder */
  number: number;
  supply: number;
  /** the transaction that bought (or gave) its egg, when found */
  eggTx: Hex | null;
  /** the transaction that hatched or crowned the pet with it, when found */
  usedTx: Hex | null;
  /** hatched from the egg, or crowned after it was kept */
  hatched: boolean | null;
}

const FOUNDED = parseAbiItem(
  "event Founded(uint256 indexed eggId, uint256 indexed petId, address indexed owner, bool hatched)",
);
const BOUGHT = parseAbiItem(
  "event Bought(address indexed buyer, uint256 firstEgg, uint256 quantity, uint256 paid, uint8 way)",
);
const GIFTED = parseAbiItem("event Gifted(address indexed to, uint256 firstEgg, uint256 quantity)");

/** A pet's founder proof, or null when the deployment has no founder eggs. Each transaction is null if not found. */
export async function readFounderProof(
  pc: PublicClient,
  d: FounderDeployment,
  petId: bigint,
): Promise<FounderProof | null> {
  if (!d.founderEggs) return null;
  const address = d.founderEggs as Address;
  const [numbers, sale] = await Promise.all([founderNumbers(pc, d, [petId]), readFounderSale(pc, d)]);
  const number = numbers[petId.toString()] ?? 0;
  const supply = sale?.supply ?? 0;
  if (!number) return { number: 0, supply, eggTx: null, usedTx: null, hatched: null };
  const fromBlock = BigInt(d.founderEggsBlock ?? 0);
  const egg = BigInt(number);
  let usedTx: Hex | null = null;
  let hatched: boolean | null = null;
  let eggTx: Hex | null = null;
  try {
    const used = await pc.getLogs({
      address,
      event: FOUNDED,
      args: { eggId: egg, petId },
      fromBlock,
      toBlock: "latest",
    });
    const u = used[0];
    if (u) {
      usedTx = u.transactionHash;
      hatched = u.args.hatched ?? null;
    }
  } catch {
    // a node that will not search this far is said as "not found", never as no transaction
  }
  try {
    const [bought, gifted] = await Promise.all([
      pc.getLogs({ address, event: BOUGHT, fromBlock, toBlock: "latest" }),
      pc.getLogs({ address, event: GIFTED, fromBlock, toBlock: "latest" }),
    ]);
    const hit = [...bought, ...gifted].find((l) => {
      const first = l.args.firstEgg ?? 0n;
      const q = l.args.quantity ?? 0n;
      return first <= egg && egg < first + q;
    });
    eggTx = hit?.transactionHash ?? null;
  } catch {
    // as above
  }
  return { number, supply, eggTx, usedTx, hatched };
}

/** The colour of each role in a PetLook picture's style block, as `#rrggbb` (alpha as PetLook writes it, if any). */
export function styleColours(svg: string): Partial<Record<string, string>> {
  const style = /<style>([\s\S]*?)<\/style>/.exec(svg)?.[1] ?? "";
  const out: Partial<Record<string, string>> = {};
  for (const m of style.matchAll(/\.c(\d+)\{fill:#([0-9A-Fa-f]{6})(?:;fill-opacity:\.(\d\d))?\}/g)) {
    const role = ROLES[Number(m[1])];
    if (role && m[2]) out[role] = `#${m[2].toLowerCase()}${m[3] ? `@${m[3]}` : ""}`;
  }
  return out;
}

/** A palette written as PetLook writes it, for comparing with a picture's style block. */
export function writtenAs(p: Palette): Partial<Record<string, string>> {
  const out: Partial<Record<string, string>> = {};
  for (const [role, c] of Object.entries(p)) {
    const hex = c.slice(1, 7).toLowerCase();
    const alpha = c.length === 9 ? parseInt(c.slice(7, 9), 16) : 255;
    const pct = Math.floor((alpha * 100 + 127) / 255);
    out[role] = alpha === 255 ? `#${hex}` : `#${hex}@${String(pct).padStart(2, "0")}`;
  }
  return out;
}

/**
 * Whether a grown pet's on-chain picture is drawn in the colours the game gives it: every role the picture uses has the
 * game's colour for that role. Undefined for an egg (an egg's spots are its own palette) or a picture with no styles.
 */
export function coloursSame(
  svg: string,
  line: "gentle" | "bold" | "curious",
  founder: number,
  stage: number,
  usedRoles: ReadonlySet<string>,
): boolean | undefined {
  if (stage === 0) return undefined;
  const got = styleColours(svg);
  if (!Object.keys(got).length) return undefined;
  const want = writtenAs(paletteOf(line, founder));
  return [...usedRoles].every((r) => r === "." || got[r] === want[r]);
}
