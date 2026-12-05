// @vitest-environment happy-dom
/**
 * P47-11: a hatch from a founder egg that X Layer has not confirmed within the game's wait. The keep reports it as sent
 * and still pending (the chain store's "hatchPending": it keeps watching and takes the pet up when the hatch lands),
 * yet the home notice said "That didn't go through. Nothing changed; try again in a moment" and invited the player to
 * try again from the Pet page, and it stayed after the hatch landed and the pet became a founder. Seen in journey 32
 * (phone, dark, Chinese): the hatch took over two minutes to mine on the fork, then mined; the note never changed.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { create } from "zustand";
import { afterEach, describe, expect, it, vi } from "vitest";

const BORN = Date.UTC(2026, 11, 5, 15, 45);
const pet = { name: "晨光", line: "gentle", bornAt: BORN };
const fakeGame = create(() => ({ pet }));
const fakeChain = create<{ record: unknown; error: string | null; keep: () => Promise<void> }>((set) => ({
  record: null,
  error: null,
  // the hatch was sent and its receipt did not come within the wait: no record yet, and the store says so
  keep: async () => set({ record: null, error: "hatchPending" }),
}));
vi.mock("../../game/store", () => ({ useGame: fakeGame }));
vi.mock("../../game/chain", () => ({ useChain: fakeChain }));

afterEach(async () => {
  const { useFounderMarks } = await import("../../game/founderMarks");
  useFounderMarks.setState({ byPet: {}, task: null });
  document.body.innerHTML = "";
});

async function note(lang: "en" | "zh"): Promise<string> {
  const { useLang } = await import("../../i18n");
  useLang.setState({ lang });
  const { FounderTaskNote } = await import("./FounderTaskNote");
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(FounderTaskNote)));
  const text = host.textContent ?? "";
  await act(async () => root.unmount());
  return text;
}

describe("a founder hatch X Layer has not confirmed yet (P47-11)", () => {
  it("says it was sent and is being watched, never that nothing changed, and says done once it lands", async () => {
    const { keepNewbornAsFounder } = await import("./afterHatch");
    const { useFounderMarks } = await import("../../game/founderMarks");
    await keepNewbornAsFounder(1, pet.name, pet.line, BORN);
    expect(useFounderMarks.getState().task?.state).toBe("pending");
    const en = await note("en");
    expect(en).not.toMatch(/Nothing changed|didn't go through|try again/i);
    expect(en).toMatch(/sent/);
    expect(en).toMatch(/hasn't confirmed/);
    const zh = await note("zh");
    expect(zh).not.toMatch(/什么都没变|没有成功|再试/);
    expect(zh).toContain("还没有确认");
    // the hatch lands: the chain store's follow-up records the pet and its founder number comes with it
    act(() => useFounderMarks.setState({ byPet: { [String(BORN)]: 1 } }));
    expect(useFounderMarks.getState().task).toMatchObject({ egg: 1, name: pet.name, state: "done" });
    expect(await note("zh")).toContain("创始 #1");
  });
});
