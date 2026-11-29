/**
 * What the status check says of the server's daily backup (deploy/backup.mjs), from the health report's `backup`.
 *
 * A day's backup must have reached both places (the copy here and the one on Google Drive) within the last 26 hours.
 * R109: and any error it recorded is said too. With both copies made, the only one left is a prune of Drive copies over
 * 30 days old that kept failing (R91), which leaves today's copy good but breaks the backup's promise that what is
 * removed from the server is gone from every copy within a month; it went unsaid when it failed every day.
 */
export interface BackupStatus {
  ageHours: number;
  local: boolean;
  drive: boolean;
  error: string | null;
}

/** The backup's problem in words, or null when it has none. */
export function backupProblem(b: BackupStatus | null | undefined): string | null {
  if (!b) return "backup never ran";
  if (b.ageHours > 26 || !b.local || !b.drive || b.error)
    return `backup ${b.ageHours}h old, local ${b.local}, drive ${b.drive}${b.error ? `: ${b.error}` : ""}`;
  return null;
}
