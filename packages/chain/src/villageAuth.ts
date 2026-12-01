/**
 * Row V, the village pet (BUILD-STATUS 399): who proposed and who voted. A request is signed (EIP-191) by the player's
 * voter key, an EVM key made in the browser with no funds, over the exact text @lingxi/game's villageMessage builds:
 * the act, the week, the payload's hash, a nonce and the time. A vote for a pet kept on X Layer may also carry its
 * keeper's signature over the same text; the server then reads PetRegistry.isKeeper to mark the vote verified. The
 * server refuses a nonce it has seen (its own nonce book); this module checks only what the request itself proves.
 */
import { villageMessage } from "@lingxi/game";
import { type Address, type Hex, isAddress, isHex, recoverMessageAddress } from "viem";

export type VillageKind = "hello" | "propose" | "vote" | "care";

export interface SignedVillage {
  kind: VillageKind;
  week: number;
  /** the request's body, as the exact JSON text that was signed */
  payload: string;
  auth: { signer: Address; nonce: string; time: number; signature: Hex };
  /** for a verified vote: a keeper of the pet named in the payload, signing the same text */
  keeper?: { signer: Address; signature: Hex };
}

export type VillageCheck =
  | { ok: true; voter: Address; keeper: Address | null }
  | { ok: false; reason: "malformed" | "expired" | "badSignature" | "badKeeper" };

/** How old a signed request may be, and how far ahead of the server's clock. */
const MAX_AGE_S = 10 * 60;
const MAX_AHEAD_S = 60;

type Signer = { address: Address; signMessage: (m: { message: string }) => Promise<Hex> };

const textOf = (s: Pick<SignedVillage, "kind" | "week" | "payload" | "auth">) =>
  villageMessage({ kind: s.kind, week: s.week, payload: s.payload, nonce: s.auth.nonce, time: s.auth.time });

/** Signs a proposal or a vote with the voter's key. */
export async function signVillage(
  signer: Signer,
  kind: VillageKind,
  week: number,
  body: unknown,
  now = Date.now(),
): Promise<SignedVillage> {
  const payload = JSON.stringify(body);
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  const time = Math.floor(now / 1000);
  const signature = await signer.signMessage({ message: villageMessage({ kind, week, payload, nonce, time }) });
  return { kind, week, payload, auth: { signer: signer.address, nonce, time, signature } };
}

/** Adds a keeper's signature over the same request, making a vote for a kept pet verifiable. */
export async function addKeeper(signer: Signer, s: SignedVillage): Promise<SignedVillage> {
  return { ...s, keeper: { signer: signer.address, signature: await signer.signMessage({ message: textOf(s) }) } };
}

function shaped(v: unknown): v is SignedVillage {
  if (!v || typeof v !== "object") return false;
  const s = v as Record<string, unknown>;
  const a = s.auth as Record<string, unknown> | undefined;
  const k = s.keeper as Record<string, unknown> | undefined;
  return (
    (s.kind === "hello" || s.kind === "propose" || s.kind === "vote" || s.kind === "care") &&
    Number.isSafeInteger(s.week) &&
    typeof s.payload === "string" &&
    s.payload.length <= 4_096 &&
    !!a &&
    typeof a.signer === "string" &&
    isAddress(a.signer) &&
    typeof a.nonce === "string" &&
    /^[0-9a-f]{32}$/.test(a.nonce) &&
    Number.isSafeInteger(a.time) &&
    typeof a.signature === "string" &&
    isHex(a.signature) &&
    (k === undefined ||
      (typeof k.signer === "string" && isAddress(k.signer) && typeof k.signature === "string" && isHex(k.signature)))
  );
}

async function signedBy(text: string, signature: Hex, who: Address): Promise<boolean> {
  try {
    return (await recoverMessageAddress({ message: text, signature })).toLowerCase() === who.toLowerCase();
  } catch {
    return false;
  }
}

/** Checks a signed request as it arrives: its shape, its age, and that each signature is its signer's. */
export async function checkVillage(v: unknown, now = Date.now()): Promise<VillageCheck> {
  if (!shaped(v)) return { ok: false, reason: "malformed" };
  const age = Math.floor(now / 1000) - v.auth.time;
  if (age > MAX_AGE_S || age < -MAX_AHEAD_S) return { ok: false, reason: "expired" };
  const text = textOf(v);
  if (!(await signedBy(text, v.auth.signature, v.auth.signer))) return { ok: false, reason: "badSignature" };
  if (v.keeper && !(await signedBy(text, v.keeper.signature, v.keeper.signer)))
    return { ok: false, reason: "badKeeper" };
  return { ok: true, voter: v.auth.signer, keeper: v.keeper?.signer ?? null };
}
