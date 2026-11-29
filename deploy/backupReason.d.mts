/** rclone's own retries for the backup's Drive steps: five, two minutes apart (R81). */
export declare const DRIVE_RETRY: readonly string[];
/** How much of a failure the backup's report keeps. */
export declare const REASON_MAX: number;
/** The reason a backup step failed: rclone's NOTICE lines dropped, quoted request addresses shortened to their host. */
export declare function failureReason(text: unknown, max?: number): string;
/** How often the backup tries a Drive step rclone does not retry, and how far apart (R91). */
export declare const STEP_TRIES: number;
export declare const STEP_WAIT_MS: number;
/** Waits, holding the one-shot script. */
export declare function sleepSync(ms: number): void;
/** Runs `step`, again after a wait when it throws, up to `tries` times; the last failure is thrown. */
export declare function retrying<T>(
  step: () => T,
  o?: { tries?: number; waitMs?: number; sleep?: (ms: number) => void },
): T;
