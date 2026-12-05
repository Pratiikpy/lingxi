/**
 * Reading one pet from X Layer for the open API (GET /api/v1/pets/:id and the MCP tool read_pet), fast and bounded
 * (HB1-2).
 *
 * Fast: every read the answer needs goes out at once, not one after another, and what the chain has settled for good is
 * kept and never read again. Two facts are write-once on chain: a pet's founder number (FounderEggs `_record` writes it
 * once; `crown` refuses a pet that has one) and the keepsake made for a pet on a day (Keepsakes `make` refuses a day
 * already made). Those are kept once they are non-zero. Everything else (owner, brain, day, log hash, name, picture)
 * can change at any block, so it is read every time: a kept answer can never be a wrong one. Requests for the same pet
 * that arrive while its read is out share that read.
 *
 * Bounded: an answer waits at most `deadlineMs` for X Layer, and at most `maxInFlight` pets are read at once (a read
 * still out after its deadline counts until the node lets go of it), so a slow node costs a clear "X Layer did not
 * answer" in seconds instead of a request that hangs until the tunnel gives up. Only the chain's own refusal (a revert:
 * the registry knows no such pet) is "no pet with that number"; a node that fails or is slow is never taken for it.
 */

import { BaseError, ContractFunctionRevertedError, type PublicClient } from "viem";
import {
  type Deployment,
  type FounderDeployment,
  type KeepsakeDeployment,
  KEEPSAKE_DAYS,
  founderNumbers,
  keepsakesAbi,
  readMetadata,
  readPet,
} from "@lingxi/chain";

/** The longest an answer waits for X Layer. */
export const PET_READ_DEADLINE_MS = 6_000;
/** The most pets read from X Layer at once. */
export const PET_READS_IN_FLIGHT = 8;
/** What a refusal for a slow or busy chain asks the caller to wait, in seconds. */
export const PET_READ_RETRY_S = 5;
/** The most pets whose settled facts are kept. */
const SETTLED_CAP = 10_000;

export type PetRead =
  | {
      ok: true;
      pet: Awaited<ReturnType<typeof readPet>>;
      meta: Awaited<ReturnType<typeof readMetadata>> | null;
      founder: number | null;
      keepsakes: Array<{ day: number; id: string }> | null;
    }
  | { ok: false; reason: "unknown" }
  | { ok: false; reason: "chainSlow" | "busy"; retryAfter: number };

/** Whether `e` is the contract's own refusal, as against a node that failed or did not answer. */
export function isRevert(e: unknown): boolean {
  return e instanceof BaseError && !!e.walk((x) => x instanceof ContractFunctionRevertedError);
}

interface Settled {
  founder?: number;
  keepsakes: Map<number, string>;
}

export interface PetReaderOptions {
  deadlineMs?: number;
  maxInFlight?: number;
}

export function createPetReader(
  chain: { pub: PublicClient; deployment: Deployment },
  opts: PetReaderOptions = {},
): { read(id: string): Promise<PetRead>; inFlight(): number } {
  const deadlineMs = opts.deadlineMs ?? PET_READ_DEADLINE_MS;
  const maxInFlight = opts.maxInFlight ?? PET_READS_IN_FLIGHT;
  const { pub, deployment } = chain;
  const keepsakesAt = (deployment as KeepsakeDeployment).keepsakes;
  const settled = new Map<string, Settled>();
  const out = new Map<string, Promise<PetRead>>();

  const settledOf = (id: string): Settled => {
    const s = settled.get(id) ?? { keepsakes: new Map() };
    // newest last, so the oldest is the first to go when the book is full
    settled.delete(id);
    settled.set(id, s);
    const oldest = settled.size > SETTLED_CAP ? settled.keys().next() : null;
    if (oldest && !oldest.done) settled.delete(oldest.value);
    return s;
  };

  async function founderOf(id: string, s: Settled): Promise<number | null> {
    if (!(deployment as FounderDeployment).founderEggs) return null;
    if (s.founder) return s.founder;
    const n = (await founderNumbers(pub, deployment, [BigInt(id)]))[id] ?? 0;
    if (n) s.founder = n;
    return n || null;
  }

  async function keepsakesOf(
    address: `0x${string}`,
    id: string,
    s: Settled,
  ): Promise<Array<{ day: number; id: string }>> {
    const open = KEEPSAKE_DAYS.filter((day) => !s.keepsakes.has(day));
    const got = await Promise.all(
      open.map((day) =>
        pub.readContract({ address, abi: keepsakesAbi, functionName: "made", args: [BigInt(id), BigInt(day)] }),
      ),
    );
    open.forEach((day, i) => {
      const made = got[i];
      if (made) s.keepsakes.set(day, made.toString());
    });
    return KEEPSAKE_DAYS.flatMap((day) => {
      const made = s.keepsakes.get(day);
      return made ? [{ day, id: made }] : [];
    });
  }

  async function readOnce(id: string): Promise<PetRead> {
    const s = settledOf(id);
    const petId = BigInt(id);
    // every read at once: the answer takes as long as the slowest, not the sum
    const [pet, meta, founder, keepsakes] = await Promise.allSettled([
      readPet(pub, deployment, petId),
      // the pet is answered without its name and picture when the registry's metadata cannot be read
      readMetadata(pub, deployment, petId),
      // its founder number on FounderEggs (plan 47, A3): an unread number is no number
      founderOf(id, s),
      // its growing-up keepsakes (plan 47, A5): null before they are deployed, or when they cannot be read
      keepsakesAt ? keepsakesOf(keepsakesAt, id, s) : Promise.resolve(null),
    ]);
    if (pet.status === "rejected") {
      if (isRevert(pet.reason)) return { ok: false, reason: "unknown" };
      throw pet.reason;
    }
    return {
      ok: true,
      pet: pet.value,
      meta: meta.status === "fulfilled" ? meta.value : null,
      founder: founder.status === "fulfilled" ? founder.value : null,
      keepsakes: keepsakes.status === "fulfilled" ? keepsakes.value : null,
    };
  }

  return {
    inFlight: () => out.size,
    async read(id) {
      let p = out.get(id);
      if (!p) {
        if (out.size >= maxInFlight) return { ok: false, reason: "busy", retryAfter: PET_READ_RETRY_S };
        p = readOnce(id);
        out.set(id, p);
        // the slot is given back when the node lets go of the read, not when the caller stops waiting
        p.then(
          () => out.delete(id),
          () => out.delete(id),
        );
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<PetRead>((resolve) => {
        timer = setTimeout(() => resolve({ ok: false, reason: "chainSlow", retryAfter: PET_READ_RETRY_S }), deadlineMs);
        timer.unref?.();
      });
      try {
        return await Promise.race([p, late]);
      } catch {
        // a node that failed is not a pet that does not exist
        return { ok: false, reason: "chainSlow", retryAfter: PET_READ_RETRY_S };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/** One reader per client, so the agent API and the MCP tools share their settled facts and their bound. */
const readers = new WeakMap<object, WeakMap<object, ReturnType<typeof createPetReader>>>();
export function petReaderFor(chain: { pub: PublicClient; deployment: Deployment }) {
  let byDeployment = readers.get(chain.pub);
  if (!byDeployment) readers.set(chain.pub, (byDeployment = new WeakMap()));
  let r = byDeployment.get(chain.deployment);
  if (!r) byDeployment.set(chain.deployment, (r = createPetReader(chain)));
  return r;
}
