/**
 * The season pass and the keepsakes on the suite's fork (plan 47 A4, A5), shared by the season-pass and keepsake specs:
 * both contracts deployed by their own scripts as rehearsals (`--dry`: the market's and the registry's owners
 * impersonated, every value read back), then a server and games started against that deployment, as the real site
 * would run once the record names them. A game may be started with no server (`serverless`): its clock is then X
 * Layer's latest block, so moving the fork's clock moves the game's days too, as the keepsake spec needs. Every write is
 * to the local fork.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Address, type PublicClient, createPublicClient, http, toHex } from "viem";
import { ROOT, type Run, testAccount } from "../harness/run";
import { answers, freePort, start, type Started, waitFor } from "../harness/procs";
import { deployFounders } from "./founders";

const keyOf = (i: number) => toHex(testAccount(i).getHdKey().privateKey!);

const node = process.execPath;
const tsx = join(ROOT, "node_modules/tsx/dist/cli.mjs");
const vite = join(ROOT, "apps/web/node_modules/vite/bin/vite.js");

export interface Passes {
  pass: Address;
  passBlock: number;
  items: Record<string, Record<string, number>>;
  keepsakes: Address;
  keepsakesBlock: number;
  /** the founder eggs, when they were deployed first (`founders`): all three of plan 47's contracts on one fork */
  founders: { eggs: Address; look: Address; block: number } | null;
  /** the server, when one was started */
  api: string | null;
  web: string[];
  pub: PublicClient;
  procs: Array<Started & { child?: import("node:child_process").ChildProcess }>;
}

function deploy(script: string, args: string[]): string {
  const run = () =>
    spawnSync(node, [tsx, `scripts/${script}`, ...args, "--dry"], {
      cwd: join(ROOT, "packages/chain"),
      encoding: "utf8",
    });
  // a fork busy with the servers' readings can time a transaction out; a rehearsal deploys afresh, so it runs again
  let out = run();
  if (out.status !== 0) out = run();
  if (out.status !== 0) throw new Error(`${script} failed on the fork: ${(out.stderr || out.stdout).slice(-600)}`);
  return out.stdout;
}

/**
 * Deploys the season pass and the keepsakes on the fork and starts a server (unless serverless) and the games; `origins`
 * are further games the server answers, which the caller serves itself. With `founders`, the founder eggs are deployed
 * first (helpers/founders.ts) and the keepsakes made knowing them, as on X Layer: every contract of plan 47 on one fork,
 * for the page-wide suites.
 */
