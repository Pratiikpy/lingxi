/**
 * CI-1: play.html sat at Lighthouse's floor (83 to 96 for the same code), because a first visit's page ran 110 KB of the
 * motion library (framer-motion) to draw the egg screen, which only wobbles an egg. The page's first-visit code is what
 * main.tsx, FirstVisit.tsx and Crash.tsx import, walked through their static imports (the build preloads exactly that
 * closure, vite.config.ts PRELOADED): it must not reach the library. The full game, which loads behind the egg screen,
 * may use it as it likes.
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const src = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ENTRIES = ["play/main.tsx", "play/FirstVisit.tsx", "play/Crash.tsx"].map((f) => join(src, f));

/** The module specifiers a file imports or re-exports as code (not `import type`), however its import is wrapped. */
function specifiers(file: string): string[] {
  const text = readFileSync(file, "utf8");
  const found: string[] = [];
  for (const m of text.matchAll(/^(?:import|export)\s+(?!type\b)(?:[^;'"]*?\s+from\s+)?["']([^"']+)["']/gm))
    found.push(m[1]!);
  return found;
}

/** A relative specifier's file in the web app's source, or null for a package or an asset. */
function resolveLocal(from: string, spec: string): string | null {
  if (!spec.startsWith(".")) return null;
  const base = resolve(dirname(from), spec);
  for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")])
    if (existsSync(candidate)) return candidate;
  return null;
}

/** Every package the first visit's code reaches, and the chain of files that reached it first. */
function packagesReached(): Map<string, string[]> {
  const reached = new Map<string, string[]>();
  const seen = new Set<string>();
  const queue = ENTRIES.map((file) => [file]);
  while (queue.length) {
    const chain = queue.shift()!;
    const file = chain[chain.length - 1]!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const spec of specifiers(file)) {
      const local = resolveLocal(file, spec);
      if (local) queue.push([...chain, local]);
      else if (!spec.startsWith(".") && !reached.has(spec)) reached.set(spec, chain);
    }
  }
  return reached;
}

describe("the code a first visit runs (CI-1)", () => {
  const reached = packagesReached();

  it("walks the egg screen's own code, so a pass is not an empty search", () => {
    expect([...reached.keys()]).toEqual(expect.arrayContaining(["react", "react-dom/client", "zustand"]));
    expect(reached.has("@lingxi/brain"), "the egg screen compiles its circuit").toBe(true);
  });

  it("does not reach the motion library", () => {
    const motion = [...reached].filter(
      ([spec]) => spec === "motion" || spec.startsWith("motion/") || spec === "framer-motion",
    );
    expect(
      motion.map(([spec, chain]) => `${spec} <- ${chain.map((f) => f.slice(src.length + 1)).join(" <- ")}`),
      "the egg screen is drawn with CSS animations (hatch.css), not the library",
    ).toEqual([]);
  });
});
