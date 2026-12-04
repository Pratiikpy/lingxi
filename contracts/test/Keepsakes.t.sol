// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {StdInvariant} from "forge-std/StdInvariant.sol";
import {Test} from "forge-std/Test.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {PetLookBase, LookText} from "./PetLook.t.sol";
import {Keepsakes, IFounderNumbers, IFounderPicture} from "../src/Keepsakes.sol";

/// Founder numbers as FounderEggs answers them.
contract StubFounders is IFounderNumbers {
    mapping(uint256 => uint256) public numberOf;

    function set(uint256 petId, uint256 n) external {
        numberOf[petId] = n;
    }
}

/// A founder's picture: PetLook's own picture with a marker, so a test sees which one the page used.
contract StubFounderLook is IFounderPicture {
    function founderSvgOf(uint256) external pure returns (bytes memory) {
        return bytes('<svg xmlns="http://www.w3.org/2000/svg"><g id="dawn"/></svg>');
    }
}

/// A raiser's contract wallet that tries to make a second keepsake from inside the first one it receives.
contract KeepsakeReenterer is IERC721Receiver {
    Keepsakes immutable ks;
    bool public tried;
    bool public succeeded;

    constructor(Keepsakes ks_) {
        ks = ks_;
    }

    function make(uint256 petId, uint16 day) external payable {
        ks.make{value: msg.value}(petId, day, msg.value);
    }

    function onERC721Received(address, address, uint256, bytes calldata) external returns (bytes4) {
        if (!tried) {
            tried = true;
            try ks.make{value: 0.05 ether}(1, 100, 0.05 ether) {
                succeeded = true;
            } catch {}
        }
        return this.onERC721Received.selector;
    }

    receive() external payable {}
}

contract Refuses {
    receive() external payable {
        revert("no");
    }
}

contract KeepsakesBase is PetLookBase {
    Keepsakes ks;
    StubFounders founders;
    StubFounderLook founderLook;
    address treasury = makeAddr("treasury");
    uint256 constant PRICE = 0.05 ether;

    /// a grown, happy pet: line 0, adult, food 800, joy 800, energy 800, with counts in their bits
    function _grown() internal pure returns (uint256 s) {
        s = (uint256(4) << 148) | (uint256(800) << 64) | (uint256(800) << 74) | (uint256(800) << 84);
        s |= (uint256(42) << 155) | (uint256(17) << 163) | (uint256(9) << 171) | (uint256(120) << 179) | (uint256(3) << 187);
    }

    function setUp() public virtual override {
        super.setUp();
        _installCompleteArt();
        founders = new StubFounders();
        founderLook = new StubFounderLook();
        ks = new Keepsakes(reg, look, founders, founderLook, owner, treasury, PRICE);
        vm.deal(alice, 10 ether);
        vm.deal(bob, 10 ether);
    }

    /// alice's pet, `days_` days after hatching, its day `saved` checkpointed with `state`
    function _petAged(uint256 days_, uint32 saved, uint256 state) internal returns (uint256 id) {
        id = _hatch(alice, 0);
        vm.warp(block.timestamp + days_ * 1 days);
        if (saved > 0) {
            vm.prank(alice);
            reg.checkpoint(id, saved, state, keccak256("log"));
        }
    }
}