export async function startPasses(
  run: Run,
  opts: { wallets?: number[]; serverless?: boolean; origins?: string[]; founders?: boolean } = {},
): Promise<Passes> {
  const wallets = opts.wallets ?? [0, 1];
  const dir = join(run.dir, opts.founders ? "plan47" : opts.serverless ? "passes-serverless" : "passes");
  mkdirSync(join(dir, "stores", "diaries"), { recursive: true });
  const pub = createPublicClient({ transport: http(run.fork.rpc, { timeout: 180_000 }) }) as PublicClient;
  const file = join(dir, "deployment.json");
  writeFileSync(file, readFileSync(join(run.dir, "deployment.json"), "utf8"));
  const founders = opts.founders ? await deployFounders(run, file, pub) : null;
  const base = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  const rpc = ["--deployment", file, "--rpc", run.fork.rpc];
  const passOut = deploy("deploy-season-pass.ts", rpc);
  const pm = /SeasonPass (0x[0-9a-fA-F]{40}) \(block (\d+)\); items (\{.*\})/.exec(passOut);
  if (!pm) throw new Error(`the season pass did not deploy: ${passOut.slice(-600)}`);
  const keepOut = deploy("deploy-keepsakes.ts", founders ? rpc : [...rpc, "--no-founders"]);
  const km = /Keepsakes (0x[0-9a-fA-F]{40}) \(block (\d+)\)/.exec(keepOut);
  if (!km) throw new Error(`the keepsakes did not deploy: ${keepOut.slice(-600)}`);
  const out = {
    pass: pm[1] as Address,
    passBlock: Number(pm[2]),
    items: JSON.parse(pm[3]!) as Record<string, Record<string, number>>,
    keepsakes: km[1] as Address,
    keepsakesBlock: Number(km[2]),
    founders,
  };
  writeFileSync(
    file,
    JSON.stringify(
      {
        ...base,
        seasonPass: out.pass,
        seasonPassBlock: out.passBlock,
        seasonItems: out.items,
        keepsakes: out.keepsakes,
        keepsakesBlock: out.keepsakesBlock,
      },
      null,
      2,
    ),
  );

  const procs: Passes["procs"] = [];
  const webPorts: number[] = [];
  for (let i = 0; i < wallets.length; i++) webPorts.push(await freePort());
  let api: string | null = null;
  if (!opts.serverless) {
    const apiPort = await freePort();
    api = `http://127.0.0.1:${apiPort}`;
    const s = (f: string) => join(dir, "stores", f);
    writeFileSync(s("relayer.env"), `K=${keyOf(3)}\n`);
    const stores = Object.fromEntries(
      ["DECOR", "HOMES", "HISTORY", "SALES", "GOALS", "PAPERS", "SIT", "ARENA", "SEASON", "AGENT", "LIBRARY"]
        .concat(["BRAIN", "PACKETS", "CIRCUITS", "CONSENTS", "PUSH", "SPONSOR", "MARKET_V1", "REFS", "VILLAGE"])
        .concat(["POD_CLAIMS", "FOUNDERS"])
        .map((k) => [`LINGXI_${k}_STORE`, s(`${k.toLowerCase()}.json`)]),
    );
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      ...stores,
      PORT: String(apiPort),
      LINGXI_HOST: "127.0.0.1",
      LINGXI_RPC: run.fork.rpc,
      LINGXI_DEPLOYMENT: file,
      // the games started here, and any the caller serves itself (a wallet game with no built-in key)
      LINGXI_ORIGINS: [...webPorts.map((p) => `http://localhost:${p}`), ...(opts.origins ?? [])].join(","),
      LINGXI_REGISTRY_FROM: String(run.fork.block),
      LINGXI_PACKETS_FROM: String(run.fork.block),
      LINGXI_MARKET_OKB_FROM: String(run.fork.block),
      LINGXI_MARKET_BEM_FROM: String(run.fork.block),
      LINGXI_PROCESSOR_FROM: String(run.fork.block),
      LINGXI_CONSENTS_FROM: String(run.fork.block),
      ...(founders ? { LINGXI_FOUNDERS_FROM: String(founders.block) } : {}),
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
    const server = start("passes-server", node, [tsx, "src/server.ts"], {
      cwd: join(ROOT, "services/api"),
      env,
      log: join(dir, "server.log"),
    });
    procs.push(server);
    await waitFor("the passes' server", () => answers(`${api}/api/health`), 120_000, server.log);
    await waitFor(
      "the passes' server's first pass",
      async () => {
        const h = (await (await fetch(`${api}/api/health`)).json()) as {
          detail?: { jobsRan?: Record<string, boolean> };
        };
        return Object.values(h.detail?.jobsRan ?? { none: false }).every(Boolean);
      },
      900_000,
      server.log,
    );
  }
  const web: string[] = [];
  for (const [i, port] of webPorts.entries()) {
    const p = start(`passes-web${i}`, node, [vite, "--port", String(port), "--strictPort", "--host", "localhost"], {
      cwd: join(ROOT, "apps/web"),
      env: {
        ...process.env,
        LINGXI_E2E: "1",
        LINGXI_VITE_CACHE: join(dir, `vite-cache-${i}`),
        VITE_CHAIN: "rehearsal",
        VITE_RPC: run.fork.rpc,
        // no server: the game's clock is X Layer's latest block (game/clockSources.ts)
        VITE_API_URL: api ?? "",
        VITE_LIVE_URL: api ? `${api.replace("http", "ws")}/live` : "",
        VITE_DEV_KEY: keyOf(wallets[i]!),
        VITE_SEASON_PASS: out.pass,
        VITE_SEASON_PASS_BLOCK: String(out.passBlock),
        VITE_SEASON_ITEMS: JSON.stringify(out.items),
        VITE_KEEPSAKES: out.keepsakes,
        VITE_KEEPSAKES_BLOCK: String(out.keepsakesBlock),
        ...(founders
          ? {
              VITE_FOUNDER_EGGS: founders.eggs,
              VITE_FOUNDER_LOOK: founders.look,
              VITE_FOUNDER_EGGS_BLOCK: String(founders.block),
            }
          : {}),
      },
      log: join(dir, `web${i}.log`),
    });
    procs.push(p);
    const url = `http://localhost:${port}`;
    await waitFor(`the passes' game ${i}`, () => answers(`${url}/play.html`), 120_000, p.log);
    web.push(url);
  }
  return { ...out, api, web, pub, procs };
}

/** Moves the fork's clock on by `days` and mines a block, so the chain (and a serverless game) is that much later. */
export async function moveClock(pub: PublicClient, days: number): Promise<void> {
  await pub.request({ method: "evm_increaseTime" as never, params: [days * 86_400] as never });
  await pub.request({ method: "evm_mine" as never, params: [] as never });
}
