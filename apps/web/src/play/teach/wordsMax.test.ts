/** CR7: the teach box's limit is the server's, so the count the player sees is the one that applies. */
import { describe, expect, it } from "vitest";
import { MAX_WORDS } from "@lingxi/api-schema";
import { WORDS_MAX } from "./Ways";

describe("the teach box's limit", () => {
  it("is the server's", () => expect(WORDS_MAX).toBe(MAX_WORDS));
});
