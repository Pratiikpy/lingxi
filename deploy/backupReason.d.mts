/** rclone's own retries for the backup's Drive steps: five, two minutes apart (R81). */
export declare const DRIVE_RETRY: readonly string[];
/** How much of a failure the backup's report keeps. */
export declare const REASON_MAX: number;
/** The reason a backup step failed: rclone's NOTICE lines dropped, quoted request addresses shortened to their host. */
export declare function failureReason(text: unknown, max?: number): string;
