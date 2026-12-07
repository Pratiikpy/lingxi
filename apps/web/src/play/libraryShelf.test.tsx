// @vitest-environment happy-dom
/**
 * HB5-7: Pet School's lesson library waited on the server every time it opened ("Opening the library...", over 100 ms
 * at normal speed in the transitions suite and most of a second on a slowed phone), and the teach sheet moved when the
 * shelf arrived. The game reads the shelf in its warm-up; the library opens on what was read, at once.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leave, visit } from "../game/testGame";

afterEach(() => {
  leave();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("the lesson library's shelf (HB5-7)", () => {
  it("opens on the shelf the warm-up read, with no waiting card", async () => {
    await visit({ at: Date.UTC(2026, 10, 28, 9) });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const shelf = [{ key: "k1", rule: { when: { event: [2] }, then: { want: 2 } }, by: "Ada", uses: 3, firstAt: 1 }];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true, lessons: shelf }))),
    );
    const { listLessons } = await import("../game/library");
    await listLessons();
    // the library's own read again behind the shelf never answers here: what shows is what the warm-up read
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => {})),
    );
    const { useGame } = await import("../game/store");
    const { Library } = await import("./teach/Ways");
    useGame.getState().hatch("gentle", "Kiko");
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(Library, { pet: useGame.getState().pet!, onPropose: () => {} })));
    expect(host.querySelector(".library .cute-state"), "no waiting card").toBeNull();
    expect(host.querySelectorAll(".lib-list li"), "the shelf drawn").toHaveLength(1);
    act(() => root.unmount());
  });
});
