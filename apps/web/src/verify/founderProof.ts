/**
 * What the proof page shows of a founder (plan 47 A3): its number, read from FounderEggs; the transaction that bought
 * its egg and the one that used it; and whether the colours its
 * on-chain picture is drawn in are the colours the game draws it in (its line's dawn palette for a founder, its line's
 * everyday palette otherwise), alongside the page's pixel-for-pixel check of the drawing itself.
 *
 * P47-9: the two transactions were found by scanning FounderEggs' events from its deploy block to the latest, and X
 * Layer's public RPCs refuse an eth_getLogs over more than 100 blocks, so after the first hundred blocks both always
 * read "not found". Lingxi's server indexes each founder with its transactions; the page takes those only as pointers,
 * reads each transaction's receipt from X Layer itself, and accepts it only when the receipt holds FounderEggs' own
 * event for this egg (and this pet). A pointer that is missing, wrong or unreachable is said as "not found".
 */
import { type Address, type Hex, type PublicClient, decodeEventLog, parseAbiItem } from "viem";
import { type FounderDeployment, founderNumbers, readFounderSale } from "@lingxi/chain";
import { ROLES, type Palette } from "@lingxi/art";
import { paletteOf } from "../scene/palette";
import { API_BASE } from "../game/apiBase";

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
  pointers?: (founder: number) => Promise<FounderPointers | null>,
): Promise<FounderProof | null> {
  if (!d.founderEggs) return null;
  const address = d.founderEggs as Address;
  const [numbers, sale] = await Promise.all([founderNumbers(pc, d, [petId]), readFounderSale(pc, d)]);
  const number = numbers[petId.toString()] ?? 0;
  const supply = sale?.supply ?? 0;
  if (!number) return { number: 0, supply, eggTx: null, usedTx: null, hatched: null };
  const egg = BigInt(number);
  // no server or no answer is no pointer: both transactions then read "not found", never as no transaction
  const hint = await (pointers ?? serverPointers)(number).catch(() => null);
  let usedTx: Hex | null = null;
  let hatched: boolean | null = null;
  let eggTx: Hex | null = null;
  if (hint?.usedTx) {
    const ev = await eventIn(pc, hint.usedTx, address, FOUNDED);
    const f = ev.find((e) => e.eggId === egg && e.petId === petId);
    if (f) [usedTx, hatched] = [hint.usedTx, f.hatched === true];
  }
  if (hint?.eggTx) {
    const covers = (e: Record<string, unknown>) => {
      const first = e.firstEgg as bigint;
      return first <= egg && egg < first + (e.quantity as bigint);
    };
    const [b, g] = await Promise.all([
      eventIn(pc, hint.eggTx, address, BOUGHT),
      eventIn(pc, hint.eggTx, address, GIFTED),
    ]);
    if (b.some(covers) || g.some(covers)) eggTx = hint.eggTx;
  }
  return { number, supply, eggTx, usedTx, hatched };
}

/** Where the server's index says a founder's two transactions are: pointers only, each checked on X Layer. */
export interface FounderPointers {
  usedTx: Hex | null;
  eggTx: Hex | null;
}

const TX = /^0x[0-9a-fA-F]{64}$/;

/** The server's founders' wall, read for one founder's transactions; null without a server or an answer. */
async function serverPointers(founder: number): Promise<FounderPointers | null> {
  if (!API_BASE) return null;
  const r = await fetch(`${API_BASE}/api/founders`, { signal: AbortSignal.timeout(15_000) });
  if (!r.ok) return null;
  const j = (await r.json()) as { founders?: Array<{ number: number; tx?: string; egg?: { tx?: string } | null }> };
  const f = j.founders?.find((x) => x.number === founder);
  if (!f) return null;
  return {
    usedTx: f.tx && TX.test(f.tx) ? (f.tx as Hex) : null,
    eggTx: f.egg?.tx && TX.test(f.egg.tx) ? (f.egg.tx as Hex) : null,
  };
}

/** The arguments of each `event` that `address` itself emitted in transaction `tx`, read from its receipt on X Layer. */
async function eventIn(
  pc: PublicClient,
  tx: Hex,
  address: Address,
  event: typeof FOUNDED | typeof BOUGHT | typeof GIFTED,
): Promise<Array<Record<string, unknown>>> {
  // a receipt the chain cannot give is a pointer not accepted: the row says "not found"
  const r = await pc.getTransactionReceipt({ hash: tx }).catch(() => null);
  if (!r || r.status !== "success") return [];
  return r.logs.flatMap((l) => {
    if (l.address.toLowerCase() !== address.toLowerCase()) return [];
    try {
      const d = decodeEventLog({ abi: [event], data: l.data, topics: l.topics, strict: true });
      return [d.args as Record<string, unknown>];
    } catch {
      // another event of the same contract in the same transaction
      return [];
    }
  });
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
