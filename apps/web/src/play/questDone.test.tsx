// @vitest-environment happy-dom
/**
 * HB8-3: a daily handed in today looked like an open one in the quest book (no mark, its reward chip still offered).
 * It is marked done: a check, "Handed in", and no reward chip, in both languages.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { QUESTLINE } from "@lingxi/world";
import { leave, visit } from "../game/testGame";

afterEach(() => leave());

describe("a daily handed in today, in the quest book (HB8-3)", () => {
  it("is marked done with a check and 'Handed in', and offers no reward; an open one still shows its reward", async () => {
    await visit({ at: Date.UTC(2026, 10, 23, 9) });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const { useGame } = await import("../game/store");
    const { useWorld } = await import("../game/world");
    const { useLang } = await import("../i18n");
    const { QuestCard } = await import("./Quests");
    useGame.getState().hatch("gentle", "Kiri");
    const ids = ["d-breakfast", "d-hello", "d-rooms"];
    const [done, open] = ids.map((id) => QUESTLINE.find((q) => q.id === id)!);
    const w = useWorld.getState().world;
    useWorld.setState({
      world: {
        ...w,
        quests: {
          active: {},
          done: {},
          ...(w.quests ?? {}),
          today: { day: "2026-11-23", offered: ids, done: [ids[0]!] },
        },
      } as never,
    });
    for (const lang of ["en", "zh"] as const) {
      useLang.setState({ lang });
      const host = document.createElement("ul");
      document.body.append(host);
      const root = createRoot(host);
      await act(async () =>
        root.render([
          createElement(QuestCard, { key: "a", q: done!, status: "done" }),
          createElement(QuestCard, { key: "b", q: open!, status: "available" }),
        ]),
      );
      const [a, b] = Array.from(host.querySelectorAll(":scope > .qc"));
      expect(a!.classList.contains("qc-done")).toBe(true);
      expect(a!.querySelector(".qc-check")?.textContent).toBe("✓");
      expect(a!.querySelector(".qc-handed")?.textContent).toBe(lang === "en" ? "Handed in" : "已交");
      expect(a!.querySelector(".qc-rewards")).toBeNull();
      expect(b!.querySelector(".qc-check")).toBeNull();
      expect(b!.querySelector(".qc-handed")).toBeNull();
      expect(b!.querySelector(".qc-rewards")).not.toBeNull();
      act(() => root.unmount());
      host.remove();
    }
  });
});
