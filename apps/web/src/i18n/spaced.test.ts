/**
 * F9 (journey 32 pictures, 2026-12-05): in Chinese a Latin pet name ran into the characters around it ("也可以用这颗蛋
 * 把Ember存上 X Layer", "关于Ember") while "X Layer" beside it had a space on each side. A Latin name is now spaced
 * wherever it meets a Chinese character, in the keyed strings and in the founder screens' own sentences.
 */
import { describe, expect, it } from "vitest";
import { translate } from "./index";
import { spaceAround, zhText } from "./spaced";

describe("a Latin name in Chinese text (F9)", () => {
  it("is spaced from the Chinese characters on either side", () => {
    const name = "Ember";
    expect(zhText`也可以用这颗蛋把${name}存上 X Layer`).toBe("也可以用这颗蛋把 Ember 存上 X Layer");
    expect(zhText`给${name}戴上创始印记`).toBe("给 Ember 戴上创始印记");
    expect(zhText`${name}现在是创始 #${3} 了。`).toBe("Ember 现在是创始 #3 了。");
    expect(translate("zh", "me.title", { name })).toBe("关于 Ember");
  });

  it("leaves a Chinese name, a number and punctuation as they are, and English untouched", () => {
    expect(zhText`给${"小灵"}戴上`).toBe("给小灵戴上");
    expect(zhText`第${3}天`).toBe("第3天");
    expect(spaceAround("Ember", "早上好，", "。")).toBe("Ember");
    expect(translate("zh", "me.title", { name: "小灵" })).toBe("关于小灵");
    expect(translate("en", "me.title", { name: "Ember" })).not.toMatch(/\s{2}/);
  });
});
