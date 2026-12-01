/**
 * Row V, the village pet (BUILD-STATUS 399): a week's close, one step at a time, each kept in the store the moment it
 * is done, so a crash or a restart resumes where it stopped and never repeats a step that spends:
 *
 *   1. freeze: the tally file and its hash, the winner, the lessons after it (store.freeze, once);
 *   2. tape out the new brain (only when someone won): the block it began at is kept first and the transaction as soon
 *      as it is sent, so after a crash in between, a circuit already minted is found rather than paid for again, and a
 *      transaction still in flight is waited for; a tape-out that reverted is sent again;
 *   3. read the circuit from that transaction's receipt, and check the netlist on chain is the one compiled here;
 *   4. record the week in VillageBook, unless the book already has it (a crash after sending);
 *   5. store the tally file on TapeRelay, when a storage key is set up;
 *   6. done: the village brain becomes this week's.
 *
 * A week no one won keeps the brain; it is still recorded once a brain exists, so the history has every week. The
 * chain is reached through `CloseIo`, built from the village signer's key in boot/village.ts.
 */
import { compileProgram, netlistBytes } from "@lingxi/brain";
import { villageProgram } from "@lingxi/game";
import type { VillageStore } from "./village";

export interface CloseIo {
  processor: `0x${string}`;
  /** the chain's latest block */
  block: () => Promise<bigint>;
  /** whether the village signer has transactions sent and not yet mined */
  pending: () => Promise<boolean>;
  /** a circuit minted to the village signer since `from` whose netlist is `bytes` (a tape-out already paid for) */
  minted: (bytes: Uint8Array, from: bigint) => Promise<bigint | null>;
  /** sends the tape-out of `bytes` from the village signer and returns its transaction at once */
  tapeOut: (bytes: Uint8Array, nands: number, latches: number) => Promise<string>;
  /** waits for a tape-out's receipt, reads the circuit it minted, checks its netlist is `bytes`; the circuit id */
  circuitFromTx: (tx: string, bytes: Uint8Array) => Promise<bigint>;
  /** whether VillageBook already has this week */
  recorded: (week: number) => Promise<boolean>;
  record: (week: number, processor: `0x${string}`, circuitId: bigint, sha: `0x${string}`) => Promise<string>;
  /** stores the tally file on TapeRelay; absent when no storage key is set up */
  store?: (tally: string, week: number) => Promise<string>;
}

/** A tape-out that was mined and reverted: nothing was minted, so it may be sent again. */
export class TapeReverted extends Error {}

export async function runClose(store: VillageStore, no: number, io: CloseIo): Promise<void> {
  let c = store.freeze(no);
  if (c.done) return;
  const net = compileProgram(villageProgram(c.lessons ?? []));
  const bytes = netlistBytes(net);
  if (c.winner) {
    if (!c.circuitId && !c.tapeTx && c.tapeFrom) {
      // a tape-out was begun and its hash never kept (a crash): what it paid for is found, never paid for twice
      const found = await io.minted(bytes, BigInt(c.tapeFrom));
      if (found !== null) c = store.step(no, { circuitId: String(found), tapeTx: "found" });
      else if (await io.pending()) throw new Error(`week ${no}: the signer still has a transaction in flight; waiting`);
    }
    if (!c.circuitId && !c.tapeTx) {
      c = store.step(no, { tapeFrom: String(await io.block()) });
      c = store.step(no, { tapeTx: await io.tapeOut(bytes, net.gates.length, net.latches.length) });
    }
    if (!c.circuitId && c.tapeTx) {
      try {
        c = store.step(no, { circuitId: String(await io.circuitFromTx(c.tapeTx, bytes)) });
      } catch (e) {
        // reverted on chain: nothing was minted, so the next pass sends it again; anything else is tried again as it is
        if (e instanceof TapeReverted) store.step(no, { tapeTx: undefined, tapeFrom: undefined });
        throw e;
      }
    }
  } else if (!c.circuitId) {
    // no one won: the brain stays the one before, if there is one
    const before = store.view().circuitId;
    if (before) c = store.step(no, { circuitId: before });
  }
  if (c.circuitId && !c.recordTx && c.sha) {
    const recordTx = (await io.recorded(no))
      ? "already"
      : await io.record(no, io.processor, BigInt(c.circuitId), c.sha);
    c = store.step(no, { recordTx });
  }
  if (!c.manifest && io.store && c.tally) c = store.step(no, { manifest: await io.store(c.tally, no) });
  store.step(no, { done: true });
}
