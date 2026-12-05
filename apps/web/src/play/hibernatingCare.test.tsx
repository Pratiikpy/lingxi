// @vitest-environment happy-dom
/**
 * HB8-2: a pet in its long sleep from hunger is woken by a meal or a pat (packages/game sim.ts `care`), so Feed is lit
 * for it, as Medicine is for an ill one, and the room's strip says why it sleeps and what wakes it.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import type { Pet } from "@lingxi/game";
import { leave, visit } from "../game/testGame";

afterEach(() => leave());

const SUB = 60;

async function drawn(pet: Pet, lang: "en" | "zh") {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const { useLang } = await import("../i18n");
  useLang.setState({ lang });
  const { Actions, ThinkStrip } = await import("./parts");
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const noop = () => {};
  await act(async () =>
    root.render(
      createElement(
        "div",
        null,
        createElement(Actions, {
          pet,
          onFeed: noop,
          onPlay: noop,
          onClean: noop,
          onSleep: noop,
          onMedicine: noop,
        }),
        createElement(ThinkStrip, { pet }),
      ),
    ),
  );
  return {
    host,
    done: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}

describe("a pet in its long sleep from hunger (HB8-2)", () => {
  it("lights Feed beside Medicine, and the strip says its food ran out and a meal or a pat wakes it", async () => {
    await visit({ at: Date.UTC(2026, 10, 23, 9) });
    const { useGame } = await import("../game/store");
    useGame.getState().hatch("gentle", "Kiri");
    const base = useGame.getState().pet!;
    const pet: Pet = {
      ...base,
      hibernating: true,
      asleep: true,
      sick: true,
      meters: { food: 0, joy: 0, energy: 300 * SUB, clean: 100 * SUB },
    };
    const en = await drawn(pet, "en");
    const lit = Array.from(en.host.querySelectorAll(".act.hint")).map((b) => b.getAttribute("data-hint"));
    expect(lit).toContain("feed");
    expect(lit).toContain("medicine");
    const strip = en.host.querySelector(".think")!.textContent!;
    expect(strip).toContain("Its food ran out. A meal or a pat wakes it.");
    en.done();
    const zh = await drawn(pet, "zh");
    expect(zh.host.querySelector(".think")!.textContent).toContain("食物吃完了。喂它或摸摸它就会醒。");
    zh.done();
  });

  it("an ordinary sleeping pet's Feed is not lit: only the long sleep from hunger is woken by food", async () => {
    await visit({ at: Date.UTC(2026, 10, 23, 9) });
    const { useGame } = await import("../game/store");
    useGame.getState().hatch("gentle", "Kiri");
    const base = useGame.getState().pet!;
    const pet: Pet = { ...base, asleep: true, hibernating: false, meters: { ...base.meters, food: 200 * SUB } };
    const en = await drawn(pet, "en");
    const lit = Array.from(en.host.querySelectorAll(".act.hint")).map((b) => b.getAttribute("data-hint"));
    expect(lit).not.toContain("feed");
    expect(en.host.querySelector(".think")!.textContent).not.toContain("A meal or a pat wakes it");
    en.done();
  });
});
