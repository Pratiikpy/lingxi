/**
 * Every founder screen's words for what did not happen (plan 47 A3, done check 7), in the game's plain voice, each
 * saying what changed (nothing, unless it says otherwise) and what to do next. One table, so a refusal reads the same on
 * the egg screen, in the shop and on the Pet page.
 */
import type { FounderProblem } from "../../game/founderProblem";

type Lang = "en" | "zh";
type Words = Record<FounderProblem, [en: string, zh: string]>;

const WORDS: Words = {
  noWallet: [
    "No wallet found in this browser. Open Lingxi in the OKX Wallet app, or a browser with a wallet.",
    "这个浏览器里没有钱包。请在 OKX 钱包应用里打开灵犀，或用装了钱包的浏览器。",
  ],
  wrongNetwork: [
    "Your wallet is on another network. Switch it to X Layer and try again; nothing was sent.",
    "钱包现在在别的网络上。请切换到 X Layer 再试；什么都没有发出。",
  ],
  revertedOnChain: [
    "It reached X Layer and was turned down there, so its network fee was spent; nothing else was taken. Try again.",
    "它到了 X Layer，但在那里被拒绝了，所以花掉了网络费，别的什么都没扣。请再试一次。",
  ],
  cannotReceive: [
    "This wallet can't receive it: its address runs code that refuses tokens (a smart-account setting). Nothing was taken. Use a plain wallet address, or a smart account that accepts NFTs.",
    "这个钱包收不了它：它的地址运行着会拒收代币的代码（智能账户的设置）。没有扣任何东西。请换一个普通钱包地址，或能接收 NFT 的智能账户。",
  ],
  rejected: ["Nothing was signed, so nothing changed.", "没有签名，所以什么都没变。"],
  stillPending: [
    "It was sent to X Layer and isn't confirmed yet. Don't pay again: the eggs show here once X Layer confirms it.",
    "已经发到 X Layer，还没有确认。请不要再付一次：X Layer 确认后蛋会显示在这里。",
  ],
  cancelledInWallet: [
    "It was cancelled in your wallet before X Layer took it, so nothing was bought; only the cancel's small network fee was spent.",
    "它在钱包里被取消了，X Layer 没有收到，所以什么都没买；只花掉了取消用的一点网络费。",
  ],
  notEnoughOkb: [
    "This wallet doesn't hold enough OKB on X Layer for that (the eggs plus a small network fee). Nothing was taken.",
    "这个钱包在 X Layer 上的 OKB 不够（蛋的价钱加一点网络费）。没有扣任何东西。",
  ],
  soldOut: ["The founder eggs are all sold. Nothing was taken.", "创始蛋已经卖完了。没有扣任何东西。"],
  notOpen: [
    "The sale isn't open right now. Nothing was taken; the card says when it opens or closed.",
    "现在不在发售时间。没有扣任何东西；卡片上写着开售或结束的时间。",
  ],
  saleClosed: ["The sale has closed. Nothing was taken.", "发售已经结束了。没有扣任何东西。"],
  walletFull: [
    "This wallet already has as many founder eggs as one wallet may buy. Nothing was taken.",
    "这个钱包买的创始蛋已经到上限了。没有扣任何东西。",
  ],
  priceMoved: [
    "The price changed a moment ago. Nothing was taken; look at the new price and try again.",
    "价格刚刚变了。没有扣任何东西，请看看新价格再试。",
  ],
  wrongPayment: [
    "The payment didn't match the price, so the contract turned it down. Nothing was taken.",
    "付的钱和价格对不上，合约没有收。没有扣任何东西。",
  ],
  notHolder: [
    "The first day is for TapeOut holders, and this wallet's holding couldn't be proven. Everyone can buy from the second day.",
    "第一天只给 TapeOut 持有人，这个钱包的持有没能证明。第二天起人人都能买。",
  ],
  noHolderWay: [
    "The first day is for TapeOut holders: a TapeCode-Test1, a Rig, or at least 0.1 BEM or 10 FAB at the snapshot. This wallet holds none of them; everyone can buy from the second day. Nothing was taken.",
    "第一天只给 TapeOut 持有人：持有 TapeCode-Test1、矿机，或在快照时持有至少 0.1 BEM 或 10 FAB。这个钱包都没有；第二天起人人都能买。没有扣任何东西。",
  ],
  tokenTied: [
    "That holder NFT already bought eggs for another wallet, and one NFT serves one wallet. Nothing was taken.",
    "这枚持有人 NFT 已经给另一个钱包买过蛋了，一枚 NFT 只能给一个钱包用。没有扣任何东西。",
  ],
  unknownCollection: [
    "That NFT isn't one of the holder collections. Nothing was taken.",
    "这枚 NFT 不在持有人系列里。没有扣任何东西。",
  ],
  notEggOwner: [
    "That egg has been used already, or this wallet no longer holds it. Nothing changed.",
    "这颗蛋已经用掉了，或者已经不在这个钱包里了。什么都没变。",
  ],
  notPetOwner: [
    "This wallet doesn't own that pet on X Layer. Connect the wallet that keeps it. Nothing changed.",
    "这个钱包在 X Layer 上不拥有这只宠物。请连接保管它的钱包。什么都没变。",
  ],
  otherWallet: [
    "The wallet that opened isn't the one that keeps this pet. Switch to that wallet and try again. Nothing changed.",
    "打开的钱包不是保管这只宠物的那个。请换成那个钱包再试。什么都没变。",
  ],
  alreadyFounder: [
    "This pet is a founder already, and a pet carries one number for life. The egg was not used.",
    "这只宠物已经是创始宠物了，一只宠物一辈子只有一个编号。蛋没有被用掉。",
  ],
  deviceKept: [
    "This pet is kept by this device's own key. Move it to your wallet first (Pet page, On X Layer), then give it the mark.",
    "这只宠物由这台设备自己的钥匙保管。请先把它移到你的钱包（宠物页的「链上」），再戴上印记。",
  ],
  notStarter: [
    "X Layer didn't accept this pet's starting brain, so nothing was hatched and the egg is still yours.",
    "X Layer 没有接受这只宠物的初始大脑，所以没有孵化，蛋还在你这里。",
  ],
  reserveSpent: ["No eggs are left to give.", "没有可以赠送的蛋了。"],
  nothingOwed: ["There is nothing to send just now.", "现在没有要转出的钱。"],
  transferFailed: ["The transfer didn't go through. Nothing was lost.", "转账没有成功。什么都没丢。"],
  badTerms: ["That request wasn't valid, so nothing happened.", "这个请求无效，什么都没发生。"],
  unread: ["X Layer couldn't be read just now. Try again in a moment.", "暂时读不到 X Layer，请稍后再试。"],
  failed: ["That didn't go through. Nothing changed; try again in a moment.", "没有成功。什么都没变，请稍后再试。"],
};

export const problemText = (p: FounderProblem, lang: Lang): string => WORDS[p][lang === "zh" ? 1 : 0];

/** For the tests: every problem has both languages. */
export const PROBLEMS = Object.keys(WORDS) as FounderProblem[];
