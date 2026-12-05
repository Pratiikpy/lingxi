/** Landing page words, English and Chinese. Short, warm, specific; no filler. */

/**
 * Every count the landing states, in one place: facts.test.ts holds each to the game's own data (the rooms, the story
 * quests and their arcs, the dailies, the wardrobe, the residents, Builders' Lane and the market's royalty cap), so a
 * change to the game that changes a count fails the test before the page can say the old one.
 */
import { zhText } from "../i18n/spaced";

export const FACTS = {
  rooms: 70,
  quests: 81,
  arcs: 12,
  dailies: 3,
  dailyPool: 43,
  pieces: 30,
  residents: 9,
  lane: 5,
  royaltyPct: 10,
} as const;

const F = FACTS;
/** Small counts said in words, as prose says them (Builders' Lane's pets). */
const EN_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const ZH_WORDS = ["零", "一", "两", "三", "四", "五", "六", "七", "八", "九", "十"];

export const COPY = {
  en: {
    nav: ["Grow", "Mind", "Teach", "World", "Friends", "Proof"],
    cta: "Hatch an egg",
    quiet: "See how it thinks",
    h1: "Raise a little mind.",
    lede: "Lingxi is a pet whose brain is a real circuit of NAND gates. Keep it on X Layer and that circuit is taped out there. Care for it, teach it in your own words, and watch who it becomes.",
    hint: "Tap the pet. Tap the grass to call it over.",
    nowVillage: "This week the whole town is teaching Sprout, the village pet",
    nowLamp: "Mined FAB with FabX? Your pet can wear a glowing miner's lamp",
    tourLabel: "Everything in it",
    tourH: "A whole small life, in one link.",
    tour: [
      ["pet", "grow", "Raise it", "Three eggs, a week to grow up, and a grown-up body shaped by how you raised it."],
      ["mind", "mind", "Read its mind", "A circuit of NAND gates and memory, lit up gate by gate as it thinks."],
      ["talk", "teach", "Teach it", "Say a rule in English or Chinese, or work through Pet School."],
      ["map", "world", "Explore a world", `${F.rooms} rooms, ${F.quests} story quests and ${F.dailies} dailies a day.`],
      ["heart", "friends", "Make friends", "Live visits, gifts and red packets by link, and families."],
      ["star", "spars", "Spar each week", "Its own mind fights, and a weekly season ranks every pet that enters."],
      ["sparkle", "style", "Dress it up", `${F.pieces} pieces to wear. Draw your own and sell it to other players.`],
      ["look", "proof", "Check it yourself", "Keep it on X Layer and anyone can read its brain, gate for gate."],
    ],
    growLabel: "Grows with you",
    growH: "From egg to someone.",
    growP:
      "Pick one of three eggs. In a week it grows from a wobbly baby into an adult whose form depends on how you raised it: what it ate, how you cared for it, what you taught it.",
    stages: [
      ["egg", "pick one of three"],
      ["baby", "day 1"],
      ["child", "day 2"],
      ["teen", "day 4"],
      ["adult", "day 8"],
    ],
    mindLabel: "Its mind is a circuit you can read",
    mindH: "Every thought is a rule you can see.",
    mindP:
      "Your pet does not run on a hidden script. Its brain is a TapeOut circuit of NAND gates with memory cells. Each minute it reads how it feels, what time it is and what you just did, and the rule that fires is shown to you, lit up gate by gate. Try it: flip what Mochi senses, and X Layer's processor answers too.",
    facts: [
      "gates in Mochi's starter brain",
      "bits of memory it carries day to day",
      "input combinations, each one tested against its rules",
    ],
    teachLabel: "Teach it in your own words",
    teachH: "Say it plainly. It learns a rule.",
    teachP:
      "Type what you want your pet to learn. Lingxi turns your words into one rule in its brain and shows you the rule before anything changes. Pet School lessons need no server, and you can build rules by hand.",
    worldLabel: "A small world to live in",
    worldH: "Rooms with their own light.",
    worldP:
      "Seventy places to wander, from the forest to the lotus pool, each following your own clock from morning to night. Forage for treats and materials, craft, tend a garden, take walks counted by your steps, and meet the people who live here.",
    worldFacts: [
      [String(F.quests), `story quests in ${F.arcs} arcs, each opened and closed in its giver's own voice`],
      [String(F.dailies), `dailies a day, drawn from ${F.dailyPool}`],
      [String(F.residents), "residents who remember you: trust grows with gifts and errands"],
    ],
    residents: "Residents",
    friendsLabel: "Friends and visits",
    friendsH: "Pets meet, play and look after each other.",
    friendsP:
      "Send a friend your link and your pets share a room live: wave, say hi, send hearts. Your pet can carry a gift to anyone, a letter and an egg that hatches into its little sibling, no wallet needed. Two grown pets can raise a little one whose mind is built from both of theirs.",
    friendsCards: [
      ["Visit live", "pets in the same room see each other in real time"],
      ["Gifts by link", "a letter, an egg, a treat; opens with no sign-up"],
      ["Red packets", "USDT held by a contract; a circuit decides each share"],
      [
        "Families",
        "a child is born with its parents' minds composed together, on chain when both parents are kept there",
      ],
      [
        "The village pet",
        "Sprout belongs to everyone: propose a lesson in the week, vote at the weekend, and the winner joins its brain on X Layer",
      ],
      ["Goals for everyone", "the whole player base fills a goal together, and everyone who helped gets the keepsake"],
    ],
    sparLabel: "Spars and seasons",
    sparH: "Nobody presses buttons. Its mind fights.",
    sparP:
      "In a spar, every move comes from your pet's own circuit reading the fight. Lose, and the coach replays the fight with every lesson your pet could learn and tells you which one actually wins.",
    sparCoach: "Coach: try teaching it to pounce at an opening.",
    sparCards: [
      [
        "A weekly season",
        "every pet that enters fights every other, from both sides; recompute the whole table in your own browser",
      ],
      ["A keepsake", "the week's best-placed pet that is kept on X Layer is sent one"],
    ],
    styleLabel: "Dress it, and draw for others",
    styleH: "Its look is yours to make.",
    styleP: `${F.pieces} pieces to wear, hats, face pieces and things to hold, each drawn to fit every line, every stage and every grown-up form. Wear a whole set for a title. Or draw a piece of your own in the design studio and sell copies on the fashion market.`,
    styleCards: [
      ["Design studio", "draw a piece on a pixel grid, name it and publish it"],
      ["Fashion market", `price it in BEM or OKB; its creator sets a royalty of up to ${F.royaltyPct}% on every sale`],
    ],
    anyLabel: "Play it anywhere",
    anyH: "One visit a day is enough.",
    anyP: "There are no streaks to lose: one visit a day is always enough, and extra visits bring surprises. Play in a browser with no sign-up, inside Telegram, from X Layer itself, or take your pet out on a handheld.",
    anyCards: [
      ["play.html", "In your browser", "No sign-up. After your first visit it opens even with no connection."],
      ["https://t.me/LingxiPetBot/Play", "In Telegram", "The same game as a mini app, at @LingxiPetBot."],
      [
        "https://1-2-419.tapekit.org/",
        "From X Layer",
        "The whole site is published on chain with DeWEB and opens straight from there.",
      ],
      [
        "handheld.html",
        "On a handheld",
        "Pack snacks and send your pet out on a pocket handheld, played in your browser.",
      ],
    ],
    fairLabel: "Free, and fair",
    fairH: "Nothing you can buy makes a pet stronger.",
    fairCards: [
      ["Free to play", "No wallet and no sign-up to start, and no token of its own."],
      [
        "For looks, and for others",
        "The extras are decorations, outfits, room space and a colour for a name. A raised pet is never for sale.",
      ],
      [
        "BEM fees are burned",
        "Every fee paid in BEM is burned in the same transaction. The one other fee, 3% of outfit sales in OKB, keeps the game running.",
      ],
    ],
    proofLabel: "Verify it yourself",
    proofH: "You never have to trust us.",
    proofP:
      "Once your pet is kept on X Layer, you save its day there, or let this device do it for you: its memory and a fingerprint of everything it sensed. Once you publish its diary, anyone can replay its thoughts through the same circuit the chain runs.",
    proofSteps: [
      ["One circuit per mind", "the brain is taped out on TapeOut; its bytes live on chain"],
      ["One save a day", "the whole state fits in 256 bits, written for a fraction of a cent"],
      ["Any thought, on demand", "re-run one beat on chain: about 760,000 gas for Mochi's 296 gates"],
      [
        "On X Layer now",
        "pet #1 was hatched there on 15 November: at its saved memory, all 65,536 possible inputs give the chain's own answer",
      ],
    ],
    proofCta: "Open the proof page",
    proofMore: "Also open to anyone:",
    holdLabel: "For the TapeOut community",
    holdH: "Hold TapeOut? It shows.",
    holdP:
      "Lingxi reads your wallet on X Layer (balances only: nothing to sign) and gives holders things to see. None of them changes how a pet thinks, fights or earns.",
    holdPerks: [
      ["A gilded egg", "Hold a TapeCode-Test1 and your eggs hatch from a gilded shell."],
      [
        "A free holder pin",
        "Hold a TapeCode-Test1 or a TapeOut Rig, or held at least 0.1 BEM or 10 FAB at block 76,052,000: a pin your pet wears, one per wallet, for the gas alone.",
      ],
      ["A rig-bay home", "Hold a TapeOut Rig and your pet's home can wear the rig bay."],
      [
        "A miner's lamp",
        "Mine FAB with FabX and your pet can wear a lamp that glows with what your wallet has mined, read from X Layer.",
      ],
    ],
    holdCta: "Check your wallet in the game",
    laneH: "Builders' Lane",
    laneP: `A street of ${EN_WORDS[F.lane]} tribute pets for the people who build TapeOut. Behemoth thinks with the founder's own 4-bit CPU, read gate for gate from BNB Chain: tap once and BNB Chain runs the same step. The other ${EN_WORDS[F.lane - 1]} are Lingxi pets, each with two lessons that fit the builder it honours.`,
    startH: "Your egg is waiting.",
    startP: "No sign-up to start. Your pet lives in your browser until you choose to keep it on X Layer.",
    foot: "A pet with a provable mind, built on TapeOut and X Layer.",
    footPlay: "Play",
    footCheck: "Check it",
    footBuild: "Build on it",
    telegram: "In Telegram",
    deweb: "From X Layer (DeWEB)",
    handheld: "The handheld",
    proofPage: "The proof page",
    agents: "The open API for AI agents",
    circuits: "The circuit catalogue",
    tree: "The tree of life",
    numbers: "Live numbers",
    contracts: "The contracts, and their verified source",
    source: "The source code, on GitHub",
  },
  zh: {
    nav: ["成长", "心智", "教它", "世界", "朋友", "验证"],
    cta: "孵一颗蛋",
    quiet: "看看它怎么想",
    h1: "养一个小小的心智。",
    lede: "灵犀是一只大脑为真实电路的宠物，电路由与非门组成。把它留在 X Layer 上，这块电路就在链上流片。照顾它，用你自己的话教它，看它慢慢长成独一无二的样子。",
    hint: "点一点宠物。点草地，它会跑过来。",
    nowVillage: "本周全镇一起在教村宠小苗",
    nowLamp: "用 FabX 挖过 FAB？宠物能戴上一盏会发光的矿工灯",
    tourLabel: "里面都有什么",
    tourH: "一个链接，一段完整的小日子。",
    tour: [
      ["pet", "grow", "养大它", "三颗蛋任选，一周长大，成年后的样子由你怎么养来决定。"],
      ["mind", "mind", "读懂它", "一块由与非门和记忆组成的电路，它一想事情，就一门一门亮起来。"],
      ["talk", "teach", "教它", "用中文或英文说一条规则，或者去宠物学堂上课。"],
      ["map", "world", "逛一个世界", zhText`${F.rooms} 个地方，${F.quests} 个剧情任务，每天 ${F.dailies} 个日常。`],
      ["heart", "friends", "交朋友", "实时串门，用链接送礼、发红包，还能组成一家人。"],
      ["star", "spars", "每周切磋", "它自己的心智来打，每周赛季给每只参赛宠物排名。"],
      ["sparkle", "style", "打扮它", zhText`${F.pieces} 件可以穿戴的东西。自己画一件，卖给其他玩家。`],
      ["look", "proof", "自己验证", "把它留在 X Layer 上，任何人都能逐门读到它的大脑。"],
    ],
    growLabel: "陪你长大",
    growH: "从一颗蛋，到一个“谁”。",
    growP:
      "三颗蛋任选一颗。一周里，它从摇摇晃晃的宝宝长大成年，长成什么样，取决于你怎么养：吃了什么、照顾得怎样、教了它什么。",
    stages: [
      ["蛋", "三选一"],
      ["宝宝", "第 1 天"],
      ["幼年", "第 2 天"],
      ["少年", "第 4 天"],
      ["成年", "第 8 天"],
    ],
    mindLabel: "看得懂的心智",
    mindH: "每一个念头，都是一条看得见的规则。",
    mindP:
      "你的宠物不是在跑一段藏起来的脚本。它的大脑是一块由与非门和记忆单元组成的 TapeOut 电路。每分钟，它读取自己的感受、现在的时间、你刚做了什么，触发的那条规则会一门一门亮给你看。试试看：拨一拨团子的感觉，X Layer 上的处理器也会给出同样的回答。",
    facts: ["个门组成团子的初始大脑", "位记忆，一天天带在身上", "种输入组合，每一种都对照规则测过"],
    teachLabel: "用你自己的话教它",
    teachH: "直接说，它就学会一条规则。",
    teachP:
      "写下你想让它学的事。灵犀把你的话变成它大脑里的一条规则，改动之前先给你看。宠物学堂的课不需要服务器，你也可以自己动手拼规则。",
    worldLabel: "一个可以生活的小世界",
    worldH: "每个地方都有自己的光。",
    worldP:
      "七十个地方可以逛，从森林到莲池，都跟着你的时钟从早到晚变化。到处采集零食和材料，动手制作，照料花园，按你走的步数去散步，认识住在这里的人。",
    worldFacts: [
      [String(F.quests), zhText`个剧情任务，分 ${F.arcs} 段故事，开头和结尾都是委托人自己的口吻`],
      [String(F.dailies), zhText`个日常任务，每天从 ${F.dailyPool} 个里抽`],
      [String(F.residents), "位居民会记得你：送礼、跑腿，信任慢慢长起来"],
    ],
    residents: "居民",
    friendsLabel: "朋友与串门",
    friendsH: "宠物们会见面、一起玩、互相照顾。",
    friendsP:
      "把链接发给朋友，你们的宠物就能实时待在同一个房间：挥手、打招呼、送小心心。宠物还能替你给任何人送礼：一封信，再加一颗会孵出它弟弟妹妹的蛋，不用钱包也能收。两只长大的宠物还可以一起养一只小宝宝，它的心智由它们俩的心智拼成。",
    friendsCards: [
      ["实时串门", "同一个房间里的宠物能实时看到彼此"],
      ["链接送礼", "一封信、一颗蛋、一份零食，不用注册就能拆"],
      ["红包", "USDT 由合约托管，每一份都由电路决定"],
      ["家人", "小宝宝出生时，心智由父母的心智组合而成；父母都在链上时，它就在链上出生"],
      ["村宠小苗", "小苗是大家一起养的：平日提一条课，周末投票，获胜的课在 X Layer 上写进它的大脑"],
      ["大家的目标", "所有玩家一起完成一个目标，出过力的人都能领到纪念品"],
    ],
    sparLabel: "切磋与赛季",
    sparH: "没人按按钮，是它的心智在比赛。",
    sparP:
      "切磋时，每一招都来自宠物自己的电路读取场上局势。输了，教练会把它能学的每一课都放进练习里重打一遍，告诉你哪一课真的能赢。",
    sparCoach: "教练：试着教它看到机会就扑上去。",
    sparCards: [
      ["每周赛季", "每只参赛宠物都和其他每只各打两场（左右各一）；整张积分表能在你自己的浏览器里重算"],
      ["纪念品", "本周排名最高、并且留在 X Layer 上的宠物，会收到一件"],
    ],
    styleLabel: "打扮它，也为别人画",
    styleH: "它的样子，由你来做。",
    styleP: zhText`${F.pieces} 件可以穿戴的东西：帽子、脸上的小物件、手里拿的东西，每一件都画得合得上每个品种、每个阶段和每种成年模样。集齐一整套，还能得到一个称号。也可以在设计工作室里自己画一件，放到时装市场上卖。`,
    styleCards: [
      ["设计工作室", "在像素格子上画一件，起个名字，发布出去"],
      ["时装市场", zhText`用 BEM 或 OKB 定价；创作者可以给每一次成交设最多 ${F.royaltyPct}% 的分成`],
    ],
    anyLabel: "在哪儿都能玩",
    anyH: "一天来看一次，就够了。",
    anyP: "没有连续打卡要守：一天来一次总是够的，多来几次会有惊喜。用浏览器打开就能玩，不用注册；也可以在 Telegram 里玩、直接从 X Layer 上打开，或者带它到掌机上出门。",
    anyCards: [
      ["play.html", "在浏览器里", "不用注册。第一次打开之后，没有网络也能打开。"],
      ["https://t.me/LingxiPetBot/Play", "在 Telegram 里", "同一个游戏的小程序版，在 @LingxiPetBot。"],
      ["https://1-2-419.tapekit.org/", "从 X Layer 上打开", "整个网站都用 DeWEB 发布在链上，直接从链上打开。"],
      ["handheld.html", "在掌机上", "带上零食，让宠物在口袋掌机上出门，在浏览器里就能玩。"],
    ],
    fairLabel: "免费，也公平",
    fairH: "花钱买不到更强的宠物。",
    fairCards: [
      ["免费玩", "开始不需要钱包，也不用注册；游戏没有自己的代币。"],
      ["只为好看，也为别人", "付费的东西只是装饰、衣服、房间空间和名字的颜色。养大的宠物永远不卖。"],
      [
        "BEM 费用全部销毁",
        "所有用 BEM 支付的费用，都在同一笔交易里销毁。唯一的另一笔费用，是 OKB 衣服交易的 3%，用来维持游戏运行。",
      ],
    ],
    proofLabel: "自己来验证",
    proofH: "你不需要相信我们。",
    proofP:
      "宠物放到 X Layer 上之后，由你保存它的一天，也可以交给这台设备代劳：它的记忆，连同它感受到的一切的指纹。你公开它的日记之后，任何人都能用链上同一块电路，重放它的念头。",
    proofSteps: [
      ["一个心智，一块电路", "大脑在 TapeOut 上流片，字节就存在链上"],
      ["一天存一次", "全部状态装进 256 位，花费不到一分钱"],
      ["任何念头，随时重放", "在链上重跑一拍：团子 296 个门约 76 万 gas"],
      [
        "已在链上",
        "1 号宠物 11 月 15 日在 X Layer 上孵化：在它保存的记忆下，全部 65,536 种可能的输入都与链上的答案一致",
      ],
    ],
    proofCta: "打开验证页",
    proofMore: "这些也对所有人开放：",
    holdLabel: "给 TapeOut 社区",
    holdH: "持有 TapeOut？看得见。",
    holdP:
      "灵犀会读你在 X Layer 上的钱包（只读余额，不用签任何东西），给持有人看得见的东西。这些都不会改变宠物怎么想、怎么打、怎么赚。",
    holdPerks: [
      ["镀金的蛋", "持有一枚 TapeCode-Test1，你的蛋就从镀金蛋壳里孵出来。"],
      [
        "免费的持有人徽章",
        "持有一枚 TapeCode-Test1 或一台 TapeOut 矿机，或在第 76,052,000 个区块时持有至少 0.1 BEM 或 10 FAB：一枚给宠物戴的徽章，每个钱包一枚，只需网络手续费。",
      ],
      ["矿机间的家", "持有一台 TapeOut 矿机，宠物的家就能换上矿机间的样子。"],
      ["矿工灯", "用 FabX 挖过 FAB，宠物就能戴上一盏矿工灯，亮度就是你的钱包在 X Layer 上挖到的数量。"],
    ],
    holdCta: "在游戏里查看你的钱包",
    laneH: "建设者小巷",
    laneP: zhText`一条街，住着${ZH_WORDS[F.lane]}只致敬 TapeOut 建设者的宠物。Behemoth 用创始人自己的 4 位 CPU 思考，从 BNB Chain 上逐门读来：点一下，BNB Chain 就跑同一步。另外${ZH_WORDS[F.lane - 1]}只是灵犀宠物，每只都学了两课，配得上它致敬的那位建设者。`,
    startH: "你的蛋在等你。",
    startP: "不用注册就能开始。宠物先住在你的浏览器里，想上链时再放到 X Layer。",
    foot: "一只心智可验证的宠物，基于 TapeOut 与 X Layer。",
    footPlay: "玩",
    footCheck: "验证",
    footBuild: "在它上面开发",
    telegram: "在 Telegram 里",
    deweb: "从 X Layer 打开（DeWEB）",
    handheld: "掌机",
    proofPage: "验证页",
    agents: "给 AI 智能体的开放接口",
    circuits: "电路目录",
    tree: "生命之树",
    numbers: "链上数字",
    contracts: "合约及其已验证的源码",
    source: "源代码，在 GitHub 上",
  },
} as const;
