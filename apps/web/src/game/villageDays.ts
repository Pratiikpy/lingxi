/**
 * Row V: what this player did on the green, day by day, for the diary's "On the green" lines. Only what the server
 * accepted is written (a proposal sent, a vote counted, Sprout fed or petted), on the player's own calendar day; the
 * last two weeks are kept. Small and free of the village's signing code, so the diary and the green read it at no cost.
 */
import type { Rule } from "@lingxi/brain";
import { now } from "./gameClock";
import { saveWrite } from "./saveRuntime";

const KEY = "lingxi.villageDays.v1";
const KEEP_DAYS = 14;

export interface VillageDay {
  fed?: true;
  petted?: true;
  voted?: Rule;
  proposed?: Rule[];
}

/** The player's local calendar day, "YYYY-MM-DD". */
export function localDayOf(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function readVillageDays(): Record<string, VillageDay> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, VillageDay>) : {};
  } catch {
    return {};
  }
}

/** Writes one accepted act on today's page (the game's clock, as the diary reads it); pages over two weeks old go. */
export function noteVillageDay(act: { fed: true } | { petted: true } | { voted: Rule } | { proposed: Rule }) {
  const at = now();
  const days = readVillageDays();
  const day = localDayOf(at);
  const page: VillageDay = { ...days[day] };
  if ("fed" in act) page.fed = true;
  if ("petted" in act) page.petted = true;
  if ("voted" in act) page.voted = act.voted;
  if ("proposed" in act) page.proposed = [...(page.proposed ?? []), act.proposed];
  const cut = localDayOf(at - KEEP_DAYS * 86_400_000);
  const kept = Object.fromEntries(Object.entries({ ...days, [day]: page }).filter(([d]) => d > cut));
  try {
    saveWrite(KEY, JSON.stringify(kept));
  } catch {
    // private mode: the page lasts for this visit
  }
}
