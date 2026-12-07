// @vitest-environment happy-dom
/**
 * HB5-1: a 满月 or 百日 party due as the game opens was set before the "While you were away" card came up, and drawn
 * over it (journey 35 on the fork, the dialogs' log: the welcome card, then the party, the card still open beneath).
 * The party waits for any other dialog over the room to close, then plays.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { useParty } from "../../game/milestones";
import { MilestoneParty } from "./MilestoneParty";

const host = document.createElement("div");

afterEach(() => {
  useParty.setState({ party: null });
  document.body.innerHTML = "";
});

describe("the growing-up party (HB5-1)", () => {
  it("waits under no other dialog: it plays once the welcome back has closed", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const welcome = document.createElement("div");
    welcome.className = "fam-modal";
    welcome.setAttribute("aria-label", "While you were away");
    document.body.append(welcome, host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(MilestoneParty)));
    await act(async () => useParty.setState({ party: { day: 30, name: "Mei", bornAt: 1 } }));
    expect(document.querySelector(".party-modal"), "not over the welcome back").toBeNull();
    await act(async () => welcome.remove());
    expect(document.querySelector(".party-modal"), "once the welcome back has closed").not.toBeNull();
    expect(document.querySelector("#party-h")?.textContent).toContain("Mei");
    act(() => root.unmount());
  });
});
