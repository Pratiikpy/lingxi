/**
 * What every journey of the play-test shares: the eight looks, and `snap`, which keeps the screen of a step under the
 * journey's folder with the look in its name, so a person reads every one of them. The folder is LINGXI_PLAY_OUT, or
 * qa/play/<today> beside the repository.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { type Look, type Opened, type PlayerOptions, test as base } from "../fixtures";
import type { Run } from "../harness/run";
import type { SaleFork } from "../helpers/saleFork";

export const LOOKS: readonly Look[] = (["phone", "desktop"] as const).flatMap((size) =>
  (["light", "dark"] as const).flatMap((scheme) => (["en", "zh"] as const).map((lang) => ({ size, scheme, lang }))),
);

/** A look's short name: `phone-light-en`. */
export const lookName = (l: Look): string => `${l.size}-${l.scheme}-${l.lang}`;

const day = new Date().toISOString().slice(0, 10);
const OUT = process.env.LINGXI_PLAY_OUT ?? join(__dirname, "..", "..", "..", "qa", "play", day);

/** Keeps the screen as a step leaves it: `<journey>/<look>-<nn>-<step>.png`, the whole page when asked. */
export async function snap(p: Opened, journey: string, step: string, full = false): Promise<string> {
  const dir = join(OUT, journey);
  mkdirSync(dir, { recursive: true });
  const n = (counters.get(`${journey}:${lookName(p.look)}`) ?? 0) + 1;
  counters.set(`${journey}:${lookName(p.look)}`, n);
  const path = join(dir, `${lookName(p.look)}-${String(n).padStart(2, "0")}-${step}.png`);
  // a whole-page picture is taken with the window where it is, so a section laid out only as it nears the view
  // (content-visibility: auto) would be pictured blank though a reader scrolling to it sees it: for the picture
  // alone every section is laid out, and the page is put back as it was
  const lay = full ? await p.page.addStyleTag({ content: "*{content-visibility:visible !important}" }) : null;
  await p.page.screenshot({ path, fullPage: full });
  if (lay) await lay.evaluate((el) => (el as Element).remove());
  return path;
}
const counters = new Map<string, number>();

/**
 * LINGXI_PLAY_SITE plays a journey on a site already running (the live one) instead of the suite's fork: for the parts
 * of the game that pay nothing and need no wallet, as a stranger meets it. Each player is a fresh browser there.
 */
const SITE = process.env.LINGXI_PLAY_SITE;
export const test = SITE
  ? base.extend({
      // eslint-disable-next-line no-empty-pattern
      run: async ({}, use) =>
        use({
          dir: "",
          fork: { rpc: "", block: 0 },
          api: SITE,
          players: [0, 1, 2].map((index) => ({
            index,
            address: "0x0000000000000000000000000000000000000000",
            web: SITE,
          })),
          procs: [],
        } as never),
    })
  : base;

/** What a journey plays with: the harness's run and its fresh players. */
export interface Journey {
  run: Run;
  player: (o?: PlayerOptions) => Promise<Opened>;
}

/** What a journey's test is handed: a Journey, and the sale's fork (fixtures.ts), started only for a journey that asks. */
export interface JourneyArgs extends Journey {
  saleFork: SaleFork;
}

/** One test per look, named by it, for a journey played the same way in each. */
export function inEveryLook(title: string, play: (look: Look) => (args: JourneyArgs) => Promise<void>) {
  for (const look of LOOKS) test(`${title} (${lookName(look)})`, play(look));
}
