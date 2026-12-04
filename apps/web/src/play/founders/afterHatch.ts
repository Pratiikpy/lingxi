/**
 * The egg screen's founder hatch, after the egg has cracked (plan 47 A3): the new pet exists on this device a moment
 * later (the game's own hatching, PlayApp or the first visit's hand-over), and is then kept on X Layer from the founder
 * egg through the chain store's keep, with the same starter brain and state rules as any keep. Its progress is kept in
 * a small store the home screen's notice reads. If the wallet is closed or refuses, nothing is lost: the pet is an
 * ordinary unkept pet, the egg is still the wallet's, and the Pet page offers "Keep as a founder" again.
 */
import { useFounderMarks } from "../../game/founderMarks";

const WAIT_MS = 30_000;
const STEP_MS = 200;

export async function keepNewbornAsFounder(egg: number, name: string, line: string, since: number): Promise<void> {
  useFounderMarks.setState({ task: { egg, name, state: "working" } });
  try {
    const [{ useGame }, { useChain }] = await Promise.all([import("../../game/store"), import("../../game/chain")]);
    const deadline = Date.now() + WAIT_MS;
    let pet = null as ReturnType<typeof useGame.getState>["pet"];
    while (Date.now() < deadline) {
      const p = useGame.getState().pet;
      if (p && p.name === name && p.line === line && p.bornAt >= since - 60_000) {
        pet = p;
        break;
      }
      await new Promise((r) => setTimeout(r, STEP_MS));
    }
    if (!pet) throw new Error("failed");
    await useChain.getState().keep(pet, BigInt(egg));
    const { record, error } = useChain.getState();
    if (record) {
      useFounderMarks.setState({ task: { egg, name, state: "done" } });
      return;
    }
    useFounderMarks.setState({
      task: {
        egg,
        name,
        state: "failed",
        problem: error?.startsWith("founder.") ? error.slice(8) : (error ?? "failed"),
      },
    });
  } catch {
    useFounderMarks.setState({ task: { egg, name, state: "failed", problem: "failed" } });
  }
}
