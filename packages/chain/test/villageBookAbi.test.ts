/**
 * VillageBook's ABI in the chain package is the compiled contract's, so the server and the game never call a function
 * the contract does not have. It reads forge's output (contracts/out), which CI's coverage job builds before its tests;
 * where the contracts are not compiled the check is skipped, never passed empty.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { villageBookAbi } from "../src/villageBookAbi";

const OUT = new URL("../../../contracts/out/VillageBook.sol/VillageBook.json", import.meta.url);

describe.skipIf(!existsSync(OUT))("VillageBook's ABI", () => {
  it("is the compiled contract's, every entry but the constructor", () => {
    const compiled = (JSON.parse(readFileSync(OUT, "utf8")) as { abi: { type: string }[] }).abi.filter(
      (x) => x.type !== "constructor",
    );
    expect(JSON.parse(JSON.stringify(villageBookAbi))).toEqual(compiled);
  });
});
