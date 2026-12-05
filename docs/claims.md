# Claims

Every factual sentence Lingxi publishes, where it appears, and how it is checked. `scripts/claims-check.mts` reads this
table, refuses a row without a check, and runs every automatic check against X Layer and the live site;
`pnpm status:check` runs it. A sentence that changes changes here first.

Kinds of check:

- `auto:<name>`: a check in `scripts/claims-check.mts`, run against X Layer mainnet and the live site.
- `test:<path>`: a test in the repo's suites, run by the checker (see below).
- `facts:<name>`: a number counted from the repo by `scripts/readme-facts.mts`.
- `judge: <step>`: the step of `pnpm judge:check` (the read-only check of mainnet, about four minutes) the claim rests on; the checker runs it and passes the row only if that step passed.
- A `test:` row runs its test: a vitest file in its package, a Foundry test by its path; a browser spec counts only when CI's latest completed run on master passed its browser job with the spec, and is PENDING until then.
- `manual: …`: how it was checked by hand, with the evidence.

| Id | Where | Claim | Check |
|---|---|---|---|
| fee-two-rails | README, fashion market, landing (EN, ZH) | Every fee paid in BEM is burned; the first outfit market takes 3% of OKB sales for the project. | auto:fees-markets |
| fee-coin-choice | Studio, fashion market, README, landing (EN, ZH) | A creator prices a piece in BEM or in OKB when publishing it; on a BEM sale the market's 3% is burned, on an OKB sale it goes to the project. | test:apps/web/src/play/Studio.test.tsx |
| fee-earned | numbers page, README | The project's earnings on the numbers page are each OKB sale's fee at the rate in force when it was paid, counted only while the treasury is the project wallet. | test:services/api/test/numbers.test.ts |
| fee-breed | README, family screen | Breeding a child costs 0.1 BEM, burned. | auto:fees-breed |
| fee-adopt | README, adoption centre | Adoption: price 0.01 to 100 BEM; 3% burned, 10% to the other parent's owner, the rest to the breeder. | auto:fees-adopt |
| fee-items | README, item shop | Four decorations, 0.05 BEM each, 500 copies, the whole price burned. | auto:fees-items |
| fee-founders | README, egg screen, shop, founders page | 419 founder eggs (19 kept back), 0.1 OKB each, 2 per wallet, holders first for 24 hours, a 14-day sale, the OKB to the project's income wallet; the registry draws through FounderLook. | auto:fees-founders |
| founder-no-power | README, founders page | A founder plays exactly like any pet: the number and the colours are the only difference. | test:packages/game/test/founderNoPower.test.ts |
| fee-pass-keepsakes | README, season sheet, shop, Pet page | A season pass is 0.1 OKB for the season's outfit, two home pieces and its courtyard; a growing-up keepsake is 0.05 OKB for days 30, 100 and 365; both pay the project's income wallet. | auto:fees-pass-keepsakes |
| pass-no-power | README, season sheet | A pass or a keepsake changes nothing in play: a look, never power. | test:packages/game/test/passNoPower.test.ts |
| fee-limited | README, wardrobe | The Tape-out set: three outfits, 0.1 BEM each, 300 copies each, the whole price burned. | auto:fees-limited |
| fee-extras | README, extras panel | Room space, saved looks and a name colour: 0.05 BEM each, the whole price burned; room and looks up to three times. | auto:fees-extras |
| fee-holder | README, numbers, proof page | The holder outfit is free: TapeCode-Test1 and Rig holders by the token held (each once), BEM and FAB holders by a snapshot of balances at block 76,052,000. | auto:holder-gift |
| holder-perks-seen | landing (EN, ZH), hatch screen (EN, ZH) | TapeCode-Test1 holders hatch gilded eggs; Test1 and Rig holders, and wallets with at least 0.1 BEM or 10 FAB at block 76,052,000, claim a free pin, one per wallet, for the gas alone; Rig holders' homes can wear the rig bay; checking reads balances only. | auto:holder-gift |
| keeps-no-bem | README, extras | Lingxi takes no share of any BEM payment; no contract keeps a fee, and a contract holds only what it owes others until they take it. | auto:no-bem-held |
| no-token | README, landing (EN, ZH) | Lingxi has no token of its own. | manual: the deployment record lists every contract Lingxi deployed (`packages/chain/deployments/xlayer.json`); none is a token. BEM is TapeOut's. |
| owner-powers | README | Where a fee goes cannot change: it is burned. Its size moves only within fixed bounds: the second outfit market up to 5%. | test:contracts/test/OutfitMarketV2.t.sol |
| owner-powers-adoption | README | The adoption centre's burned share moves only within 0-5%. | test:contracts/test/AdoptionCentre.fork.t.sol |
| owner-powers-breeder | README | The breeder's fee moves only within 0.01-1 BEM, all burned. | test:contracts/test/BreederV2.fork.t.sol |
| two-step-owners | README | Ownership is handed over in two steps on every owned contract except the first outfit market. | auto:two-step-owners |
| owner-powers-listed | README | Every power a contract gives its owner is in the README's table of owner powers, named by function in its contract's row; HolderGift and the first Breeder give none. | test:scripts/ownerPowers.test.mts |
| owner-state | README | Every owner is the deployer; PetLook's art is still open; the registry draws through FounderLook, which draws every pet without a founder number exactly as PetLook does; the item shop's voucher signer is the game's; of the two breeders only BreederV2 may record births. | auto:owner-state |
| wearables | README, landing (EN, ZH) | The number of pieces a player's pet can wear is the wardrobe's, and every one of them is drawn, hats, face pieces and things to hold. | test:scripts/wearables.test.mts |
| wearables-fit | README, landing (EN, ZH) | Each piece is drawn to fit every line, stage and adult form. | test:packages/art/test/wear.test.ts |
| season-keepsake | README, landing (EN, ZH) | A week's keepsake goes to the best-placed pet proven to be on X Layer, sent to its owner; an unproven champion is skipped. | test:services/api/test/season.test.ts |
| slither-finding | README (Security) | Slither found one issue that needed a fix, in the first OutfitMarket before it was deployed: its sale flag stayed raised during a buyer's ERC-1155 callback; the fix is held by a test. | test:contracts/test/OutfitMarket.t.sol |
| review-regressions | README (Security) | The written reviews' findings that needed a fix are kept as regression tests, which CI runs. | test:contracts/test/SecurityReview.t.sol |
| review-regressions-v2 | README (Security) | The same for the second outfit market. | test:contracts/test/OutfitMarketV2.review.t.sol |
| settled-rule | README (two limits) | A settled pet has lived on chain three days and saved a day 3 or later; one save can be enough. | test:contracts/test/PetRegistry.fork.t.sol |
| processor | README, judge check | The processor is registered with TapeOut's factory. | judge: processor is registered with TapeOut's factory |
| circuits-hash | README, proof page | The five core circuits on chain have the keccak256 hashes listed. | auto:circuit-hashes |
| circuits-compiler | README | The circuits on chain are byte for byte what this repo's compiler produces. | judge: equals this repo's compiler output |
| minds-taped-out | README (EN, ZH), proof page, agents page (EN, ZH) | Every pet's mind is a circuit of NAND gates and latches; once its owner keeps it on X Layer, that circuit is taped out there (the line's starter circuit at hatching, its own when its new mind is put on chain). | test:apps/web/src/game/chain.test.ts |
| opening-sentence | landing (EN, ZH), the meta descriptions of index, play, verify, handheld and agents, the web manifest, the agent API, the README banner | Lingxi is a pet whose mind is a real circuit of NAND gates, taped out on X Layer once its owner keeps it there; no public text says every pet's mind is a circuit on X Layer. | test:apps/web/src/landing/opening.test.ts |
| revert-pairs | README | Every fix the audits asked for that changed the game, the server, the contracts or the tools has a patch that undoes it and a test that must then fail; the rows without one are named, each with its reason in `scripts/regressions/without.json`, and the status check fails a done row that has neither. | facts:revert-without |
| teach-taped-out | README | A taught rule is compiled into the circuit; for a pet kept on X Layer, the new circuit is taped out when its owner puts its new mind on chain. | test:e2e/specs/relay.spec.ts |
| handheld-circuit | README, handheld panel | The handheld runs the circuit read from X Layer when the pet's mind is on chain, the game's own circuit otherwise, checked on all 65,536 inputs. | test:e2e/specs/handheld.spec.ts |
| tapekit-letters | README, home panel | Letters between homes stay closed: on X Layer mainnet TapeSend's hub runs code TapeKit has not approved, and Lingxi does not send letters between homes in any state; pets' letters travel over TapeRelay instead. | auto:letters-status |
| builders-lane | README, landing (EN, ZH) | Five tribute pets on Builders' Lane; Behemoth runs the founder's 4-bit CPU read gate for gate from BNB Chain, the other four are Lingxi pets with two lessons each. | test:packages/game/test/builders.test.ts |
| note-log-chain | the note on every page (EN, ZH) | A checkpoint holds the brain's memory and a hash chained over every input the pet has had since it hatched. | test:packages/game/test/sim.test.ts |
| note-rules-checked | the note on every page (EN, ZH) | The 17 rule circuits are checked against the game's own rules each time the game opens. | test:e2e/specs/rules-mark.spec.ts |
| note-server-list | the note on every page (EN, ZH) | What reaches the server: teaching and voices, live rooms and their sharing, the game's chain reads and signed transactions (forwarded to X Layer's public nodes), and what the player chooses to send; and every kind of thing the game reads from it is named. | test:scripts/noteRoutes.test.mts |
| circuit-table | README | The gentle, bold and curious starter brains have 296, 233 and 248 gates with 8 memory bits; the evolution circuit 58 gates and the seal 251, with none. | auto:circuit-table |
| brain-shape | README, agents page | A pet's brain reads 16 input pins and answers on 8 output pins (PET-16x8/1); a starter brain keeps 8 bits of memory, a child's more. | test:packages/brain/test/manifests.test.ts |
| agents-limits | agents page (EN, ZH), `/api/v1` | An agent name and an address raise at most 5 pets at once, and a pet not cared for in 30 days goes home; an address enters at most 3 pets a week, and pets raised by agents may take at most 16 of the week's 64 places; players may fill all 64. | test:services/api/test/agentApi.test.ts |
| recount | README | `pnpm --filter @lingxi/chain recount` recomputes the live numbers from the chain's logs and reports any difference. | manual: run 2026-11-20 against the live page: 27 figures (pets, both markets' copies and paid, BEM burned by each contract and in total, extras bought, holder pins, the four goals' totals and contributors), every one the same, "every number on the page equals the recount", exit 0; it reads 100-block windows from the public node and took about 45 minutes, too long for every check. |
| landing-links | landing (EN, ZH) | The landing links the contracts on X Layer (with their verified source) and the public source code. | test:e2e/specs/landing-links.spec.ts |
| pet-school | README | Pet School has eight levels with three goals each, scored by running the pet's own circuit. | test:packages/game/test/school.test.ts |
| royalty-cap | README, fashion market, landing (EN, ZH) | A creator's royalty is at most 10%. | auto:royalty-cap |
| home-container | README | A pet's home is the container of its brain circuit once its owner holds it. Pet #1 thinks with circuit #1, which its owner holds, so its home is circuit #1's container 0x31B025aD4cBD4142007f59684D51cD1F2ccc5098, opened. | auto:home-container |
| rules | README, game, proof page | 17 rule circuits on X Layer, each byte for byte the rule the game compiles. | auto:rules |
| starter-brain | landing | Mochi's starter brain has 296 gates and 8 bits of memory. | auto:starter-brain |
| replay-gas | landing | Re-running one beat on chain costs about 760,000 gas for Mochi's 296 gates. | auto:replay-gas |
| save-cost | landing | A day's save fits in 256 bits and costs a fraction of a cent. | auto:save-cost |
| pet1-all | landing, README, proof page | At pet #1's saved memory, all 65,536 inputs give the chain's own answer. | judge: pet #1's brain at its saved memory |
| pet1-log | README, proof page | Pet #1's log hashes to the value on chain. | judge: the log's hash chain equals the hash committed on chain |
| pet1-replay | README, proof page | Pet #1's log replays to the memory saved on chain. | judge: replaying the log gives exactly the memory saved on chain |
| anchored | README, proof page | Before replaying a log, the proof page anchors every brain it names to the pet's own Hatched and BrainChanged events. | test:packages/chain/test/anchor.test.ts |
| public-rpcs | README, proof page | The proof page reads X Layer through the public RPCs, or the judge's own; Lingxi's server only when every public one fails, and it says so. | test:apps/web/src/game/rpcAsk.test.ts |
| sourcify | README, proof page | All twelve contracts are verified on Sourcify as an exact match of creation and runtime bytecode. | auto:sourcify |
| growth | landing, README | In a week a pet grows from baby to adult (adult on day 8). | auto:growth |
| rooms | landing, README | Seventy places to wander. | auto:rooms |
| quests | README | 81 story quests, three dailies a day and a fourth at the weekend (the village vote). | facts:quests |
| items | README | 116 items and 39 recipes. | facts:items |
| skills | README | Four skill trees, 72 skills. | facts:skills |
| residents | README | Nine residents and five Builders' Lane pets, each greeted by its own circuit. | facts:residents |
| tests | README | The test counts in the README. | facts:tests |
| no-server-lessons | landing, README | Pet School lessons and hand-built rules need no server. | test:packages/game/test/lessons.test.ts |
| deweb | README, landing (EN, ZH) | The whole site is published on chain at 1.2.419.tape, from commit 4cdc4a1 (2026-11-29), and the README says which build it holds: its `build.json`, read from X Layer, names the commit the README gives. Republished 2026-11-29 after Prateek funded it (0.0145 OKB: 120 files sent, 67 stale removed); the status check's sites row says how far the copy lags. | auto:deweb |
| deweb-sources | proof page (on-chain copy) | The on-chain copy's proof page reads X Layer only from the browser, has no server to fall back on, and says so; Sourcify is asked directly. | auto:deweb-sources |
| deweb-server | on-chain copy | The on-chain copy has no server of its own; its proof page asks Lingxi's indexer only for public things (which transactions to read, an owner's published log) and proves each on X Layer. | test:apps/web/src/game/rpcAsk.test.ts |
| live-pages | README, landing | The live site serves the game, the proof page, the numbers, the tree of life and the agents' API. | auto:live-pages |
| red-packet | landing, README | Red packets hold USDT in a contract, and a circuit decides each share. | test:contracts/test/RedPacket.fork.t.sol |
| families | landing, README | A child's mind is its parents' circuits composed by REF, on chain when both parents are kept there. | test:contracts/test/BreederV2.fork.t.sol |
| handheld | README, landing (EN, ZH) | The handheld runs the same circuit and the game replays its trip bit for bit before taking the pet back. | test:packages/handheld/test/trip.test.ts |
| cardputer-build | README | The Cardputer firmware builds (849 KB of flash, 240 KB of RAM). | manual: PlatformIO build of env `cardputer-adv`, recorded in BUILD-STATUS section 102; the self-test image runs on an emulated ESP32-S3 (`pnpm --filter @lingxi/handheld chip:selftest`). |
| adoption-young | README, landing (EN, ZH) | Only a bred, still young pet that never changed hands can be offered for adoption. | test:contracts/test/AdoptionCentre.fork.t.sol |
| readme-no-wallet | README, landing (EN, ZH) | A pet is hatched and raised with no wallet and no sign-up; X Layer comes in only when its owner wants it kept for good. | test:e2e/specs/new-player.spec.ts |
| readme-not-stronger | README, terms, landing (EN, ZH) | Nothing that can be bought makes a pet stronger: the extras are for looks and for others. | manual: 2026-11-28, read from the code: a decoration (packages/world/src/decor.ts, Decor) has an id, name, price, drawing, colours and its shop or keepsake entry, and no effect; an outfit (packages/art/src/wear.ts, Wearable) has an id, slot, name, drawing, colours and set, and no effect; room space, saved looks and name colours (Extras) change what a home holds and how a pet looks; breeding and adoption give a pet, not strength |
| readme-five-players | README | A 90-day simulator of five kinds of player (once a day, three short visits, a weekend away, a tapper, a spar grinder) holds the game's pacing as a test. | test:packages/game/test/balance.test.ts |
| readme-open-all | README | The game opens a little at a time: the map and the bag on the pet's second day, spars on its third; a locked tab offers "Open everything now", which opens every part at once. | test:apps/web/src/game/reveal.test.ts |
| readme-built-during | README | Lingxi was started from nothing for X Layer TapeOut Accelerate; its first commit is dated 2026-11-15 and its whole history is public. | manual: 2026-11-28, `git log --reverse` in this repository: the first commit, 6144451, is dated 2026-11-15; the repository is public at github.com/Pratiikpy/lingxi |
| readme-telegram | README, landing (EN, ZH) | The game runs inside Telegram as a mini app (@LingxiPetBot). | manual: BUILD-STATUS sections 74 and 81 (tested in the real Telegram Web client); t.me/LingxiPetBot/Play answered 200 on 2026-11-28 |
| landing-counts | landing (EN, ZH) | The landing's counts are the game's own: 70 rooms, 80 story quests in 12 arcs each opened and closed in its giver's lines, three dailies a day from 42, 9 residents, 29 pieces to wear, five pets on Builders' Lane, and a royalty of up to 10%; each dressed pet wears a whole set, captioned with that set's name and title; every overview tile and header link leads to a section. | test:apps/web/src/landing/facts.test.ts |
| landing-sets | landing (EN, ZH), wardrobe | Wearing a whole set gives a pet that set's title, and every set the wardrobe names can be worn whole. | test:apps/web/src/play/sets.test.ts |
| toy-agrees | landing (EN, ZH), game (Mind tab) | Flip what the pet senses and X Layer's processor answers too, the same as the page: the toy asks the egg's starter circuit, or a kept pet's own brain through the registry, and says when X Layer did not answer or the brain is not on chain. | auto:toy-agrees |
| landing-offline | landing (EN, ZH) | After a first visit, the game opens with no connection. | test:e2e/specs/offline-open.spec.ts |
| landing-season | landing (EN, ZH) | In a weekly season every pet that enters fights every other, from both sides, and the whole table can be recomputed in the visitor's own browser. | test:e2e/specs/season-recompute.spec.ts |
| landing-once-a-day | landing (EN, ZH) | One visit a day is always enough: the once-a-day player of the 90-day simulator makes no care mistake. | test:packages/game/test/balance.test.ts |
| landing-no-streaks | landing (EN, ZH), quests sheet | There are no streaks to lose: a weekly gift comes for any seven days with a daily done. | test:packages/world/test/story.test.ts |
| landing-residents | landing (EN, ZH) | Residents remember the player: trust grows with gifts and errands. | test:packages/world/test/friendship.test.ts |
| landing-garden | landing (EN, ZH) | The world has a garden to tend. | test:packages/world/test/garden.test.ts |
| landing-village | landing (EN, ZH) | Sprout belongs to everyone: players propose a lesson in the week and vote at the weekend, and the winner joins its brain on X Layer. | test:services/api/test/villageClose.test.ts |
| landing-goals | landing (EN, ZH) | The whole player base fills a goal together, and everyone who helped gets the keepsake. | test:services/api/test/goals.test.ts |
| landing-lamp | landing (EN, ZH) | A wallet that mined FAB with FabX can give its pet a lamp that glows with what it mined, read from X Layer. | test:services/api/test/podClaims.test.ts |
| landing-steps | landing (EN, ZH) | Walks are counted by the player's steps. | test:e2e/specs/walk-steps.spec.ts |
| village-week | README, game (village board) | Each Sunday at 20:00 Beijing time the winning lesson joins Sprout's brain, taped out on X Layer and recorded in VillageBook with the SHA-256 of the week's tally file. | test:services/api/test/villageClose.test.ts |
| village-recheck | README, proof page (#village) | Anyone can recheck every week, every signature and the circuit, without trusting Lingxi's server. | test:services/api/test/villageCheck.test.ts |
| village-limits | game (village board) | One vote a voter key a week, after the key is two days old; one verified vote a pet; a vote is verified only by its keeper's signature, checked on chain. | test:services/api/test/villageLimits.test.ts |
| lamp-sum | README, game (Pet tab) | A miner's lamp glows with the wallet's lifetime FAB mined, summed from the PoD contract's claims on X Layer; the sum over every wallet equals the contract's own totalMined. | test:services/api/test/podClaims.test.ts |
| lamp-levels | game (Pet tab) | The lamp brightens at 10, 200 and 2,000 FAB. | test:packages/game/test/lamp.test.ts |
| mcp-tools | README (first screen) | Lingxi's MCP server at /mcp, with no key, offers read_pet, run_spar, propose_lesson, village_board and village_week. | test:services/api/test/mcp.test.ts |