contract KeepsakesTest is KeepsakesBase {
    function test_theOneMonthKeepsakeIsMadeOnItsDay() public {
        uint256 id = _petAged(30, 30, _grown());
        vm.prank(alice);
        uint256 k = ks.make{value: PRICE}(id, 30, PRICE);
        assertEq(ks.ownerOf(k), alice);
        assertEq(ks.made(id, 30), k);
        Keepsakes.Page memory pg = ks.page(k);
        assertEq(pg.petId, id);
        assertEq(pg.day, 30);
        assertEq(pg.savedDay, 30);
        assertEq(pg.state, reg.pet(id).state);
        assertEq(ks.portraitOf(k), bytes(look.svgOf(pg.state)));
        assertEq(pg.logHash, keccak256("log"));
        assertEq(ks.received(), PRICE);
        assertEq(address(ks).balance, PRICE);
    }

    function test_tooEarlyIsRefusedWithTheDayItOpens() public {
        uint256 id = _hatch(alice, 0);
        uint256 born = block.timestamp;
        vm.warp(born + 29 days);
        vm.prank(alice);
        reg.checkpoint(id, 30, 0, bytes32(0));
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Keepsakes.TooEarly.selector, born + 30 days));
        ks.make{value: PRICE}(id, 30, PRICE);
    }

    function test_aDayNotYetSavedIsRefused() public {
        uint256 id = _petAged(31, 29, 0);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Keepsakes.NotSaved.selector, uint32(29)));
        ks.make{value: PRICE}(id, 30, PRICE);
    }

    function test_onlyTheThreeDaysAreKept() public {
        uint256 id = _petAged(366, 366, 0);
        vm.startPrank(alice);
        vm.expectRevert(Keepsakes.BadDay.selector);
        ks.make{value: PRICE}(id, 31, PRICE);
        vm.expectRevert(Keepsakes.BadDay.selector);
        ks.make{value: PRICE}(id, 0, PRICE);
        ks.make{value: PRICE}(id, 30, PRICE);
        ks.make{value: PRICE}(id, 100, PRICE);
        ks.make{value: PRICE}(id, 365, PRICE);
        vm.stopPrank();
        assertEq(ks.balanceOf(alice), 3);
    }

    function test_aSecondKeepsakeOfTheSameDayIsRefused() public {
        uint256 id = _petAged(30, 30, 0);
        vm.prank(alice);
        ks.make{value: PRICE}(id, 30, PRICE);
        vm.prank(alice);
        vm.expectRevert(Keepsakes.AlreadyMade.selector);
        ks.make{value: PRICE}(id, 30, PRICE);
    }

    function test_onlyTheOwnerMakesIt_notASitterNorAnOperator() public {
        uint256 id = _petAged(30, 30, 0);
        vm.prank(alice);
        reg.setSitter(id, bob, uint64(block.timestamp + 1 days));
        vm.prank(bob);
        vm.expectRevert(Keepsakes.NotPetOwner.selector);
        ks.make{value: PRICE}(id, 30, PRICE);
        vm.prank(alice);
        reg.setApprovalForAll(carol, true);
        vm.deal(carol, 1 ether);
        vm.prank(carol);
        vm.expectRevert(Keepsakes.NotPetOwner.selector);
        ks.make{value: PRICE}(id, 30, PRICE);
    }

    function test_aKeepsakeCannotBeMovedAndStaysWhenThePetChangesHands() public {
        uint256 id = _petAged(30, 30, 0);
        vm.prank(alice);
        uint256 k = ks.make{value: PRICE}(id, 30, PRICE);
        vm.prank(alice);
        vm.expectRevert(Keepsakes.NotTransferable.selector);
        ks.transferFrom(alice, bob, k);
        vm.prank(alice);
        reg.transferFrom(alice, bob, id);
        assertEq(ks.ownerOf(k), alice);
        // the new owner may not make the same day's again
        vm.prank(bob);
        vm.expectRevert(Keepsakes.AlreadyMade.selector);
        ks.make{value: PRICE}(id, 30, PRICE);
    }

    function test_theShownPriceIsThePricePaid() public {
        uint256 id = _petAged(30, 30, 0);
        vm.prank(owner);
        ks.setPrice(30, 0.08 ether);
        vm.prank(alice);
        vm.expectRevert(Keepsakes.PriceMoved.selector);
        ks.make{value: PRICE}(id, 30, PRICE);
        vm.prank(alice);
        vm.expectRevert(Keepsakes.WrongPayment.selector);
        ks.make{value: PRICE}(id, 30, 0.08 ether);
        vm.prank(alice);
        ks.make{value: 0.08 ether}(id, 30, 0.08 ether);
    }

    function test_theFounderNumberAndNameAreKeptOnThePage() public {
        uint256 id = _settledWith(alice, _grown());
        vm.prank(alice);
        look.setName(id, "Mochi");
        founders.set(id, 7);
        vm.warp(block.timestamp + 30 days);
        vm.prank(alice);
        reg.checkpoint(id, 33, _grown(), bytes32(0));
        vm.prank(alice);
        uint256 k = ks.make{value: PRICE}(id, 30, PRICE);
        Keepsakes.Page memory pg = ks.page(k);
        assertEq(pg.founder, 7);
        assertEq(pg.name, "Mochi");
        string memory svg = string(ks.pageSvgOf(k));
        assertTrue(_has(svg, "Mochi"));
        assertTrue(_has(svg, "#7"));
        // a founder's portrait is its dawn picture
        assertEq(ks.portraitOf(k), founderLook.founderSvgOf(pg.state));
    }

    function test_thePageCarriesTheDayAndTheCounts() public {
        uint256 id = _petAged(100, 100, _grown());
        vm.prank(alice);
        uint256 k = ks.make{value: PRICE}(id, 100, PRICE);
        string memory svg = string(ks.pageSvgOf(k));
        assertTrue(_has(svg, unicode"百日"));
        assertTrue(_has(svg, "42"));
        assertTrue(_has(svg, "120"));
        assertTrue(_has(svg, "data:image/svg+xml;base64,"));
        string memory uri = ks.tokenURI(k);
        assertTrue(LookText.startsWith(bytes(uri), "data:application/json;base64,"));
        bytes memory json = LookText.decode64(string(LookText.after_(bytes(uri), "data:application/json;base64,")));
        assertTrue(_has(string(json), unicode"\"百日"));
        assertTrue(_has(string(json), "\"day\",\"value\":100"));
    }

    function test_withdrawSendsEverythingToTheTreasury() public {
        uint256 id = _petAged(100, 100, 0);
        vm.startPrank(alice);
        ks.make{value: PRICE}(id, 30, PRICE);
        ks.make{value: PRICE}(id, 100, PRICE);
        vm.stopPrank();
        ks.withdraw();
        assertEq(treasury.balance, 2 * PRICE);
        assertEq(ks.withdrawn(), 2 * PRICE);
        vm.expectRevert(Keepsakes.NothingOwed.selector);
        ks.withdraw();
    }

    function test_aRefusingTreasuryKeepsTheIncomeUntilMoved() public {
        uint256 id = _petAged(30, 30, 0);
        vm.prank(alice);
        ks.make{value: PRICE}(id, 30, PRICE);
        Refuses r = new Refuses();
        vm.prank(owner);
        ks.setTreasury(address(r));
        vm.expectRevert(Keepsakes.TransferFailed.selector);
        ks.withdraw();
        vm.prank(owner);
        ks.setTreasury(treasury);
        ks.withdraw();
        assertEq(treasury.balance, PRICE);
    }

    function test_ownerLimits() public {
        vm.startPrank(alice);
        vm.expectRevert();
        ks.setPrice(30, 0.1 ether);
        vm.expectRevert();
        ks.setTreasury(alice);
        vm.stopPrank();
        vm.startPrank(owner);
        vm.expectRevert(Keepsakes.BadTerms.selector);
        ks.setPrice(30, 0.0001 ether);
        vm.expectRevert(Keepsakes.BadTerms.selector);
        ks.setPrice(30, 11 ether);
        vm.expectRevert(Keepsakes.BadDay.selector);
        ks.setPrice(31, 0.1 ether);
        vm.expectRevert(Keepsakes.BadTerms.selector);
        ks.setTreasury(address(0));
        vm.stopPrank();
    }

    function test_anUnknownPetIsRefused() public {
        vm.prank(alice);
        vm.expectRevert();
        ks.make{value: PRICE}(99, 30, PRICE);
    }

    function testFuzz_readyExactlyWhenTheDaysHavePassedAndSaved(uint256 ageSeconds, uint32 saved, uint8 pick) public {
        uint16[3] memory ds = [uint16(30), 100, 365];
        uint16 day = ds[pick % 3];
        ageSeconds = bound(ageSeconds, 0, 400 days);
        uint256 id = _hatch(alice, 0);
        uint256 born = block.timestamp;
        vm.warp(born + ageSeconds);
        uint32 today = uint32(ageSeconds / 1 days) + 1;
        saved = uint32(bound(saved, 0, today));
        if (saved > 0) {
            vm.prank(alice);
            reg.checkpoint(id, saved, 0, bytes32(0));
        }
        bool ready = ageSeconds >= uint256(day) * 1 days && saved >= day;
        vm.prank(alice);
        if (ready) {
            ks.make{value: PRICE}(id, day, PRICE);
            assertTrue(ks.made(id, day) != 0);
        } else {
            vm.expectRevert();
            ks.make{value: PRICE}(id, day, PRICE);
        }
    }

    function _has(string memory s, string memory needle) internal pure returns (bool) {
        return LookText.count(bytes(s), bytes(needle)) > 0;
    }
}

