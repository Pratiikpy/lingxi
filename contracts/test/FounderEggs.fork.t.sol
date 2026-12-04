// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {FounderEggs, IFounderEggArt} from "../src/FounderEggs.sol";
import {FounderLook} from "../src/FounderLook.sol";
import {HolderGift} from "../src/HolderGift.sol";
import {PetLook} from "../src/PetLook.sol";
import {PetRegistry} from "../src/PetRegistry.sol";
import {PetLookBase, LookText} from "./PetLook.t.sol";
import {Splice} from "./FounderLook.t.sol";

interface IHolderToken {
    function ownerOf(uint256) external view returns (address);
    function tokenByIndex(uint256) external view returns (uint256);
}

/// Founder eggs against the deployed Lingxi contracts on a fork of X Layer mainnet (addresses from
/// packages/chain/deployments/xlayer.json): the real PetRegistry and PetLook, HolderGift's own holder values, a real
/// starter brain on Lingxi's processor, real Test1 and Rig holders, and two real wallets from the holder snapshot with
/// proofs built from apps/web/public/holder-snapshot.json by the same Merkle library the game uses. FounderLook becomes
/// the registry's renderer here, as the deploy does, and every pet already on chain must read exactly as before.
/// Everything written stays in the fork. Run with `forge test --fork-url <X Layer RPC> --match-contract FounderEggsFork`.
contract FounderEggsForkTest is PetLookBase {
    using LookText for bytes;
    using Splice for bytes;

    PetRegistry constant REGISTRY = PetRegistry(0x103d7252eB6b2fec22B3F65A6BB605945F280E99);
    PetLook constant LOOK = PetLook(0x0642A802967260714D4EfeC05feF701b17D31b75);
    HolderGift constant GIFT = HolderGift(0xC216A4abb6C4c2d0B485f42219197551330b6cf4);
    /// Lingxi's processor; circuits 1..3 are the gentle, bold and curious starter brains.
    address constant PROCESSOR = 0xf70d324Da8C1C4Cb0dE3FF147E53E7E9db543c4e;
    /// A BEM holder and a FAB holder from the snapshot, with their proofs (entries 4 and 6 of the file).
    address constant BEM_HOLDER = 0x0274C5e312588C120c469F14c4B06b8a6098EbDB;
    uint256 constant BEM_HELD = 99_500_000;
    address constant FAB_HOLDER = 0x03072469AF907911f85518c8C937dAB6Cd888888;
    uint256 constant FAB_HELD = 91_319_909_584;

    FounderEggs eggs;
    FounderLook flook;
    bytes[4] dawn;
    address eggOwner = makeAddr("eggOwner");
    address payout = makeAddr("payout");
    uint64 opensAt;

    function setUp() public override {
        if (block.chainid != 196) vm.skip(true);
        opensAt = uint64(block.timestamp);
        FounderEggs.HolderTerms memory h = FounderEggs.HolderTerms(GIFT.test1(), GIFT.rig(), GIFT.snapshotRoot(), GIFT.bemMin(), GIFT.fabMin());
        eggs = new FounderEggs(REGISTRY, eggOwner, payout, 419, 19, 2, 0.1 ether, opensAt, opensAt + 1 days, opensAt + 14 days, h);
        flook = new FounderLook(LOOK, REGISTRY, eggs, eggOwner);
        vm.startPrank(eggOwner);
        for (uint256 id; id < 4; ++id) {
            dawn[id] = _palette(uint8(0xD0 + id));
            flook.setPalette(id, dawn[id]);
        }
        eggs.setLook(IFounderEggArt(address(flook)));
        vm.stopPrank();
        vm.prank(REGISTRY.owner());
        REGISTRY.setRenderer(flook);
    }

    function _json(string memory uri) internal pure returns (bytes memory) {
        return LookText.decode64(string(bytes(uri).after_("data:application/json;base64,")));
    }

    function _image(bytes memory json) internal pure returns (bytes memory) {
        string memory img = vm.parseJsonString(string(json), ".image");
        return LookText.decode64(string(bytes(img).after_("data:image/svg+xml;base64,")));
    }

    /// The first holder of `collection` (by index, among its first 50 tokens) that is a plain wallet.
    function _plainHolder(address collection, bool enumerable) internal view returns (address who, uint256 id) {
        for (uint256 i = enumerable ? 0 : 1; i < 50; ++i) {
            id = enumerable ? IHolderToken(collection).tokenByIndex(i) : i;
            try IHolderToken(collection).ownerOf(id) returns (address o) {
                if (o != address(0) && o.code.length == 0) return (o, id);
            } catch {}
        }
        revert("no plain holder found");
    }

    /* ── every pet already on chain ────────────────────────────────────── */

    function test_theHolderValuesAreHolderGifts() public view {
        assertEq(eggs.test1(), 0x0e91460D6823C711643e650A9a4C0cc21DE41614);
        assertEq(eggs.rig(), 0x9cfc959cd42B2e1d39a0d850c528210E818AE520);
        assertEq(eggs.snapshotRoot(), GIFT.snapshotRoot());
        assertEq(eggs.bemMin(), GIFT.bemMin());
        assertEq(eggs.fabMin(), GIFT.fabMin());
    }

    function test_everyLivePetReadsExactlyAsThroughPetLook() public view {
        uint256 next = REGISTRY.nextPetId();
        assertGt(next, 1);
        for (uint256 id = 1; id < next; ++id) {
            string memory plain = LOOK.tokenURI(id);
            assertEq(flook.tokenURI(id), plain);
            assertEq(REGISTRY.tokenURI(id), plain);
        }
    }

    /// Every pet on chain made a founder by its real owner: its picture is PetLook's with only the style rebuilt, its
    /// metadata PetLook's plus its number, and the other pets are untouched.
    function test_everyLivePetCrownedDiffersOnlyInItsStyle() public {
        uint256 next = REGISTRY.nextPetId();
        for (uint256 id = 1; id < next; ++id) {
            address keeper = REGISTRY.ownerOf(id);
            uint256 egg = eggs.sold() + eggs.gifted() + 1;
            vm.prank(eggOwner);
            eggs.gift(keeper, 1);
            string memory before = LOOK.tokenURI(id);
            vm.prank(keeper);
            eggs.crown(egg, id);
            _checkFounder(id, egg, before);
            assertEq(LOOK.tokenURI(id), before); // PetLook itself is unchanged
            for (uint256 other = id + 1; other < next; ++other) assertEq(REGISTRY.tokenURI(other), LOOK.tokenURI(other));
        }
    }

    /// The registry now serves PetLook's metadata of `id` (`before`) with the founder picture and the number last.
    function _checkFounder(uint256 id, uint256 egg, string memory before) internal view {
        PetRegistry.Pet memory p = REGISTRY.pet(id);
        (uint256 line, uint256 stage,,) = LOOK.lookOf(p.state);
        bytes memory founderSvg = bytes(LOOK.svgOf(p.state)).swapStyle(_css(dawn[stage == 0 ? 3 : line]));
        bytes memory json = _json(REGISTRY.tokenURI(id));
        assertEq(_image(json), founderSvg);
        assertEq(json, _withNumber(_json(before), founderSvg, egg));
    }

    /// PetLook's metadata `plain` with `founderSvg` as its picture and the founder number `n` as the last attribute.
    function _withNumber(bytes memory plain, bytes memory founderSvg, uint256 n) internal pure returns (bytes memory) {
        bytes memory head = bytes('"image":"data:image/svg+xml;base64,');
        uint256 imgAt = plain.indexOf(head, 0) + head.length;
        uint256 imgEnd = plain.indexOf('","attributes":', imgAt);
        bytes memory start = bytes.concat(plain.slice(0, imgAt), bytes(Base64.encode(founderSvg)));
        return bytes.concat(start, plain.slice(imgEnd, plain.length - 2), ',{"trait_type":"Founder","value":', bytes(Strings.toString(n)), "}]}");
    }

    /// Every look on the installed art (each line and stage, unlit and lit): the founder picture differs only inside
    /// the style block.
    function test_theInstalledArtRestylesEveryLook() public view {
        for (uint256 line; line < 3; ++line) {
            for (uint256 stage; stage <= 4; ++stage) {
                for (uint256 m; m < 2; ++m) {
                    uint256 state = _moodState(line, stage, m == 1 ? 2 : 0);
                    assertEq(flook.founderSvgOf(state), bytes(LOOK.svgOf(state)).swapStyle(_css(dawn[stage == 0 ? 3 : line])));
                }
            }
        }
        bytes memory egg = flook.eggSvgOf(419);
        assertEq(Splice.styleOf(egg), bytes(_css(dawn[3])));
        assertTrue(egg.contains(">#419</text></svg>"));
    }

    /* ── buying and using eggs as real holders ─────────────────────────── */

    function test_aTest1HolderBuysOnTheHoldersDayAndHatchesARealStarter() public {
        address test1 = eggs.test1(); // read first: a call inside the arguments would use up the prank
        (address holder, uint256 token) = _plainHolder(test1, false);
        vm.deal(holder, 1 ether);
        vm.prank(holder);
        eggs.buyAsHolderWithNft{value: 0.2 ether}(test1, token, 2, 0.1 ether);
        assertEq(eggs.balanceOf(holder), 2);
        // a stranger cannot use the same token, even holding it
        address stranger = makeAddr("stranger");
        vm.prank(holder);
        (bool moved,) = test1.call(abi.encodeWithSignature("transferFrom(address,address,uint256)", holder, stranger, token));
        assertTrue(moved);
        assertEq(IHolderToken(test1).ownerOf(token), stranger);
        vm.deal(stranger, 1 ether);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(FounderEggs.TokenTied.selector, holder));
        eggs.buyAsHolderWithNft{value: 0.1 ether}(test1, token, 1, 0.1 ether);
        // a new pet from egg 2 with the real gentle starter brain
        uint256 state = (uint256(500) << 64) | (uint256(500) << 74) | (uint256(500) << 84);
        vm.prank(holder);
        uint256 pet = eggs.hatch(2, 0, PROCESSOR, 1, state);
        assertEq(REGISTRY.ownerOf(pet), holder);
        assertEq(eggs.numberOf(pet), 2);
        assertEq(eggs.petOfEgg(2), pet);
        PetRegistry.Pet memory p = REGISTRY.pet(pet);
        assertEq(p.processor, PROCESSOR);
        assertEq(p.brainId, 1);
        // the brain runs on the real processor, and the egg-stage founder wears the dawn shell
        REGISTRY.replayStep(pet, 0, 0x1234);
        bytes memory json = _json(REGISTRY.tokenURI(pet));
        assertEq(_image(json), bytes(LOOK.svgOf(p.state)).swapStyle(_css(dawn[3])));
        assertEq(vm.parseJsonUint(string(json), ".attributes[6].value"), 2);
        // the first egg is still an egg, drawn with its number
        assertEq(eggs.tokenURI(1), flook.eggURI(1));
    }

    function test_aRigHolderBuys() public {
        address rig = eggs.rig();
        (address holder, uint256 token) = _plainHolder(rig, true);
        vm.deal(holder, 1 ether);
        vm.prank(holder);
        eggs.buyAsHolderWithNft{value: 0.1 ether}(rig, token, 1, 0.1 ether);
        assertEq(eggs.balanceOf(holder), 1);
        assertEq(eggs.nftBuyer(rig, token), holder);
    }

    function test_realSnapshotHoldersBuyWithTheirProofs() public {
        vm.deal(BEM_HOLDER, 1 ether);
        vm.prank(BEM_HOLDER);
        eggs.buyAsHolderWithSnapshot{value: 0.1 ether}(BEM_HELD, 0, _bemProof(), 1, 0.1 ether);
        vm.deal(FAB_HOLDER, 1 ether);
        vm.prank(FAB_HOLDER);
        eggs.buyAsHolderWithSnapshot{value: 0.2 ether}(0, FAB_HELD, _fabProof(), 2, 0.1 ether);
        assertEq(eggs.sold(), 3);
        // the BEM holder's proof is theirs alone
        vm.deal(FAB_HOLDER, 1 ether);
        vm.prank(FAB_HOLDER);
        vm.expectRevert(FounderEggs.NotHolder.selector);
        eggs.buyAsHolderWithSnapshot{value: 0.1 ether}(BEM_HELD, 0, _bemProof(), 1, 0.1 ether);
    }

    function test_theOpenSaleAndTheIncome() public {
        vm.warp(opensAt + 1 days);
        address buyer = makeAddr("buyer");
        vm.deal(buyer, 1 ether);
        vm.prank(buyer);
        eggs.buy{value: 0.2 ether}(2, 0.1 ether);
        vm.prank(makeAddr("anyone"));
        eggs.withdraw();
        assertEq(payout.balance, 0.2 ether);
        assertEq(address(eggs).balance, 0);
    }

    /// Gas of each player action on the real contracts, for the deploy notes (the anvil rehearsal measures receipts).
    function test_gasOfEachAction() public {
        vm.warp(opensAt + 1 days);
        address a = makeAddr("gasA");
        address b = makeAddr("gasB");
        vm.deal(a, 1 ether);
        vm.deal(b, 1 ether);
        uint256 g = gasleft();
        vm.prank(a);
        eggs.buy{value: 0.1 ether}(1, 0.1 ether);
        emit log_named_uint("buy 1 (first buyer)", g - gasleft());
        g = gasleft();
        vm.prank(b);
        eggs.buy{value: 0.2 ether}(2, 0.1 ether);
        emit log_named_uint("buy 2", g - gasleft());
        uint256 state = (uint256(500) << 64) | (uint256(500) << 74) | (uint256(500) << 84);
        g = gasleft();
        vm.prank(a);
        eggs.hatch(1, 0, PROCESSOR, 1, state);
        emit log_named_uint("hatch", g - gasleft());
        uint256 pet = REGISTRY.hatch(b, 1, PROCESSOR, 2, state);
        g = gasleft();
        vm.prank(b);
        eggs.crown(2, pet);
        emit log_named_uint("crown", g - gasleft());
        g = gasleft();
        eggs.withdraw();
        emit log_named_uint("withdraw", g - gasleft());
        g = gasleft();
        REGISTRY.tokenURI(pet);
        emit log_named_uint("tokenURI of a founder (a read)", g - gasleft());
    }

    function _bemProof() internal pure returns (bytes32[] memory p) {
        p = new bytes32[](9);
        p[0] = 0xcd57945ccaf0784f42ab031028fe2e81b33cc4d38e2e16c97579251949bb3a25;
        p[1] = 0x7f6d33ec836c93c162b53d56c16851351ecc17c9444549176c616cc8e5cd6dd5;
        p[2] = 0x7c228259b3c55514be5298a3d1d549dc1ca0689e94cca9afd873795650443f22;
        p[3] = 0xa0644bc816bf9aa6037e17186749f5f60090e69dfeff3674d64ea400262178ce;
        p[4] = 0xdd06481d339dc4e34e68aa49a554347180f7e4a09609bab346837d739ebf6d22;
        p[5] = 0x207eadf35f5cbc7b0dd2b9f5fbd6cfd7fdb70902958934a07aade636cd192d6e;
        p[6] = 0x5147ce92fb56503495e3d16b64de399cc28d1bcd8c940f4c21131b63a87024a0;
        p[7] = 0xae6cb6785ee1887a09f17b4ff19298c397ae26a7295e70e3309740b0b235853d;
        p[8] = 0x679d8bc7bf9a2e956e8dfdb3e7dea288cda3851655d1d80af8714f18c859524c;
    }

    function _fabProof() internal pure returns (bytes32[] memory p) {
        p = new bytes32[](9);
        p[0] = 0xbc5bc4ab2bd521943a65f3ff8b6aab12c0ff845b68cc0d2ba997b4883d4e5b3c;
        p[1] = 0xad3c3f96372bff1479533e75797d810d2ae42750322e946f216d40196b7b6910;
        p[2] = 0xfa7491d9fbdd7c8af751f2baf4e7c093c37d3688cff378ba996e94bfd2561e6a;
        p[3] = 0x6194e48a072900b6afa2de0328b6300f6396cce0979fea243b6063bfba230402;
        p[4] = 0x345bb8eca064c7db71ffd1c40e7a4cae4442988fedbef996c3bea84714ef4ed3;
        p[5] = 0x3418190de13acb4bc02b34667f44bc52d08c24e69155f1736e897bcd6e4016bd;
        p[6] = 0x89b13f483fc2ec6156f20a9fdb73c8f2cbea4bcfa8cddc5b09aea5b718cbed7a;
        p[7] = 0x4a1c2dff140768742d96955c3b59526c6f15447e98b431f5e53ff4d384eab63e;
        p[8] = 0x679d8bc7bf9a2e956e8dfdb3e7dea288cda3851655d1d80af8714f18c859524c;
    }
}
