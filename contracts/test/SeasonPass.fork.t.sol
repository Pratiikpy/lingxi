// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {OutfitMarketV2} from "../src/OutfitMarketV2.sol";
import {SeasonPass, IPassMarket} from "../src/SeasonPass.sol";

/// The season pass against the live BEM market on a fork of X Layer: the market's owner makes the Blossom and Lantern
/// item kinds and grants the pass, as the deploy script does; a pass bought in its season mints real item copies there,
/// which resell on that market like any item; the income reaches the treasury. Run with
/// `forge test --fork-url <X Layer RPC> --match-contract SeasonPassForkTest`.
contract SeasonPassForkTest is Test {
    OutfitMarketV2 constant MARKET = OutfitMarketV2(0xa292C12B0414bBFC14994F93BCfF8bd58c921e55);
    uint64 constant START = 1794787200;
    SeasonPass pass;
    address owner;
    address treasury = makeAddr("treasury");
    address alice = makeAddr("alice");
    uint256[5] blossomItems;
    uint256 blossom;
    uint256 lantern;

    function setUp() public {
        if (block.chainid != 196) vm.skip(true);
        owner = MARKET.owner();
        pass = new SeasonPass(owner, IPassMarket(address(MARKET)), treasury, START);
        vm.startPrank(owner);
        string[5] memory names = ["Blossom wreath", "Petal on the nose", "Paper pinwheel", "Blossom branch vase", "Wind chime"];
        for (uint256 i; i < 5; ++i) {
            blossomItems[i] = MARKET.createItem(names[i], 100_000);
            MARKET.setMinter(blossomItems[i], address(pass), 100_000);
        }
        blossom = pass.addEdition(0, 0.1 ether, blossomItems);
        string[5] memory lanternNames = ["Lantern hat", "Firefly blush", "Rabbit lantern", "String of lanterns", "Lantern riddle stand"];
        uint256[5] memory lanternItems;
        for (uint256 i; i < 5; ++i) {
            lanternItems[i] = MARKET.createItem(lanternNames[i], 100_000);
            MARKET.setMinter(lanternItems[i], address(pass), 100_000);
        }
        lantern = pass.addEdition(1, 0.1 ether, lanternItems);
        vm.stopPrank();
        vm.deal(alice, 1 ether);
    }

    function test_theForksDateIsInTheWorldsClock() public view {
        assertGe(block.timestamp, START);
        assertEq(pass.seasonNow(), uint8(((block.timestamp - START) / 28 days) % 4));
    }

    function test_aPassBoughtInSeasonMintsRealItemCopies() public {
        vm.warp(START + 4 * 28 days + 2 days); // Blossom, its second time round
        vm.prank(alice);
        pass.buy{value: 0.1 ether}(blossom, alice, 0.1 ether);
        for (uint256 i; i < 5; ++i) {
            assertEq(MARKET.balanceOf(alice, blossomItems[i]), 1);
            OutfitMarketV2.Design memory d = MARKET.design(blossomItems[i]);
            assertEq(d.minted, 1);
            assertTrue(d.item);
        }
        assertTrue(pass.owns(blossom, alice));
        pass.withdraw();
        assertEq(treasury.balance, 0.1 ether);
    }

    function test_aPieceResellsOnTheMarketLikeAnyItem() public {
        vm.warp(START + 2 days);
        vm.prank(alice);
        pass.buy{value: 0.1 ether}(blossom, alice, 0.1 ether);
        vm.prank(alice);
        uint256 listing = MARKET.list(blossomItems[0], 1, 0.01e8, uint64(block.timestamp + 1 days), address(0));
        assertTrue(MARKET.isLive(listing));
    }

    function test_theLanternPassWaitsForItsSeason() public {
        vm.warp(START + 2 days);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(SeasonPass.NotInSeason.selector, uint8(1), uint8(0)));
        pass.buy{value: 0.1 ether}(lantern, alice, 0.1 ether);
        vm.warp(START + 28 days);
        vm.prank(alice);
        pass.buy{value: 0.1 ether}(lantern, alice, 0.1 ether);
        assertTrue(pass.owns(lantern, alice));
    }

    function test_gasOfEachAction() public {
        vm.warp(START + 2 days);
        vm.prank(alice);
        uint256 g = gasleft();
        pass.buy{value: 0.1 ether}(blossom, alice, 0.1 ether);
        emit log_named_uint("buy a pass", g - gasleft());
        g = gasleft();
        pass.withdraw();
        emit log_named_uint("withdraw", g - gasleft());
    }
}
