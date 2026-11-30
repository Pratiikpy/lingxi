/**
 * The service worker and media asked in ranges (public/sw.js). An audio element asks for its file with
 * "Range: bytes=0-"; the network answers 206, which Cache Storage cannot keep, and the worker used to report the file
 * missing, so no sound played on a first visit. The worker file itself is run here, with a cache and a network that
 * behave as the browser's do: a 206 put into the cache throws, and the network answers a range with 206.
 */
// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const SOURCE = readFileSync(join(__dirname, "..", "..", "public", "sw.js"), "utf8");
const FILE = Uint8Array.from({ length: 1000 }, (_, i) => i % 251);
const URL_ = "https://lingxi.test/art/sound/fx/interaction/bell.mp3";

/** A cache as the browser's: keyed by address, and refusing a partial answer. */
function makeCaches() {
  const kept = new Map<string, Response>();
  const store = {
    async match(req: Request | string) {
      const r = kept.get(typeof req === "string" ? req : req.url);
      return r?.clone();
    },
    async put(req: Request | string, res: Response) {
      if (res.status === 206) throw new TypeError("Partial response (status code 206) is unsupported");
      kept.set(typeof req === "string" ? req : req.url, res.clone());
    },
  };
  return {
    kept,
    caches: { open: async () => store, match: store.match, keys: async () => [], delete: async () => true },
  };
}

/** A network that answers a range with 206, and a whole ask with 200; or none at all. */
const network = (online: boolean) => async (req: Request | string) => {
  if (!online) throw new TypeError("Failed to fetch");
  const range = typeof req === "string" ? null : req.headers.get("range");
  if (range) {
    const start = Number(/bytes=(\d+)-/.exec(range)![1]);
    return new Response(FILE.slice(start), {
      status: 206,
      headers: { "content-range": `bytes ${start}-${FILE.length - 1}/${FILE.length}`, "content-type": "audio/mpeg" },
    });
  }
  return new Response(FILE, { status: 200, headers: { "content-type": "audio/mpeg" } });
};

function worker(online: () => boolean, caches: unknown) {
  let onFetch: ((e: unknown) => void) | undefined;
  const self = {
    location: { origin: "https://lingxi.test" },
    addEventListener: (type: string, h: (e: unknown) => void) => {
      if (type === "fetch") onFetch = h;
    },
    clients: { claim: async () => undefined },
    skipWaiting: async () => undefined,
  };
  runInNewContext(SOURCE, {
    self,
    caches,
    fetch: (r: Request | string) => network(online())(r),
    Response,
    Headers,
    Request,
    URL,
    setTimeout,
    clearTimeout,
    console,
  });
  return async (range: string | null): Promise<Response> => {
    let answer: Promise<Response> | undefined;
    const request = new Request(URL_, range ? { headers: { range } } : {});
    onFetch!({ request, respondWith: (p: Promise<Response>) => (answer = p), waitUntil: () => undefined });
    return answer!;
  };
}

describe("the service worker and ranged media", () => {
  it("answers a sound's first ask (bytes=0-) with the file, and keeps the whole of it", async () => {
    const { kept, caches } = makeCaches();
    const ask = worker(() => true, caches);
    const r = await ask("bytes=0-");
    expect(r.status).toBe(206);
    expect(r.headers.get("content-range")).toBe(`bytes 0-999/1000`);
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(FILE);
    expect(kept.get(URL_)?.status, "the whole file is kept").toBe(200);
  });

  it("cuts any range from the kept copy, online or offline", async () => {
    const { caches } = makeCaches();
    let online = true;
    const ask = worker(() => online, caches);
    await ask("bytes=0-");
    online = false;
    const mid = await ask("bytes=100-199");
    expect(mid.status).toBe(206);
    expect(mid.headers.get("content-range")).toBe("bytes 100-199/1000");
    expect(new Uint8Array(await mid.arrayBuffer())).toEqual(FILE.slice(100, 200));
    const tail = await ask("bytes=-50");
    expect(new Uint8Array(await tail.arrayBuffer())).toEqual(FILE.slice(950));
    const past = await ask("bytes=5000-");
    expect(past.status, "a range past the end is refused as the HTTP rules say").toBe(416);
  });

  it("still answers a plain ask with the whole file", async () => {
    const { caches } = makeCaches();
    const r = await worker(() => true, caches)(null);
    expect(r.status).toBe(200);
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(FILE);
  });
});
