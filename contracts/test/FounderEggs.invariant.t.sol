// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {FounderEggs} from "../src/FounderEggs.sol";
import {PetRegistry} from "../src/PetRegistry.sol";
import {MockNFT} from "./HolderGift.t.sol";
import {FounderBase} from "./FounderEggs.t.sol";

/// Drives a small sale (12 eggs, 3 reserved, 2 a wallet) with random purchases by every way, gifts, hatches, crowns,
/// passes of eggs and pets between people, withdrawals, price changes and the clock running through every window.
contract FounderEggsHandler is Test {
    FounderEggs immutable eggs;
    PetRegistry immutable reg;
    MockNFT immutable test1;
    address immutable owner;
    address immutable proc;
    address[5] public people;
    bytes32[][3] proofs;
    uint256[3] bem;
    uint256[3] fab;
    uint256[] public pets;
    uint256 public paid;

    constructor(
        FounderEggs eggs_,
        PetRegistry reg_,
        MockNFT test1_,
        address owner_,
        address proc_,
        address[5] memory people_,
        bytes32[][3] memory proofs_,
        uint256[3] memory bem_,
        uint256[3] memory fab_
    ) {
        eggs = eggs_;
        reg = reg_;
        test1 = test1_;
        owner = owner_;
        proc = proc_;
        people = people_;
        for (uint256 i; i < 3; ++i) {
            proofs[i] = proofs_[i];
            bem[i] = bem_[i];
            fab[i] = fab_[i];
        }
        // each of the five holds one Test1, numbered by their place
        for (uint256 i; i < 5; ++i) test1.mint(people_[i], i + 1);
    }

    function petCount() external view returns (uint256) {
        return pets.length;
    }

    function _who(uint256 s) internal view returns (address) {
        return people[s % 5];
    }

    function _pay(address who, uint256 q) internal returns (uint256 value) {
        value = eggs.price() * q;
        vm.deal(who, value);
    }

    function buy(uint256 s, uint256 q) external {
        address who = _who(s);
        q = bound(q, 1, 3);
        uint256 v = _pay(who, q);
        uint256 p = eggs.price();
        vm.prank(who);
        try eggs.buy{value: v}(q, p) {
            paid += v;
        } catch {}
    }

    function buyWithNft(uint256 s, uint256 token, uint256 q) external {
        address who = _who(s);
        token = 1 + (token % 5);
        q = bound(q, 1, 2);
        uint256 v = _pay(who, q);
        uint256 p = eggs.price();
        vm.prank(who);
        try eggs.buyAsHolderWithNft{value: v}(address(test1), token, q, p) {
            paid += v;
        } catch {}
    }

    function buyWithSnapshot(uint256 s, uint256 q) external {
        uint256 i = s % 3;
        address who = people[i];
        q = bound(q, 1, 2);
        uint256 v = _pay(who, q);
        uint256 p = eggs.price();
        vm.prank(who);
        try eggs.buyAsHolderWithSnapshot{value: v}(bem[i], fab[i], proofs[i], q, p) {
            paid += v;
        } catch {}
    }

    function gift(uint256 s, uint256 q) external {
        q = bound(q, 1, 2);
        vm.prank(owner);
        try eggs.gift(_who(s), q) {} catch {}
    }

    /// The first unused egg `who` holds, or 0.
    function _eggOf(address who) internal view returns (uint256) {
        uint256 minted = eggs.sold() + eggs.gifted();
        for (uint256 e = 1; e <= minted; ++e) {
            if (eggs.petOfEgg(e) == 0 && eggs.ownerOf(e) == who) return e;
        }
        return 0;
    }

    function hatch(uint256 s, uint8 line) external {
        address who = _who(s);
        uint256 e = _eggOf(who);
        if (e == 0) return;
        vm.prank(who);
        pets.push(eggs.hatch(e, line % 3, proc, 1, 0));
    }

    function plainPet(uint256 s) external {
        pets.push(reg.hatch(_who(s), 0, proc, 1, 0));
    }

    function crown(uint256 s, uint256 pick) external {
        if (pets.length == 0) return;
        address who = _who(s);
        uint256 e = _eggOf(who);
        uint256 pet = pets[pick % pets.length];
        if (e == 0) return;
        vm.prank(who);
        try eggs.crown(e, pet) {} catch {}
    }

    function passEgg(uint256 s, uint256 t) external {
        address from = _who(s);
        uint256 e = _eggOf(from);
        if (e == 0) return;
        vm.prank(from);
        eggs.transferFrom(from, _who(t), e);
    }

    function passPet(uint256 pick, uint256 t) external {
        if (pets.length == 0) return;
        uint256 pet = pets[pick % pets.length];
        address from = reg.ownerOf(pet);
        vm.prank(from);
        reg.transferFrom(from, _who(t), pet);
    }

    function withdraw() external {
        try eggs.withdraw() {} catch {}
    }

    function setPrice(uint256 p) external {
        p = bound(p, 0.001 ether, 10 ether);
        vm.prank(owner);
        try eggs.setPrice(p) {} catch {}
    }

    function warp(uint256 dt) external {
        vm.warp(block.timestamp + bound(dt, 10 minutes, 12 hours));
    }
}

