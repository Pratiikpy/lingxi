// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {PetRegistry} from "../src/PetRegistry.sol";
import {PetLook} from "../src/PetLook.sol";
import {Keepsakes, IFounderNumbers, IFounderPicture} from "../src/Keepsakes.sol";

/// Keepsakes against the live registry and PetLook on a fork of X Layer: the first pet ever kept, its owner saving its
/// thirtieth and hundredth days on the chain's own clock (the fork's time is moved, no pet is edited), then making both
/// keepsakes; the page carries the pet's real picture from PetLook. Founders are not deployed in this test (the page
/// then has no number). Run with `forge test --fork-url <X Layer RPC> --match-contract KeepsakesForkTest`.
contract KeepsakesForkTest is Test {
    PetRegistry constant REG = PetRegistry(0x103d7252eB6b2fec22B3F65A6BB605945F280E99);
    PetLook constant LOOK = PetLook(0x0642A802967260714D4EfeC05feF701b17D31b75);
    Keepsakes ks;
    address treasury = makeAddr("treasury");
    uint256 constant PET = 1;

    function setUp() public {
        if (block.chainid != 196) vm.skip(true);
        ks = new Keepsakes(REG, LOOK, IFounderNumbers(address(0)), IFounderPicture(address(0)), makeAddr("owner"), treasury, 0.05 ether);
    }

    function test_theFirstPetsOwnerMakesItsOneMonthAndHundredDayKeepsakes() public {
        PetRegistry.Pet memory p = REG.pet(PET);
        address raiser = REG.ownerOf(PET);
        vm.deal(raiser, 1 ether);
        // too early on the fork's own date, unless the fork is already past the day
        if (block.timestamp < uint256(p.born) + 30 days) {
            vm.prank(raiser);
            vm.expectRevert(abi.encodeWithSelector(Keepsakes.TooEarly.selector, uint256(p.born) + 30 days));
            ks.make{value: 0.05 ether}(PET, 30, 0.05 ether);
        }
        // the thirtieth day comes and its owner saves it, as the game's daily save does
        vm.warp(uint256(p.born) + 30 days + 1 hours);
        vm.prank(raiser);
        REG.checkpoint(PET, 31, p.state, p.logHash);
        vm.prank(raiser);
        uint256 k30 = ks.make{value: 0.05 ether}(PET, 30, 0.05 ether);
        assertEq(ks.ownerOf(k30), raiser);
        assertEq(ks.portraitOf(k30), bytes(LOOK.svgOf(REG.pet(PET).state)));
        Keepsakes.Page memory pg = ks.page(k30);
        assertEq(pg.savedDay, 31);
        assertEq(pg.name, LOOK.nameOf(PET));
        // the hundredth
        vm.warp(uint256(p.born) + 100 days + 1 hours);
        vm.prank(raiser);
        REG.checkpoint(PET, 101, p.state, p.logHash);
        vm.prank(raiser);
        uint256 k100 = ks.make{value: 0.05 ether}(PET, 100, 0.05 ether);
        assertEq(ks.made(PET, 100), k100);
        // the page as a wallet reads it
        string memory uri = ks.tokenURI(k100);
        assertGt(bytes(uri).length, 1000);
        ks.withdraw();
        assertEq(treasury.balance, 0.1 ether);
        emit log_named_string("page of the hundredth day", string(ks.pageSvgOf(k100)));
    }

    function test_gasOfMakingAKeepsake() public {
        PetRegistry.Pet memory p = REG.pet(PET);
        address raiser = REG.ownerOf(PET);
        vm.deal(raiser, 1 ether);
        vm.warp(uint256(p.born) + 30 days + 1 hours);
        vm.prank(raiser);
        REG.checkpoint(PET, 31, p.state, p.logHash);
        vm.prank(raiser);
        uint256 g = gasleft();
        ks.make{value: 0.05 ether}(PET, 30, 0.05 ether);
        emit log_named_uint("make a keepsake", g - gasleft());
    }
}
