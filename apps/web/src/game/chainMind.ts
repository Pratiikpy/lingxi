/**
 * The chain store's actions for the pet's own mind on X Layer: taping it out with the player's wallet or through the
 * relayer, and its log (P7: out of chain.ts, which composes them).
 */
import { type Deployment, StillPending, quoteTapeout, setBrainOnChain, tapeOutYourself } from "@lingxi/chain";
import { compileProgram, netlistBytes } from "@lingxi/brain";
import { logSegments, petCard, ruleSkillIds } from "@lingxi/game";
import { relayBrain, relayChild, relayInstinct, signRelayRequest } from "./api";
import { diaryBody } from "./requests";
import { programFor } from "./store";
import { mindKey, petKey, records, store, activeRecord } from "./chainRecords";
import { chainReason } from "./chainRefusals";
import { connectWallet, relaySigner, accountOf } from "./chainHelpers";
import type { StoreApi } from "zustand";
import type { ChainState } from "./chain";

import { deployment as networkDeployment, publicClient } from "./network";
import { followSent, following, sentTx, withFollow } from "./sent";
// a module constant of its own, so a check for it narrows it inside the closures below
const deployment: Deployment | undefined = networkDeployment;

export function mindActions(
  set: StoreApi<ChainState>["setState"],
): Pick<ChainState, "quoteSelf" | "selfTape" | "updateMind" | "exportLog"> {
  return {
    quoteSelf: async (pet) => {
      if (!deployment || pet.family) return null;
      set({ busy: "connecting", error: null });
      try {
        const wallet = await connectWallet();
        const net = compileProgram(programFor(pet.line, pet.lessons, pet.instincts ?? 0, pet.growth));
        const q = await quoteTapeout(
          publicClient,
          deployment.processor,
          accountOf(wallet).address,
          net.gates.length,
          net.latches.length,
          netlistBytes(net).length,
        );
        set({ busy: "idle" });
        return q;
      } catch (e) {
        set({ busy: "idle", error: chainReason(e) });
        return null;
      }
    },
    selfTape: async (pet, q, onStep) => {
      const record = records[petKey(pet)];
      if (!deployment || !record || pet.family) return false;
      set({ busy: "taping", error: null });
      try {
        const wallet = await connectWallet();
        const bytes = netlistBytes(compileProgram(programFor(pet.line, pet.lessons, pet.instincts ?? 0, pet.growth)));
        const { brainId } = await tapeOutYourself(publicClient, wallet, deployment.processor, bytes, q, onStep);
        onStep("setBrain");
        set({ busy: "saving" });
        const dep = deployment;
        await withFollow(
          () => setBrainOnChain(publicClient, wallet, dep, BigInt(record.petId), dep.processor, brainId),
          following(set, "brain"),
        );
        const key = mindKey(pet.lessons, pet.instincts);
        store(pet, { ...record, brains: { ...(record.brains ?? {}), [key]: brainId.toString() }, brainKey: key });
        set({ record: activeRecord(), busy: "idle" });
        return true;
      } catch (e) {
        // HB8-18: a tape-out step (an allowance, transistors, the tape-out) sent and not confirmed yet: said so and
        // followed, the panel busy. Once it lands the next press goes on from there, quoted afresh, so nothing already
        // bought is paid for twice
        const tx = sentTx(e);
        if (tx && !(e instanceof StillPending && e.what === "brain")) {
          set({ busy: "taping", error: "sentPending" });
          const mined = await followSent(tx, "tapeout");
          set({
            busy: "idle",
            error: mined?.status === "success" ? "tapeStepDone" : mined ? "revertedOnChain" : "sentStill",
          });
          return false;
        }
        set({ busy: "idle", error: chainReason(e) });
        return false;
      }
    },
    updateMind: async (pet) => {
      const record = records[petKey(pet)];
      if (!deployment || !record) return;
      set({ busy: "connecting", error: null });
      try {
        const key = mindKey(pet.lessons, pet.instincts, pet.outside, ruleSkillIds(pet.growth));
        let brainId = record.brains?.[key];
        if (!brainId) {
          set({ busy: "taping" });
          // a child's mind is both halves, REF'd by a new child circuit
          const { outside: _o, ...plain } = pet;
          const ownKey = mindKey(pet.lessons, pet.instincts, undefined, ruleSkillIds(pet.growth));
          let ownId = record.brains?.[ownKey];
          if (!ownId) {
            const signer = await relaySigner(record.petId);
            const r = pet.family
              ? await relayChild(await signRelayRequest(signer, "child", record.petId, { card: petCard(plain) }))
              : await relayBrain(
                  await signRelayRequest(signer, "brain", record.petId, {
                    line: pet.line,
                    lessons: pet.lessons,
                    ...(pet.instincts ? { instincts: pet.instincts } : {}),
                    skills: ruleSkillIds(pet.growth),
                  }),
                );
            if (!r.ok) throw new Error(r.reason);
            ownId = r.brainId;
          }
          brainId = ownId;
          // an owned instinct: a circuit that REFs the pet's own brain and the owned one
          if (pet.outside) {
            const r = await relayInstinct(
              await signRelayRequest(await relaySigner(record.petId), "instinct", record.petId, {
                own: ownId,
                processor: pet.outside.processor,
                id: pet.outside.id,
              }),
            );
            if (!r.ok) throw new Error(r.reason);
            brainId = r.brainId;
          }
        }
        const wallet = await connectWallet();
        set({ busy: "saving" });
        const dep = deployment;
        await withFollow(
          () => setBrainOnChain(publicClient, wallet, dep, BigInt(record.petId), dep.processor, BigInt(brainId)),
          following(set, "brain"),
        );
        const next = { ...record, brains: { ...(record.brains ?? {}), [key]: brainId }, brainKey: key };
        store(pet, next);
        set({ record: activeRecord(), busy: "idle" });
      } catch (e) {
        set({ busy: "idle", error: chainReason(e) });
      }
    },
    exportLog: (pet) => {
      const record = records[petKey(pet)];
      if (!record) return null;
      // the log exactly as the last checkpoint committed it
      const n = record.logLen ?? 0;
      const segments = logSegments({ ...pet, pendingLog: pet.pendingLog.slice(0, n) })
        .map((s) => ({
          brainId: record.brains?.[mindKey(s.lessons, pet.instincts, s.outside, s.skills)] ?? null,
          words: s.words,
        }))
        .filter((s) => s.words.length > 0);
      return JSON.stringify(diaryBody(record.petId, pet.pendingLog.slice(0, n), segments));
    },
  };
}
