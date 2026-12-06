/**
 * The founder eggs on the suite's fork (plan 47 A3), shared by the founder spec and journey 32: FounderEggs and
 * FounderLook deployed by the contracts' own script as a rehearsal (the registry's owner impersonated, the sale opened
 * a day ago so the holders' day is over), and a server and games started against that deployment, as the real site
 * would run once the record names the eggs. Every write is to the local fork.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Address, type PublicClient, createPublicClient, http, toHex } from "viem";
import { ROOT, type Run, testAccount } from "../harness/run";
import { answers, freePort, start, type Started, waitFor } from "../harness/procs";

export const keyOf = (i: number) => toHex(testAccount(i).getHdKey().privateKey!);
const node = process.execPath;
const tsx = join(ROOT, "node_modules/tsx/dist/cli.mjs");
const vite = join(ROOT, "apps/web/node_modules/vite/bin/vite.js");

export interface Founders {
  eggs: Address;
  look: Address;
  block: number;
  api: string;
  web: string[];
  pub: PublicClient;
  procs: Array<Started & { child?: import("node:child_process").ChildProcess }>;
}

export interface FounderOptions {
  /** the test wallets whose built-in keys the games sign with, one game each (default 0, 1 and 2) */
  wallets?: number[];
  /** origins beyond the games' own that the server lets in (a page served elsewhere, as journey 32's wallet game) */
  origins?: string[];
}

/**
 * Deploys FounderEggs and FounderLook on the fork by the contracts' own script, as a rehearsal, with the sale opened a
 * day and an hour ago (so the holders' day is over and anyone may buy), and writes them into the deployment record
 * `file` (a copy of the run's). Shared with the season pass's and keepsakes' fork (helpers/passes.ts), where the
 * keepsakes are then deployed knowing the founders, as on X Layer.
 */
export async function deployFounders(
  run: Run,
  file: string,
  pub: PublicClient,
): Promise<{ eggs: Address; look: Address; block: number }> {
  // the fork's clock is the real one (the harness set it): the sale opened a day and an hour ago, so anyone may buy
  const opens = new Date(Number((await pub.getBlock()).timestamp) * 1000 - 25 * 3600_000).toISOString();
  const deploy = () =>
    spawnSync(
      node,
      [tsx, "scripts/deploy-founders.ts", "--deployment", file, "--opens", opens, "--rpc", run.fork.rpc, "--dry"],
      { cwd: join(ROOT, "packages/chain"), encoding: "utf8" },
    );
  // a fork busy with the servers' readings can time a transaction out; the rehearsal deploys afresh, so it is run again
  let out = deploy();
  if (!/FounderEggs 0x/.test(out.stdout)) out = deploy();
  const m = /FounderEggs (0x[0-9a-fA-F]{40}) \(block (\d+)\), FounderLook (0x[0-9a-fA-F]{40})/.exec(out.stdout);
  if (!m) throw new Error(`the founder eggs did not deploy on the fork: ${(out.stderr || out.stdout).slice(-600)}`);
  const eggs = m[1] as Address;
  const block = Number(m[2]);
  const look = m[3] as Address;
  const base = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  writeFileSync(
    file,
    JSON.stringify({ ...base, founderEggs: eggs, founderEggsBlock: block, founderLook: look }, null, 2),
  );
  return { eggs, look, block };
}

