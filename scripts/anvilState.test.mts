/**
 * a run's anvil spills its chain states into the run's own folder, and the run removes them once anvil has stopped
 * (e2e/harness/anvilState.ts). An earlier version listed ~/.foundry/anvil/tmp around anvil's start instead, and missed: anvil makes its
 * folder only when it first spills. Here a real anvil is made to spill, so the test proves what R78's did not.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { anvilStatesDir, removeAnvilStates } from "../e2e/harness/anvilState.ts";
import * as procs from "../e2e/harness/procs.ts";

const { forkArgs } = (procs as unknown as { default: typeof procs }).default ?? procs;
const root = join(import.meta.dirname, "..");
const scratch = mkdtempSync(join(tmpdir(), "lingxi-anvil-states-"));
afterAll(() => rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const hasAnvil = spawnSync("anvil", ["--version"], { stdio: "ignore" }).status === 0;
const freePort = () =>
  new Promise<number>((yes, no) => {
    const s = createServer();
    s.once("error", no);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as { port: number };
      s.close(() => yes(port));
    });
  });
const rpc = async (port: number, method: string, params: unknown[] = []) =>
  (await (
    await fetch(`http://127.0.0.1:${port}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    })
  ).json()) as { result?: unknown };
const files = (dir: string): number =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).reduce(
        (n, e) => n + (e.isDirectory() ? files(join(dir, e.name)) : 1),
        0,
      )
    : 0;

describe("a fork run keeps anvil's states in its own folder, and removes them", () => {
  it("the fork's anvil is told to spill into the run's folder", () => {
    const run = join(scratch, "run-a");
    const args = forkArgs({ rpc: "https://rpc.example", block: 1 } as never, 8545, anvilStatesDir(run));
    expect(args.slice(args.indexOf("--cache-path"), args.indexOf("--cache-path") + 2)).toEqual([
      "--cache-path",
      join(run, "anvil-states"),
    ]);
  });

  it("every anvil the suites start is given such a folder", () => {
    const read = (p: string) => readFileSync(join(root, p), "utf8");
    expect(read("e2e/harness/run.ts")).toMatch(/forkArgs\(FORK, forkPort, anvilStatesDir\(dir\)\)/);
    expect(read("scripts/fork-tests.mts")).toMatch(/forkArgs\(fork, port, anvilStatesDir\(dir\)\)/);
    expect(read("services/api/test/healthChain.fork.test.ts")).toMatch(/"--cache-path", join\(own, "anvil-states"\)/);
    // and each removes it once its anvil has stopped
    expect(read("e2e/harness/run.ts").match(/removeAnvilStates\((dir|run\.dir)\)/g)?.length).toBe(2);
    expect(read("scripts/fork-tests.mts")).toMatch(
      /await stopSaving\(anvil\);\n\s+\/\/[^\n]*\n\s+removeAnvilStates\(dir\);/,
    );
  });

  it("removes the run's states, and a run with none is no error", () => {
    const run = join(scratch, "run-b");
    mkdirSync(join(anvilStatesDir(run), "anvil-state-x"), { recursive: true });
    writeFileSync(join(anvilStatesDir(run), "anvil-state-x", "0xabc.json"), "{}");
    removeAnvilStates(run);
    expect(existsSync(anvilStatesDir(run))).toBe(false);
    expect(() => removeAnvilStates(join(scratch, "no-such-run"))).not.toThrow();
  });

  it.skipIf(!hasAnvil)(
    "a real anvil that spills writes into the given folder, and its states are gone after",
    async () => {
      const run = join(scratch, "run-c");
      mkdirSync(run, { recursive: true });
      const port = await freePort();
      const node = spawn("anvil", ["--port", String(port), "--silent", "--cache-path", anvilStatesDir(run)], {
        stdio: "ignore",
      });
      const gone = new Promise<void>((yes) => node.once("exit", () => yes()));
      try {
        for (let i = 0; i < 100 && !(await rpc(port, "eth_blockNumber").catch(() => null)); i++)
          await new Promise((r) => setTimeout(r, 100));
        // more blocks than anvil keeps in memory, so older states spill to disk
        for (let i = 0; i < 8; i++) await rpc(port, "anvil_mine", ["0x64"]);
        expect(await rpc(port, "eth_blockNumber")).toMatchObject({ result: "0x320" });
        for (let i = 0; i < 50 && files(anvilStatesDir(run)) === 0; i++) await new Promise((r) => setTimeout(r, 100));
        expect(files(anvilStatesDir(run)), "states spilled into the run's folder").toBeGreaterThan(0);
      } finally {
        node.kill("SIGKILL");
        await gone;
      }
      // a hard stop leaves them (as on Windows): the run removes them
      removeAnvilStates(run);
      expect(existsSync(anvilStatesDir(run))).toBe(false);
    },
    60_000,
  );
});
