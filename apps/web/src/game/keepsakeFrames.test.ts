/**
 * Plan 47 A5: a keepsake's frame in a shared home. The game shares each frame with the keepsake it shows (a frame with
 * none chosen stays at home); a friend's home arrives with each frame's keepsake as the server vouched for it, read
 * strictly; and the friend's portraits are drawn from the chain by token id (Keepsakes.portraitOf), never from what
 * the server or the friend sent.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { stringToHex } from "viem";

const chain = {
  keepsakes: "0x0000000000000000000000000000000000cee900" as string | undefined,
  portraits: {} as Record<string, string>,
  /** token id → its holder, pet and day */
  tokens: {} as Record<string, { owner: string; petId: bigint; day: number }>,
  down: false,
  reads: [] as Array<{ functionName: string; args: unknown[]; address: string }>,
};

vi.mock("./network", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./network")>()),
  get deployment() {
    return chain.keepsakes ? { keepsakes: chain.keepsakes } : {};
  },
  publicClient: {
    readContract: async (q: { functionName: string; args: [bigint]; address: string }) => {
      chain.reads.push(q);
      if (chain.down) throw new Error("HTTP request failed.");
      if (q.functionName === "nextId") return BigInt(Object.keys(chain.tokens).length + 1);
      const svg = chain.portraits[q.args[0].toString()];
      if (q.functionName !== "portraitOf" || !svg) throw new Error("ERC721NonexistentToken");
      return stringToHex(svg);
    },
    multicall: async ({ contracts }: { contracts: Array<{ functionName: string; args: [bigint] }> }) =>
      contracts.map((c) => {
        const t = chain.tokens[c.args[0].toString()]!;
        return c.functionName === "ownerOf" ? t.owner : { petId: t.petId, day: t.day };
      }),
  },
}));

/** an image that loads as soon as it is given a picture, keeping the picture it was given */
class LoadingImage {
  onload: (() => void) | null = null;
  #src = "";
  get src() {
    return this.#src;
  }
  set src(v: string) {
    this.#src = v;
    queueMicrotask(() => this.onload?.());
  }
}
vi.stubGlobal("Image", LoadingImage);

const { framedKeepsakes, useFrames, withKeepsakes } = await import("./frames");
const { sharedPieces } = await import("./live");
const { keepsakeHoldings, showVisitedPortraits } = await import("./keepsakes");

const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  useFrames.setState({ portraits: {}, chosen: {}, byKeepsake: {} });
  chain.keepsakes = "0x0000000000000000000000000000000000cee900";
  chain.portraits = {};
  chain.tokens = {};
  chain.down = false;
  chain.reads = [];
});

describe("sharing a home's frames (plan 47 A5)", () => {
  it("each frame goes with the keepsake it shows; a frame with none chosen stays at home; other pieces as they are", () => {
    const placed = [
      { id: "fern", x: 10, y: 90 },
      { id: "frame-30", x: 20, y: 90 },
      { id: "frame-100", x: 30, y: 90 },
    ];
    expect(withKeepsakes(placed, { "frame-30": "7" })).toEqual([
      { id: "fern", x: 10, y: 90 },
      { id: "frame-30", x: 20, y: 90, keepsake: "7" },
    ]);
    expect(withKeepsakes(placed, {})).toEqual([{ id: "fern", x: 10, y: 90 }]);
  });

  it("a new choice changes what is shared; the same choice again changes nothing", () => {
    const before = useFrames.getState().chosen;
    useFrames.getState().choose({});
    expect(useFrames.getState().chosen, "nothing chosen, as before").toBe(before);
    useFrames.getState().choose({ "frame-100": "4" });
    const chosen = useFrames.getState().chosen;
    expect(chosen).toEqual({ "frame-100": "4" });
    useFrames.getState().choose({ "frame-100": "4" });
    expect(useFrames.getState().chosen).toBe(chosen);
    useFrames.getState().choose({});
    expect(useFrames.getState().chosen).toEqual({});
  });
});

