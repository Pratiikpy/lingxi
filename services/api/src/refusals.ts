/**
 * How a route refuses a value that cannot name anything (HB1-7): one answer everywhere, 400 with `reason: "invalid"`
 * and words saying what was wrong. Pet number 0 named three different things across routes (a week of no consents, an
 * unknown pet, a bad request), and an invented season week was answered as an open, empty week.
 */
import type { Context } from "hono";
import { weekBounds, weekOf } from "@lingxi/game";

/** A pet number as the registry gives them: a whole number from 1, written without a leading zero. */
export const isPetNumber = (s: string, digits = 20): boolean => s.length <= digits && /^[1-9]\d*$/.test(s);

export const badPet = (c: Context) =>
  c.json({ ok: false, reason: "invalid", detail: "a pet number is a whole number from 1, such as 7" }, 400);

/** Whether `week` is an ISO week that exists ("2026-W49"; not "2026-W99", and "2026-W53" only in a year that has one). */
export function isIsoWeek(week: string): boolean {
  if (!/^\d{4}-W\d{2}$/.test(week) || week.endsWith("W00")) return false;
  return weekOf(weekBounds(week).start) === week;
}

/** How early a week may be asked for: a device whose corrected clock runs a moment ahead at Monday 00:00 UTC still reads it. */
export const WEEK_EARLY_MS = 10 * 60_000;

/** Refuses a week that is not an ISO week, or one that has not begun (`now` in ms); null when the week may be read. */
export function refuseWeek(c: Context, week: string, now: number): Response | null {
  if (!isIsoWeek(week))
    return c.json(
      {
        ok: false,
        reason: "invalid",
        detail: `${week.slice(0, 16)} is not a week; weeks are written like ${weekOf(now)}`,
      },
      400,
    );
  if (weekBounds(week).start > now + WEEK_EARLY_MS)
    return c.json(
      { ok: false, reason: "invalid", detail: `the week ${week} has not begun; this week is ${weekOf(now)}` },
      400,
    );
  return null;
}
