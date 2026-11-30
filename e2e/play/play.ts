/**
 * What every journey of the play-test shares: the eight looks, and `snap`, which keeps the screen of a step under the
 * journey's folder with the look in its name, so a person reads every one of them. The folder is LINGXI_PLAY_OUT, or
 * qa/play/<today> beside the repository.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { type Look, type Opened, type PlayerOptions, test } from "../fixtures";
import type { Run } from "../harness/run";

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
  await p.page.screenshot({ path, fullPage: full });
  return path;
}
const counters = new Map<string, number>();

/** What a journey plays with: the harness's run and its fresh players. */
export interface Journey {
  run: Run;
  player: (o?: PlayerOptions) => Promise<Opened>;
}

/** One test per look, named by it, for a journey played the same way in each. */
export function inEveryLook(title: string, play: (look: Look) => (args: Journey) => Promise<void>) {
  for (const look of LOOKS) test(`${title} (${lookName(look)})`, play(look));
}