describe("the keepsake each of the player's frames shows (plan 47 A5)", () => {
  const ME = "0x00000000000000000000000000000000000000a1";
  const OTHER = "0x00000000000000000000000000000000000000b2";

  it("is the active pet's keepsake of that day, else the first held; another wallet's is never chosen", async () => {
    chain.tokens = {
      "1": { owner: ME, petId: 5n, day: 30 },
      "2": { owner: ME, petId: 9n, day: 30 },
      "3": { owner: OTHER, petId: 9n, day: 100 },
      "4": { owner: ME, petId: 5n, day: 365 },
    };
    expect(await keepsakeHoldings([ME as `0x${string}`], "9")).toEqual({ pieces: ["frame-30", "frame-365"] });
    expect(useFrames.getState().chosen).toEqual({ "frame-30": "2", "frame-365": "4" });
  });

  it("no keepsake held: no frame chosen, so none is shared", async () => {
    useFrames.getState().choose({ "frame-30": "2" });
    expect(await keepsakeHoldings(["0x00000000000000000000000000000000000000a1"])).toEqual({ pieces: [] });
    expect(useFrames.getState().chosen).toEqual({});
  });
});

describe("a friend's home as it arrives (plan 47 A5)", () => {
  it("keeps well-formed pieces, and a keepsake only as a token id", () => {
    expect(
      sharedPieces([
        { id: "frame-30", x: 20, y: 90, keepsake: "11" },
        { id: "frame-100", x: 30, y: 90, keepsake: "0x1" },
        { id: "frame-365", x: 40, y: 90, keepsake: 12 },
        { id: "fern", x: "1", y: 90 },
        null,
        "junk",
      ]),
    ).toEqual([
      { id: "frame-30", x: 20, y: 90, keepsake: "11" },
      { id: "frame-100", x: 30, y: 90 },
      { id: "frame-365", x: 40, y: 90 },
    ]);
    expect(sharedPieces(undefined)).toEqual([]);
  });

  it("names the keepsakes its frames show, in the home and the courtyard", () => {
    expect(
      framedKeepsakes({
        placed: [
          { id: "frame-30", x: 20, y: 90, keepsake: "11" },
          { id: "fern", x: 30, y: 90 },
        ],
        courtyardPlaced: [{ id: "frame-100", x: 40, y: 90, keepsake: "12" }],
      }),
    ).toEqual(["11", "12"]);
    expect(framedKeepsakes(null)).toEqual([]);
  });
});

describe("drawing a friend's portraits from the chain (plan 47 A5)", () => {
  it("reads each keepsake's portrait from Keepsakes.portraitOf, by token id, once", async () => {
    chain.portraits["11"] = "<svg>eleven</svg>";
    showVisitedPortraits(["11", "11", "junk"]);
    await settle();
    expect(chain.reads.map((r) => [r.functionName, String(r.args[0]), r.address])).toEqual([
      ["portraitOf", "11", chain.keepsakes],
    ]);
    const image = useFrames.getState().byKeepsake["11"] as unknown as LoadingImage;
    expect(decodeURIComponent(image.src)).toBe("data:image/svg+xml;charset=utf-8,<svg>eleven</svg>");
    showVisitedPortraits(["11"]);
    await settle();
    expect(chain.reads, "a portrait already drawn is not read again").toHaveLength(1);
    expect(useFrames.getState().portraits, "the player's own frames are untouched").toEqual({});
  });

  it("a portrait the chain cannot give leaves the mount, and is asked for again next time", async () => {
    chain.down = true;
    showVisitedPortraits(["11"]);
    await settle();
    expect(useFrames.getState().byKeepsake).toEqual({});
    chain.down = false;
    chain.portraits["11"] = "<svg/>";
    showVisitedPortraits(["11"]);
    await settle();
    expect(Object.keys(useFrames.getState().byKeepsake)).toEqual(["11"]);
  });

  it("reads nothing before the keepsakes are deployed, and at most six a home", async () => {
    chain.keepsakes = undefined;
    showVisitedPortraits(["1"]);
    await settle();
    expect(chain.reads).toEqual([]);
    chain.keepsakes = "0x0000000000000000000000000000000000cee900";
    showVisitedPortraits(["1", "2", "3", "4", "5", "6", "7", "8"]);
    await settle();
    expect(chain.reads.map((r) => String(r.args[0]))).toEqual(["1", "2", "3", "4", "5", "6"]);
  });
});
