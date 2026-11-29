import { defineConfig, mergeConfig } from "vitest/config";
import { coverage } from "../../vitest.coverage";
import viteConfig from "./vite.config";

// a file's first test imports the whole game store fresh; on a two-core or busy machine that alone took over five
// seconds (A56), as the other packages' exhaustive checks do; a test that hangs still fails at this ceiling. R110: a
// setup hook gets the same, as it may import as much (the handheld's prerender test imports the page's whole module
// graph in one, and missed the default 10 s with every package's suite running at once on a loaded machine)
export default mergeConfig(viteConfig, defineConfig({ test: { testTimeout: 30_000, hookTimeout: 30_000, coverage } }));
