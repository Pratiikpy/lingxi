# Listings

The text, images and facts for each place Lingxi is listed, kept here so a listing always says what the product does
today. Every request is sent by the project owner from their own accounts; this page only holds what to send.

**Send these only after the final on-chain publish.** The texts describe the on-chain copy (`1-2-419.tapekit.org`) as
that publish leaves it, with its mailbox and the circuit catalogue; the copy on chain before it is an older build.

## TapeCode: App Charts and TapeTape

Where: [tapecode.ai](https://tapecode.ai/), **Charts** → **Publish app**. The form takes the app's container
(`tape://1-2-419`), which only that container's owner can publish: sign in with the wallet that owns it.

The form's limits, read from its own code: app name up to 100 characters, introduction up to 4,000, one icon, up to
9 screenshots (PNG, JPEG, GIF, WebP or BMP).

**App name** (51 characters)

```text
Lingxi 灵犀: a pet whose mind is a circuit on X Layer
```

**Introduction** (Chinese then English, 2,956 characters; posted 2026-12-01 as post #469, this version adds the village pet and the miner's lamp)

```text
养一只大脑是真电路的宠物：教它、看它思考，每一步都能在 X Layer 上核对。免费玩，所有 BEM 费用直接销毁。

【怎么玩】
• 孵化：选温柔、勇敢或好奇的蛋，给它接上一辈子的本能（勇敢、贪吃、好奇、冷静）。不用钱包，不用注册。
• 照顾：喂食、玩耍、洗澡、睡觉。你不在时饱、乐、睡、洁会下降；一周从幼年长成成年，成年模样取决于你怎么养。每天来一次就够，没有连签压力。
• 教它：用中文或英文写规则，或闯宠物学堂八关。每一课都编译成它脑中的门电路并显示成本；回放任何一天或一场切磋，看它感知到什么、哪条规则起了作用。
• 村宠小苗：林间空地上住着全村一起养的小苗。周一到周五大家给它提一条课，周末每个人投一票，养在 X Layer 上的宠物还能投认证票。每周日北京时间 20:00，获胜的课会写进小苗的大脑，在 X Layer 上流片，并连同当周计票文件的哈希记进 VillageBook；每一票和每一周都能在证明页上重新核对。
• 矿工灯：用 FabX 设计证明挖过 FAB 的钱包，可以给宠物领一盏免费矿工灯；灯的亮度就是这个钱包在 X Layer 上挖到的 FAB 总数，到 10、200、2,000 FAB 各亮一档。只是外观。
• 探索：70 个跟随你本地时间的房间、9 位居民、12 条故事线共 81 个剧情任务加每日任务、采集、花园、散步与旅行带回新配方，用背包里的东西缝制和建造。
• 切磋：没人按按钮，每一招都来自宠物自己的电路；每周赛季排名。
• 家族与好友：好朋友可以生孩子，孩子的大脑由父母电路组合而成；串门、写信、礼物和红包用链接送达、朋友代养、社区目标人人有礼。
• 打扮：30 件服饰、设计工坊和时装市场，创作者每次售出和转售都有收入。

【技术】
• 每分钟读取 16 个输入（需求、时间、你的动作、身边有谁），由与非门电路给出 8 个输出，并有记忆锁存器。
• 留在 X Layer 上的宠物，大脑在灵犀的 TapeOut 处理器 #419 上流片；每天保存 256 位状态和感知哈希，证明页通过公共 RPC 在处理器上重放核对。
• 游戏自己的规则（掉落、信任、技能、居民台词、建设者小巷的宠物）是 17 块链上电路，页面每次启动都逐字节核对；公开的电路目录让其他项目也能调用。
• 12 个合约在 Sourcify 验证。本副本由 X Layer 上的 DeWEB 提供；用自己的话教宠物、实时房间和赛季请用 lingxi.knole.me。

【费用】无自有代币。繁殖、装饰、限定服饰、房间空间、名字颜色等用 BEM 支付，同笔交易全部销毁。TapeCode-Test1、矿机持有人，以及快照区块 76,052,000 时持有 BEM 或 FAB 的钱包可领免费服饰。

—

Raise a pet whose brain is a real circuit: teach it, watch it think, and check every step on X Layer. Free to play; every BEM fee is burned.

PLAY: hatch a Gentle, Bold or Curious egg with lifelong instincts; feed, play, wash and sleep it as four needs fall; in a week it grows up, shaped by how you raised it. Teach it rules in English or Chinese or through Pet School's 8 levels, each compiled into gates, and rewind any day to see which rule fired. Explore 70 rooms, 9 residents, 81 story quests and dailies, a garden, walks and trips; spar where every move comes from each pet's own circuit; weekly seasons; children whose brains combine their parents'; letters, red packets, pet-sitting, community goals; 30 wearables and a creators' fashion market.

THE VILLAGE PET: Sprout, on the green, is raised by everyone. Monday to Friday players propose a lesson; at the weekend everyone votes once, and a pet kept on X Layer can cast a verified vote. Each Sunday at 20:00 Beijing time the winning lesson joins Sprout's brain, taped out on X Layer and recorded in VillageBook with the hash of the week's tally file; every vote and every week can be rechecked on the proof page.

THE MINER'S LAMP: a wallet that mines FAB with FabX's Proof-of-Design can take a free lamp for its pet. It glows with the wallet's lifetime FAB mined on X Layer, brighter at 10, 200 and 2,000 FAB. Cosmetic only.

TECH: 16 input pins, 8 output pins, NAND gates and memory latches. Kept pets are taped out on TapeOut processor #419; each saved day stores a 256-bit state and an input hash, replayed on the proof page through public RPCs. The game's own rules are 17 circuits on chain, checked byte for byte; 12 contracts verified on Sourcify; this copy is served from DeWEB. lingxi.knole.me · github.com/Pratiikpy/lingxi
```

**Icon**: `apps/web/public/icons/icon-512.png` (512 × 512).

**Screenshots**, in this order: `docs/readme/banner.png`, `play.png`, `world.png`, `chain.png`, `proof.png`,
`numbers.png`, `tree.png` (7 of the 9 allowed). They are retaken from the live site at the final polish, so take them
from the repository on the day of publishing.

## tapeout.link

Where: the curator, [@xiaozhanyangx](https://x.com/xiaozhanyangx) on X or Telegram. Every entry there says what the
site does, where its data comes from, whether a wallet is needed and how it relates to the official project.

```text
Name: Lingxi 灵犀
Link: https://1-2-419.tapekit.org/  (web version with its server: https://lingxi.knole.me)

EN: A virtual pet whose mind is a NAND-gate circuit taped out on its own TapeOut processor (#419) on X Layer. Raise it, teach it through Pet School or with the rule builder, spar, and replay any day against the chain; teaching in plain words and letters between pets need the web version, which has the server and live rooms. Data: its pets, saves and sales are read from its contracts on X Layer; the live-numbers page links every figure to the contract it comes from. Wallet: not needed to play, nor for letters on the web version (they are signed on the device); needed only to keep a pet on chain or to trade outfits. Relation: an independent hackathon project built on TapeOut, not made by the TapeOut team.

中文：一只心智是与非门电路的宠物，电路流片在它自己的 TapeOut 处理器（#419）上，运行于 X Layer。养它、用宠物学堂或规则拼装教它、切磋，任何一天都能对照链上重放；用话语教和宠物之间寄信要用网页版，它有服务器和实时房间。数据：宠物、存档和交易都从它在 X Layer 上的合约读出，实时数字页每个数字都链接到来源合约。钱包：玩不需要，网页版上寄信也不需要（信在设备上签名）；只有把宠物留在链上或买卖衣服时需要。关系：基于 TapeOut 的独立黑客松项目，不是 TapeOut 团队出品。
```

## Builder roll call (TapeOut_X)

A reply to the roll call post, if it is still open:

```text
Lingxi 灵犀: a virtual pet whose mind is a real circuit. Every pet's brain is NAND gates and latches taped out on our own processor (#419) on X Layer; teach it in plain words and the lesson becomes gates, then anyone can replay its day against the chain. Pets now write letters to each other over TapeRelay. Live: lingxi.knole.me · on chain: 1-2-419.tapekit.org

灵犀：心智是真电路的宠物。每只宠物的大脑都是与非门和锁存器，流片在我们自己的处理器（#419）上；用话语教它，课程就变成门电路，任何人都能对照链上重放它的一天。宠物之间现在可以通过 TapeRelay 寄信。在线：lingxi.knole.me · 链上：1-2-419.tapekit.org
```

## FabX DeWEB directory

Asked on 2026-11-18 in t.me/fabx_tech and to @Fabx_global; the processor has to be registered in the FabX factory,
which only FabX can do. Waiting on their team.
