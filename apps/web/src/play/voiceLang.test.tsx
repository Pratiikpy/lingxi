// @vitest-environment happy-dom
/**
 * P29: in Telegram, a line the pet said in English stayed on screen after the player switched to Chinese. A line is
 * shown only in the language it was said in; the next line comes in the new one.
 */
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leave, visit } from "../game/testGame";

afterEach(() => leave());

describe("the pet's words keep to the language they were said in (P29)", () => {
  it("hides an English line once the player switches to Chinese, and shows the next one said in Chinese", async () => {
    await visit({ at: Date.UTC(2026, 11, 2, 9) });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const { useVoice } = await import("../game/voice");
    const { useLang } = await import("../i18n");
    const { VoiceBubble } = await import("./parts");
    // happy-dom has no animation engine: motion is told to skip, so the fade ends at once as it would on screen
    const { MotionGlobalConfig } = await import("motion/react");
    MotionGlobalConfig.skipAnimations = true;
    await act(async () => useLang.setState({ lang: "en" }));
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(VoiceBubble, {})));

    await act(async () => useVoice.setState({ line: "I feel happy, so I will rest.", lineLang: "en", id: 1 }));
    expect(host.textContent).toContain("I feel happy");

    await act(async () => useLang.setState({ lang: "zh" }));
    // the bubble fades out over 0.2 s, as when a line ends
    await act(async () => vi.advanceTimersByTimeAsync(500));
    expect(host.textContent, "the English line is gone in Chinese").not.toContain("I feel happy");

    await act(async () => useVoice.setState({ line: "我很开心，休息一下。", lineLang: "zh", id: 2 }));
    expect(host.textContent).toContain("我很开心");
    await act(async () => root.unmount());
    MotionGlobalConfig.skipAnimations = false;
  });
});
