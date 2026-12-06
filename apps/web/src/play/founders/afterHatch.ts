/**
 * The egg screen's founder hatch, after the egg has cracked (plan 47 A3): the new pet exists on this device a moment
 * later (the game's own hatching, PlayApp or the first visit's hand-over), and is then kept on X Layer from the founder
 * egg through the chain store's keep, with the same starter brain and state rules as any keep. Its progress is kept in
 * a small store the home screen's notice reads. If the wallet is closed or refuses, nothing is lost: the pet is an
 * ordinary unkept pet, the egg is still the wallet's, and the Pet page offers "Keep as a founder" again.
 */
import { useFounderMarks } from "../../game/founderMarks";

const WAIT_MS = 30_000;

/** The note for a hatch still pending turns to done once this pet's founder number is on this device. */
function whenFounder(key: string, egg: number, name: string): void {
  const ours = (t: ReturnType<typeof useFounderMarks.getState>["task"]) =>
    t?.state === "pending" && t.egg === egg && t.name === name;
  const settle = (s: ReturnType<typeof useFounderMarks.getState>): boolean => {
    // another note took its place (a new hatch, or the player closed it): this one is no longer watched
    if (!ours(s.task)) return true;
    if (!s.byPet[key]) return false;
    useFounderMarks.setState({ task: { egg, name, state: "done" } });
    return true;
  };
  if (settle(useFounderMarks.getState())) return;
  const stop = useFounderMarks.subscribe((s) => settle(s) && stop());
}
const STEP_MS = 200;

export async function keepNewbornAsFounder(egg: number, name: string, line: string, since: number): Promise<void> {
  useFounderMarks.setState({ task: { egg, name, state: "working" } });
  try {
    const [{ useGame }, { useChain }, { now: gameNow }] = await Promise.all([
      import("../../game/store"),
      import("../../game/chain"),
      import("../../game/gameClock"),
    ]);
    // `since` is the press on the device's clock; a pet's birth is on the game's (the server's), which can be minutes
    // apart (HB4-11): the press is put on the game's clock before the newborn is looked for
    const pressed = since + (gameNow() - Date.now());
    const deadline = Date.now() + WAIT_MS;
    let pet = null as ReturnType<typeof useGame.getState>["pet"];
    while (Date.now() < deadline) {
      const p = useGame.getState().pet;
      if (p && p.name === name && p.line === line && p.bornAt >= pressed - 60_000) {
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
    // sent and not yet confirmed (P47-11): the chain store keeps watching and takes the pet up when the hatch lands, so
    // the note says so, never that nothing changed, and turns to done when the pet's founder number arrives
    if (error === "hatchPending" || error === "hatchUnchecked") {
      useFounderMarks.setState({ task: { egg, name, state: "pending" } });
      whenFounder(String(pet.bornAt), egg, name);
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
