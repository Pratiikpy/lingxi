/**
 * The play-test, `pnpm e2e:play`: the whole game played as a player would, journey by journey, in every look (phone and
 * desktop, light and dark, English and Chinese), on the same fork, server and test wallets as the browser suite
 * (../harness/run.ts). Every step's screen is kept for a person to read (play.ts, LINGXI_PLAY_OUT), so it is run on
 * demand and not in CI. Its plan is the play-test plan; a finding goes to its findings list with the screen that shows it.
 */
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: /\.play\.ts$/,
  // the fork, the server and the game, unless a running site is played (play.ts, LINGXI_PLAY_SITE)
  ...(process.env.LINGXI_PLAY_SITE ? {} : { globalSetup: "../global-setup.ts" }),
  // its own folder: the browser suite empties test-results when it starts
  outputDir: "../../test-results-play",
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 600_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 20_000,
  },
});
