/**
 * Every season-pass and keepsake screen's words for what did not happen (plan 47 A4, A5; done checks "every refusal
 * reads well"), in the game's plain voice: what changed (nothing, unless it says otherwise) and what to do next. One
 * table, so a refusal reads the same on the season sheet, in the shop and on the Pet page.
 */
import type { PaidProblem } from "../../game/paidProblem";

type Lang = "en" | "zh";
type Words = Record<PaidProblem, [en: string, zh: string]>;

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
    "It was sent to X Layer and isn't confirmed yet. Don't pay again: it shows here once X Layer confirms it.",
    "已经发到 X Layer，还没有确认。请不要再付一次：X Layer 确认后它会显示在这里。",
  ],
  cancelledInWallet: [
    "It was cancelled in your wallet before X Layer took it, so nothing was bought; only the cancel's small network fee was spent.",
    "它在钱包里被取消了，X Layer 没有收到，所以什么都没买；只花掉了取消用的一点网络费。",
  ],
  notEnoughOkb: [
    "This wallet doesn't hold enough OKB on X Layer for that (the price plus a small network fee). Nothing was taken.",
    "这个钱包在 X Layer 上的 OKB 不够（价钱加一点网络费）。没有扣任何东西。",
  ],
  notInSeason: [
    "That season's pass is sold only while its season is on. Nothing was taken; it comes round again every 16 weeks.",
    "这个季节的季票只在当季出售。没有扣任何东西；它每 16 周会再来一次。",
  ],
  alreadyOwned: [
    "That wallet already holds this season's pass, and a wallet holds each one once. Nothing was taken.",
    "这个钱包已经有这一季的季票了，每个钱包每季只能有一张。没有扣任何东西。",
  ],
  priceMoved: [
    "The price changed a moment ago. Nothing was taken; look at the new price and try again.",
    "价格刚刚变了。没有扣任何东西，请看看新价格再试。",
  ],
  wrongPayment: [
    "The payment didn't match the price, so the contract turned it down. Nothing was taken.",
    "付的钱和价格对不上，合约没有收。没有扣任何东西。",
  ],
  noEdition: ["There is no pass for that season yet. Nothing was taken.", "这个季节还没有季票。没有扣任何东西。"],
  soldOut: [
    "This season's pieces have all been made, so no more passes can be sold. Nothing was taken.",
    "这一季的物件已经全部做完了，季票卖完了。没有扣任何东西。",
  ],
  badAddress: [
    "That isn't a wallet address. A friend's address starts with 0x and has 40 more letters and numbers.",
    "这不是钱包地址。朋友的地址以 0x 开头，后面还有 40 位字母和数字。",
  ],
  tooEarly: [
    "That day hasn't come yet on X Layer. Nothing was taken; the row says the date it opens.",
    "在 X Layer 上还没到那一天。没有扣任何东西；这一行写着开放的日期。",
  ],
  notSaved: [
    "X Layer doesn't have a save from that day or later yet. Save today first (Pet page, On X Layer), then make it. Nothing was taken.",
    "X Layer 上还没有那天或之后的存档。请先存一次今天（宠物页的「链上」），再来制作。没有扣任何东西。",
  ],
  alreadyMade: [
    "That day's keepsake has already been made for this pet; each day has one. Nothing was taken.",
    "这只宠物那一天的纪念已经做过了，每一天只有一份。没有扣任何东西。",
  ],
  notPetOwner: [
    "This wallet doesn't own that pet on X Layer. Connect the wallet that keeps it. Nothing was taken.",
    "这个钱包在 X Layer 上不拥有这只宠物。请连接保管它的钱包。没有扣任何东西。",
  ],
  otherWallet: [
    "The wallet that opened isn't the one that keeps this pet. Switch to that wallet and try again. Nothing was taken.",
    "打开的钱包不是保管这只宠物的那个。请换成那个钱包再试。没有扣任何东西。",
  ],
  deviceKept: [
    "This pet is kept by this device's own key. Move it to your wallet first (Pet page, On X Layer), then make its keepsake.",
    "这只宠物由这台设备自己的钥匙保管。请先把它移到你的钱包（宠物页的「链上」），再制作纪念。",
  ],
  badDay: ["That isn't one of the keepsake days. Nothing was taken.", "那不是纪念日。没有扣任何东西。"],
  notTransferable: [
    "A keepsake stays with whoever raised the pet; it can't be sent or sold.",
    "纪念只属于养大宠物的人，不能转送，也不能卖。",
  ],
  nothingOwed: ["There is nothing to send just now.", "现在没有要转出的钱。"],
  transferFailed: ["The transfer didn't go through. Nothing was lost.", "转账没有成功。什么都没丢。"],
  badTerms: ["That request wasn't valid, so nothing happened.", "这个请求无效，什么都没发生。"],
  unread: ["X Layer couldn't be read just now. Try again in a moment.", "暂时读不到 X Layer，请稍后再试。"],
  failed: ["That didn't go through. Nothing changed; try again in a moment.", "没有成功。什么都没变，请稍后再试。"],
};

export const paidText = (p: PaidProblem, lang: Lang): string => WORDS[p][lang === "zh" ? 1 : 0];

/** For the tests: every problem has both languages. */
export const PAID_PROBLEMS = Object.keys(WORDS) as PaidProblem[];
