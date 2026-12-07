/**
 * The transitions suite, `pnpm e2e:transitions` (plan 47 B1, row T16): the screen changes a player sees most, recorded
 * frame by frame on a production build of the game against the suite's own fork and server (harness/run.ts), and
 * failed on a blank or half-drawn room, a jump in the layout, or a press slower to answer than plan 47 allows. Kept
 * apart from the main suite (its own job in CI) because it builds the game and records every frame.
 */
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: /\.spec\.ts$/,
  globalSetup: "../global-setup.ts",
  outputDir: "../../test-results-transitions",
  workers: 1,
  fullyParallel: false,
  // a recording that passes only sometimes is a defect to explain, not to hide
  retries: 0,
  timeout: 15 * 60_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  use: {
    trace: "off",
    screenshot: "only-on-failure",
    actionTimeout: 20_000,
  },
});
