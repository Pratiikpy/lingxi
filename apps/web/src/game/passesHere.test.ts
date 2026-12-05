/** Plan 47 A4: every season's courtyard is painted, and the screens find its three pictures. */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { YARD_SEASONS } from "@lingxi/world";
import { courtyardBgs } from "./passesHere";

const PUBLIC = resolve(__dirname, "../../public");

describe("courtyardBgs", () => {
  it("gives every season a day, evening and night picture that is in the build", () => {
    for (const season of YARD_SEASONS) {
      const bgs = courtyardBgs(season);
      expect(bgs, season).not.toBeNull();
      for (const path of Object.values(bgs!)) expect(existsSync(resolve(PUBLIC, path)), path).toBe(true);
    }
  });
  it("gives nothing for no season or one that is not a season", () => {
    expect(courtyardBgs(null)).toBeNull();
    expect(courtyardBgs("winter")).toBeNull();
  });
});