/** Deploys the founder eggs on the fork and starts a server and the games that know them. */
export async function startFounders(run: Run, opts: FounderOptions = {}): Promise<Founders> {
  const wallets = opts.wallets ?? [0, 1, 2];
  const dir = join(run.dir, "founders");
  mkdirSync(join(dir, "stores", "diaries"), { recursive: true });
  const pub = createPublicClient({ transport: http(run.fork.rpc, { timeout: 180_000 }) }) as PublicClient;
  const file = join(dir, "deployment.json");
  const base = JSON.parse(readFileSync(join(run.dir, "deployment.json"), "utf8")) as Record<string, unknown>;
  writeFileSync(file, JSON.stringify(base, null, 2));
  const { eggs, block, look } = await deployFounders(run, file, pub);

  const procs: Founders["procs"] = [];
  const apiPort = await freePort();
  const api = `http://127.0.0.1:${apiPort}`;
  const webPorts: number[] = [];
  for (let i = 0; i < wallets.length; i++) webPorts.push(await freePort());
  const s = (f: string) => join(dir, "stores", f);
  writeFileSync(s("relayer.env"), `K=${keyOf(3)}\n`);
  const stores = Object.fromEntries(
    [
      "DECOR",
      "HOMES",
      "HISTORY",
      "SALES",
      "GOALS",
      "PAPERS",
      "SIT",
      "ARENA",
      "SEASON",
      "AGENT",
      "LIBRARY",
      "BRAIN",
      "PACKETS",
      "CIRCUITS",
      "CONSENTS",
      "PUSH",
      "SPONSOR",
      "MARKET_V1",
      "REFS",
      "VILLAGE",
      "POD_CLAIMS",
      "FOUNDERS",
    ].map((k) => [`LINGXI_${k}_STORE`, s(`${k.toLowerCase()}.json`)]),
  );
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...stores,
    PORT: String(apiPort),
    LINGXI_HOST: "127.0.0.1",
    LINGXI_RPC: run.fork.rpc,
    LINGXI_DEPLOYMENT: file,
    LINGXI_ORIGINS: [...webPorts.map((p) => `http://localhost:${p}`), ...(opts.origins ?? [])].join(","),
    LINGXI_REGISTRY_FROM: String(run.fork.block),
    LINGXI_PACKETS_FROM: String(run.fork.block),
    LINGXI_MARKET_OKB_FROM: String(run.fork.block),
    LINGXI_MARKET_BEM_FROM: String(run.fork.block),
    LINGXI_PROCESSOR_FROM: String(run.fork.block),
    LINGXI_CONSENTS_FROM: String(run.fork.block),
    LINGXI_FOUNDERS_FROM: String(block),
    LINGXI_TEAM_FILE: s("team.json"),
    LINGXI_LANE_FILE: s("lane.json"),
    LINGXI_DIARY_DIR: s("diaries"),
    LINGXI_DUELS_DIR: s("duels"),
    LINGXI_DAILY_FILE: s("daily.json"),
    LINGXI_STANDINGS_FILE: s("standings.json"),
    LINGXI_RELAY_QUOTA_FILE: s("relay-quota.json"),
    LINGXI_RELAYER_KEY_FILE: s("relayer.env"),
    LINGXI_RELAY_PER_HOUR: "1000",
    LINGXI_RELAY_NEWCOMER_SHARE: "1",
    LINGXI_SECRETS: join(dir, "no-secrets.env"),
    LINGXI_IP_KEY_FILE: join(dir, "ip-key"),
  };
  for (const k of [
    "LINGXI_VOUCHER_KEY_FILE",
    "LINGXI_PUSH_KEY_FILE",
    "LINGXI_STATIC",
    "LINGXI_TAPERELAY_KEY_FILE",
    "LINGXI_VILLAGE_KEY_FILE",
  ])
    delete env[k];
  const server = start("founder-server", node, [tsx, "src/server.ts"], {
    cwd: join(ROOT, "services/api"),
    env,
    log: join(dir, "server.log"),
  });
  procs.push(server);
  await waitFor("the founders' server", () => answers(`${api}/api/founders`), 120_000, server.log);
  // as the harness does for its own server (run.ts, P3a): the server's background readings fetch thousands of slots from
  // X Layer through the fork on their first pass, and a player's transaction waits behind them; specs start after
  await waitFor(
    "the founders' server's first pass",
    async () => {
      const h = (await (await fetch(`${api}/api/health`)).json()) as { detail?: { jobsRan?: Record<string, boolean> } };
      return Object.values(h.detail?.jobsRan ?? { none: false }).every(Boolean);
    },
    900_000,
    server.log,
  );
  const web: string[] = [];
  for (const [i, port] of webPorts.entries()) {
    const p = start(`founder-web${i}`, node, [vite, "--port", String(port), "--strictPort", "--host", "localhost"], {
      cwd: join(ROOT, "apps/web"),
      env: {
        ...process.env,
        LINGXI_E2E: "1",
        LINGXI_VITE_CACHE: join(dir, `vite-cache-${i}`),
        VITE_CHAIN: "rehearsal",
        VITE_RPC: run.fork.rpc,
        VITE_API_URL: api,
        VITE_LIVE_URL: `${api.replace("http", "ws")}/live`,
        VITE_DEV_KEY: keyOf(wallets[i]!),
        VITE_FOUNDER_EGGS: eggs,
        VITE_FOUNDER_LOOK: look,
        VITE_FOUNDER_EGGS_BLOCK: String(block),
      },
      log: join(dir, `web${i}.log`),
    });
    procs.push(p);
    const url = `http://localhost:${port}`;
    await waitFor(`the founders' game ${i}`, () => answers(`${url}/play.html`), 120_000, p.log);
    web.push(url);
  }
  return { eggs, look, block, api, web, pub, procs };
}
