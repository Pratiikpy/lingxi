/**
 * HB8-18: every paid or on-chain write the game sends is handled the honest way when it is sent and not confirmed yet:
 * the screen says so and stays busy while it is followed (game/sent.ts `whileSent`), or the flow is followed and goes
 * on once X Layer confirms it (`withFollow`, or its own follow-up). No screen may then say the write "didn't go
 * through", nor offer to send it again while it is on its way. Each write is listed here by the call that sends it; a
 * new write, or one whose handling is taken out, fails this list. The founder card, the pass card, the keepsake row and
 * the founder's mark have tests of their own that press through the whole thing (founderPending, passPending,
 * keepsakePending, crownPending), as do the shared helpers (sent.test.ts) and the store flows below.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..");

/** [file, the call that sends the write]: each must be followed, or its catch must hand the error to the follow. */
const SITES: Array<[string, string]> = [
  ["play/Adoption.tsx", "const run = async (key: string, fn: () => Promise<string>)"],
  ["play/Adoption.tsx", "await withdrawFromCentre(pet);"],
  ["play/Extras.tsx", "const run = async (key: string, fn: (w: WalletClient)"],
  ["play/HolderGift.tsx", "await claimGift(publicClient, w, terms, way);"],
  ["play/Home.tsx", "await openHome(publicClient"],
  ["play/Home.tsx", "await moveIntoHome(publicClient"],
  ["play/Home.tsx", "await publishHomePage(publicClient"],
  ["play/Home.tsx", "if (out) await takeOutfitFromHome"],
  ["play/ItemShop.tsx", "const run = async (key: string, fn: (w: Awaited"],
  ["play/Studio.tsx", "markPublished(id, r.id.toString());"],
  ["play/FashionMarket.tsx", "const run = async (key: string, fn: (w: Awaited"],
  ["play/NameClaim.tsx", "await setNameOnChain(publicClient"],
  ["game/chainSave.ts", "checkpointOnChain("],
  ["game/chainSave.ts", "setSitterOnChain(publicClient, wallet, dep, BigInt(record.petId), key"],
  ["game/chainSave.ts", '"0x0000000000000000000000000000000000000000"'],
  ["game/chainSave.ts", "setSitterOnChain(publicClient, wallet, dep, BigInt(record.petId), who"],
  ["game/chainSave.ts", 'paidReceipt(publicClient, tx, "fund")'],
  ["game/chainHelpers.ts", "checkpointOnChain("],
  ["game/chainKeep.ts", 'paidReceipt(publicClient, tx, "move")'],
  ["game/chainKeep.ts", "setBrainOnChain("],
  ["game/chainMind.ts", "await tapeOutYourself("],
  ["game/chainMind.ts", "setBrainOnChain("],
  ["game/chainFamily.ts", "allowPartnerOnChain(publicClient"],
  ["game/chainFamily.ts", "withdrawConsentOnChain(publicClient"],
  ["game/chainFamily.ts", "await breedOnChain("],
  ["game/packets.ts", "await claimPacket("],
  ["game/packets.ts", "await collectPacket("],
  ["game/packets.ts", "await refundPacket("],
];

/** Whether the write at `at` is wrapped in withFollow, or the catch after it hands a pending write to the follow. */
function handled(lines: string[], at: number): boolean {
  for (let i = Math.max(0, at - 10); i <= at; i++) if (/withFollow\(/.test(lines[i] ?? "")) return true;
  const c = lines.findIndex((l, i) => i > at && /\} catch \(e\) \{/.test(l));
  if (c < 0) return false;
  return lines.slice(c, c + 12).some((l) => /whileSent\(|sentTx\(|instanceof StillPending/.test(l));
}

describe("every write the game sends, sent and not confirmed yet (HB8-18)", () => {
  for (const [file, call] of SITES)
    it(`${file}: ${call.slice(0, 60)}`, () => {
      const lines = readFileSync(join(SRC, file), "utf8").split("\n");
      const at = lines.findIndex((l) => l.includes(call));
      expect(at, "the write is still where it was").toBeGreaterThanOrEqual(0);
      expect(handled(lines, at), "followed, or its catch hands it to the follow").toBe(true);
    });
});