/// The reentrancy case, on its own pet so the ids are plain.
contract KeepsakesReentryTest is KeepsakesBase {
    function test_aRaisersContractCannotMakeAnotherFromInsideTheMint() public {
        KeepsakeReenterer r = new KeepsakeReenterer(ks);
        vm.deal(address(r), 1 ether);
        uint256 id = _hatch(address(r), 0);
        assertEq(id, 1);
        vm.warp(block.timestamp + 100 days);
        vm.prank(address(r));
        reg.checkpoint(id, 100, 0, bytes32(0));
        r.make{value: PRICE}(id, 30);
        assertTrue(r.tried());
        assertFalse(r.succeeded());
        assertEq(ks.made(id, 100), 0);
        assertEq(ks.balanceOf(address(r)), 1);
    }
}

/// Random keepsakes and withdrawals: one per pet per day, and the books always balance.
contract KeepsakeHandler is Test {
    Keepsakes ks;
    uint256[] pets;
    address[] raisers;
    uint256 public madeCount;

    constructor(Keepsakes ks_, uint256[] memory pets_, address[] memory raisers_) {
        ks = ks_;
        pets = pets_;
        raisers = raisers_;
    }

    function make(uint256 which, uint8 pick) external {
        uint16[3] memory ds = [uint16(30), 100, 365];
        uint256 i = which % pets.length;
        uint16 day = ds[pick % 3];
        if (ks.made(pets[i], day) != 0) return;
        uint256 p = ks.price(day);
        vm.deal(raisers[i], p);
        vm.prank(raisers[i]);
        ks.make{value: p}(pets[i], day, p);
        madeCount += 1;
    }

    function withdraw() external {
        if (address(ks).balance == 0) return;
        ks.withdraw();
    }
}