contract FounderEggsInvariantTest is FounderBase {
    FounderEggsHandler h;
    address[5] folk;

    function setUp() public override {
        super.setUp();
        eggs = _deploy(12, 3, 2);
        folk = [alice, bob, dave, carol, erin];
        bytes32[][3] memory proofs = [_proof(0), _proof(1), _proof(2)];
        h = new FounderEggsHandler(
            eggs, reg, test1, owner, proc, folk, proofs, [uint256(0.5e8), 0, BEM_MIN], [uint256(0), 20e8, 0]
        );
        // the handler hatches ordinary pets for people, so the registry lets it hatch like any caller
        targetContract(address(h));
    }

    /// What each run reached, so a handler that stopped reaching the interesting states shows in the log.
    function afterInvariant() public {
        emit log_named_uint("eggs sold", eggs.sold());
        emit log_named_uint("eggs gifted", eggs.gifted());
        emit log_named_uint("founders made", eggs.used());
        emit log_named_uint("pets", h.petCount());
        emit log_named_uint("OKB withdrawn", eggs.withdrawn());
    }

    function invariant_mintsStayWithinTheLimits() public view {
        assertLe(eggs.sold() + eggs.gifted(), eggs.supply());
        assertLe(eggs.gifted(), eggs.reserve());
        assertLe(eggs.sold(), eggs.supply() - eggs.reserve());
    }

    function invariant_noWalletBuysMoreThanItsShare() public view {
        uint256 sum;
        for (uint256 i; i < 5; ++i) {
            assertLe(eggs.boughtBy(folk[i]), eggs.perWallet());
            sum += eggs.boughtBy(folk[i]);
        }
        assertEq(sum, eggs.sold());
    }

    /// Every egg minted either still exists unused, or is gone for good with exactly one pet holding its number.
    function invariant_eachEggIsUnusedOrOnePetsNumber() public view {
        uint256 minted = eggs.sold() + eggs.gifted();
        uint256 usedCount;
        for (uint256 e = 1; e <= minted; ++e) {
            uint256 pet = eggs.petOfEgg(e);
            if (pet == 0) {
                assertTrue(eggs.ownerOf(e) != address(0));
            } else {
                usedCount++;
                assertEq(eggs.numberOf(pet), e);
                try eggs.ownerOf(e) returns (address) {
                    revert("a used egg exists again");
                } catch {}
            }
        }
        assertEq(usedCount, eggs.used());
        // nothing past the last minted egg exists
        try eggs.ownerOf(minted + 1) returns (address) {
            revert("an egg past the count exists");
        } catch {}
    }

    /// Every pet with a number is the only pet that egg made.
    function invariant_numbersAndEggsAreInverse() public view {
        uint256 n = h.petCount();
        uint256 founders;
        for (uint256 i; i < n; ++i) {
            uint256 pet = h.pets(i);
            uint256 num = eggs.numberOf(pet);
            if (num != 0) {
                founders++;
                assertEq(eggs.petOfEgg(num), pet);
            }
        }
        assertEq(founders, eggs.used());
    }

    function invariant_theBalanceIsIncomeNotYetWithdrawn() public view {
        assertEq(address(eggs).balance, eggs.received() - eggs.withdrawn());
        assertEq(eggs.received(), h.paid());
        assertEq(treasury.balance, eggs.withdrawn());
    }
}