contract KeepsakesInvariantTest is StdInvariant, KeepsakesBase {
    KeepsakeHandler handler;
    uint256[] pets;

    function setUp() public override {
        super.setUp();
        address[] memory raisers = new address[](3);
        raisers[0] = alice;
        raisers[1] = bob;
        raisers[2] = carol;
        for (uint256 i; i < 3; ++i) pets.push(_hatch(raisers[i], 0));
        vm.warp(block.timestamp + 366 days);
        for (uint256 i; i < 3; ++i) {
            vm.prank(raisers[i]);
            reg.checkpoint(pets[i], 366, 0, bytes32(0));
        }
        handler = new KeepsakeHandler(ks, pets, raisers);
        targetContract(address(handler));
    }

    function afterInvariant() external view {
        assertGt(handler.madeCount(), 0);
    }

    function invariant_oneKeepsakePerPetPerDayAndTheBooksBalance() public view {
        uint16[3] memory ds = [uint16(30), 100, 365];
        uint256 n;
        for (uint256 i; i < pets.length; ++i) {
            for (uint256 j; j < 3; ++j) {
                uint256 k = ks.made(pets[i], ds[j]);
                if (k == 0) continue;
                n += 1;
                Keepsakes.Page memory pg = ks.page(k);
                assertEq(pg.petId, pets[i]);
                assertEq(pg.day, ds[j]);
            }
        }
        assertEq(n, handler.madeCount());
        assertEq(ks.received(), n * PRICE);
        assertEq(address(ks).balance, ks.received() - ks.withdrawn());
        assertEq(treasury.balance, ks.withdrawn());
    }
}
