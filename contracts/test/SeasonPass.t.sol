// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {StdInvariant} from "forge-std/StdInvariant.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC1155Receiver} from "@openzeppelin/contracts/token/ERC1155/IERC1155Receiver.sol";
import {OutfitMarketV2} from "../src/OutfitMarketV2.sol";
import {SeasonPass, IPassMarket} from "../src/SeasonPass.sol";
import {MockBEM} from "./OutfitMarketV2.t.sol";

/// A friend's contract wallet that tries to buy a second pass from inside the copies it receives.
contract PassReenterer is IERC1155Receiver {
    SeasonPass immutable pass;
    uint256 immutable edition;
    bool public tried;
    bool public succeeded;

    constructor(SeasonPass pass_, uint256 edition_) {
        pass = pass_;
        edition = edition_;
    }

    function go() external payable {
        pass.buy{value: msg.value}(edition, address(this), uint96(msg.value));
    }

    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external returns (bytes4) {
        if (!tried) {
            tried = true;
            uint96 p = pass.edition(edition).price;
            try pass.buy{value: p}(edition, address(0xBEEF), p) {
                succeeded = true;
            } catch {}
        }
        return this.onERC1155Received.selector;
    }

    function onERC1155BatchReceived(address, address, uint256[] calldata, uint256[] calldata, bytes calldata) external pure returns (bytes4) {
        return this.onERC1155BatchReceived.selector;
    }

    function supportsInterface(bytes4 i) external pure returns (bool) {
        return i == type(IERC1155Receiver).interfaceId;
    }

    receive() external payable {}
}

/// A treasury that refuses OKB.
contract Refuser {
    receive() external payable {
        revert("no");
    }
}

contract SeasonPassBase is Test {
    /// Monday 16 November 2026, 00:00 UTC: the world's first season (Blossom), as packages/game/src/worldSeason.ts.
    uint64 constant START = 1794787200;
    uint256 constant SEASON = 28 days;
    MockBEM bem;
    OutfitMarketV2 market;
    SeasonPass pass;
    address owner = makeAddr("owner");
    address treasury = makeAddr("treasury");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    uint256[5] blossomItems;
    uint256[5] lanternItems;
    uint256 blossom;
    uint256 lantern;

    function _items(string memory prefix) internal returns (uint256[5] memory ids) {
        string[5] memory names = ["head", "face", "held", "piece one", "piece two"];
        for (uint256 i; i < 5; ++i) {
            ids[i] = market.createItem(string.concat(prefix, " ", names[i]), 100_000);
            market.setMinter(ids[i], address(pass), 100_000);
        }
    }

    function setUp() public virtual {
        bem = new MockBEM();
        market = new OutfitMarketV2(owner, IERC20(address(bem)));
        pass = new SeasonPass(owner, IPassMarket(address(market)), treasury, START);
        vm.startPrank(owner);
        blossomItems = _items("Blossom");
        lanternItems = _items("Lantern");
        blossom = pass.addEdition(0, 0.1 ether, blossomItems);
        lantern = pass.addEdition(1, 0.1 ether, lanternItems);
        vm.stopPrank();
        vm.deal(alice, 10 ether);
        vm.deal(bob, 10 ether);
        // a day into Blossom
        vm.warp(START + 1 days);
    }
}

contract SeasonPassTest is SeasonPassBase {
    function test_theSeasonFollowsTheWorldsClock() public view {
        assertEq(pass.seasonAt(START - 1), pass.NO_SEASON());
        assertEq(pass.seasonAt(START), 0);
        assertEq(pass.seasonAt(START + SEASON - 1), 0);
        assertEq(pass.seasonAt(START + SEASON), 1);
        assertEq(pass.seasonAt(START + 2 * SEASON), 2);
        assertEq(pass.seasonAt(START + 3 * SEASON), 3);
        assertEq(pass.seasonAt(START + 4 * SEASON), 0);
        assertEq(pass.seasonNow(), 0);
    }

    function test_buyingInSeasonDeliversAllFivePiecesAndThePass() public {
        vm.prank(alice);
        pass.buy{value: 0.1 ether}(blossom, alice, 0.1 ether);
        assertTrue(pass.owns(blossom, alice));
        for (uint256 i; i < 5; ++i) assertEq(market.balanceOf(alice, blossomItems[i]), 1);
        assertEq(pass.edition(blossom).sold, 1);
        assertEq(pass.received(), 0.1 ether);
        assertEq(address(pass).balance, 0.1 ether);
    }

    function test_aPassCanBeBoughtForAFriend() public {
        vm.prank(alice);
        pass.buy{value: 0.1 ether}(blossom, bob, 0.1 ether);
        assertTrue(pass.owns(blossom, bob));
        assertFalse(pass.owns(blossom, alice));
        for (uint256 i; i < 5; ++i) assertEq(market.balanceOf(bob, blossomItems[i]), 1);
    }

    function test_aSecondPassOfTheSameEditionIsRefused() public {
        vm.prank(alice);
        pass.buy{value: 0.1 ether}(blossom, alice, 0.1 ether);
        vm.prank(bob);
        vm.expectRevert(SeasonPass.AlreadyOwned.selector);
        pass.buy{value: 0.1 ether}(blossom, alice, 0.1 ether);
    }

    function test_outOfSeasonIsRefused() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(SeasonPass.NotInSeason.selector, uint8(1), uint8(0)));
        pass.buy{value: 0.1 ether}(lantern, alice, 0.1 ether);
        vm.warp(START - 1);
        uint8 none = pass.NO_SEASON();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(SeasonPass.NotInSeason.selector, uint8(0), none));
        pass.buy{value: 0.1 ether}(blossom, alice, 0.1 ether);
    }

    function test_theSeasonComesRoundAgain() public {
        vm.warp(START + 4 * SEASON + 3 days);
        vm.prank(alice);
        pass.buy{value: 0.1 ether}(blossom, alice, 0.1 ether);
        assertTrue(pass.owns(blossom, alice));
        vm.warp(START + SEASON + 1);
        vm.prank(bob);
        pass.buy{value: 0.1 ether}(lantern, bob, 0.1 ether);
        assertTrue(pass.owns(lantern, bob));
    }

    function test_theShownPriceIsThePricePaid() public {
        vm.prank(owner);
        pass.setPrice(blossom, 0.2 ether);
        vm.prank(alice);
        vm.expectRevert(SeasonPass.PriceMoved.selector);
        pass.buy{value: 0.1 ether}(blossom, alice, 0.1 ether);
        vm.prank(alice);
        vm.expectRevert(SeasonPass.WrongPayment.selector);
        pass.buy{value: 0.1 ether}(blossom, alice, 0.2 ether);
        vm.prank(alice);
        pass.buy{value: 0.2 ether}(blossom, alice, 0.2 ether);
        assertEq(pass.received(), 0.2 ether);
    }

    function test_unknownEditionsAndNoRecipientAreRefused() public {
        vm.prank(alice);
        vm.expectRevert(SeasonPass.NoEdition.selector);
        pass.buy{value: 0.1 ether}(99, alice, 0.1 ether);
        vm.prank(alice);
        vm.expectRevert(SeasonPass.BadTerms.selector);
        pass.buy{value: 0.1 ether}(blossom, address(0), 0.1 ether);
    }

    function test_aBuyerCannotBuyAgainFromInsideTheCopies() public {
        PassReenterer r = new PassReenterer(pass, blossom);
        vm.deal(address(r), 1 ether);
        r.go{value: 0.1 ether}();
        assertTrue(r.tried());
        assertFalse(r.succeeded());
        assertTrue(pass.owns(blossom, address(r)));
        assertEq(pass.edition(blossom).sold, 1);
    }

    function test_withdrawSendsEverythingToTheTreasury() public {
        vm.prank(alice);
        pass.buy{value: 0.1 ether}(blossom, alice, 0.1 ether);
        vm.prank(bob);
        pass.buy{value: 0.1 ether}(blossom, bob, 0.1 ether);
        vm.prank(alice);
        pass.withdraw();
        assertEq(treasury.balance, 0.2 ether);
        assertEq(address(pass).balance, 0);
        assertEq(pass.withdrawn(), 0.2 ether);
        vm.expectRevert(SeasonPass.NothingOwed.selector);
        pass.withdraw();
    }

    function test_aTreasuryThatRefusesKeepsTheIncomeHere() public {
        vm.prank(alice);
        pass.buy{value: 0.1 ether}(blossom, alice, 0.1 ether);
        Refuser r = new Refuser();
        vm.prank(owner);
        pass.setTreasury(address(r));
        vm.expectRevert(SeasonPass.TransferFailed.selector);
        pass.withdraw();
        assertEq(address(pass).balance, 0.1 ether);
        vm.prank(owner);
        pass.setTreasury(treasury);
        pass.withdraw();
        assertEq(treasury.balance, 0.1 ether);
    }

    function test_onlyTheOwnerSetsTerms() public {
        vm.startPrank(alice);
        vm.expectRevert();
        pass.setPrice(blossom, 0.2 ether);
        vm.expectRevert();
        pass.setTreasury(alice);
        vm.expectRevert();
        pass.addEdition(2, 0.1 ether, blossomItems);
        vm.stopPrank();
    }

    function test_editionTermsAreChecked() public {
        vm.startPrank(owner);
        vm.expectRevert(SeasonPass.BadTerms.selector);
        pass.addEdition(4, 0.1 ether, blossomItems);
        vm.expectRevert(SeasonPass.BadTerms.selector);
        pass.addEdition(2, 0.0001 ether, blossomItems);
        vm.expectRevert(SeasonPass.BadTerms.selector);
        pass.addEdition(2, 11 ether, blossomItems);
        vm.expectRevert(abi.encodeWithSelector(SeasonPass.SeasonTaken.selector, blossom));
        pass.addEdition(0, 0.1 ether, blossomItems);
        // an outfit a player drew is not an item kind
        uint256[5] memory notItems = blossomItems;
        vm.stopPrank();
        vm.prank(alice);
        uint256 drawn = market.create(_pixels(), "drawn", 0, 10, 0);
        notItems[2] = drawn;
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(SeasonPass.NotAnItem.selector, drawn));
        pass.addEdition(2, 0.1 ether, notItems);
        vm.startPrank(owner);
        vm.expectRevert(SeasonPass.BadTerms.selector);
        pass.setPrice(blossom, 0);
        vm.expectRevert(SeasonPass.NoEdition.selector);
        pass.setPrice(42, 0.1 ether);
        vm.expectRevert(SeasonPass.BadTerms.selector);
        pass.setTreasury(address(0));
        vm.stopPrank();
    }

    function test_aMinterGrantRunningOutRefusesTheWholePurchase() public {
        vm.prank(owner);
        market.setMinter(blossomItems[4], address(pass), 1);
        vm.prank(alice);
        pass.buy{value: 0.1 ether}(blossom, alice, 0.1 ether);
        vm.prank(bob);
        vm.expectRevert();
        pass.buy{value: 0.1 ether}(blossom, bob, 0.1 ether);
        assertFalse(pass.owns(blossom, bob));
        assertEq(market.balanceOf(bob, blossomItems[0]), 0);
        assertEq(pass.received(), 0.1 ether);
    }

    function test_passesOfReadsEveryEditionAtOnce() public {
        vm.prank(alice);
        pass.buy{value: 0.1 ether}(blossom, alice, 0.1 ether);
        bool[] memory has = pass.passesOf(alice);
        assertEq(has.length, 2);
        assertTrue(has[0]);
        assertFalse(has[1]);
        assertEq(pass.editions(), 2);
    }

    function testFuzz_onlyTheEditionsOwnSeasonSells(uint64 at, uint96 seed) public {
        at = uint64(bound(at, START, START + 4 * 365 days));
        vm.warp(at);
        uint256 e = seed % 2 == 0 ? blossom : lantern;
        uint8 want = pass.edition(e).season;
        uint8 now_ = pass.seasonNow();
        assertEq(now_, uint8(((at - START) / SEASON) % 4));
        vm.prank(alice);
        if (now_ == want) {
            pass.buy{value: 0.1 ether}(e, alice, 0.1 ether);
            assertTrue(pass.owns(e, alice));
        } else {
            vm.expectRevert(abi.encodeWithSelector(SeasonPass.NotInSeason.selector, want, now_));
            pass.buy{value: 0.1 ether}(e, alice, 0.1 ether);
        }
    }

    function testFuzz_seasonAtMatchesTheGamesFormula(uint256 at) public view {
        at = bound(at, START, START + 50 * 365 days);
        assertEq(pass.seasonAt(at), uint8(((at - START) / SEASON) % 4));
    }

    /// A player's outfit, as OutfitMarketV2's own tests draw one (a red cap).
    function _pixels() internal pure returns (bytes memory) {
        return hex"00030202ff0000ffff00a50a";
    }
}

/// Random purchases, gifts, price changes and withdrawals; the books always balance.
contract PassHandler is Test {
    SeasonPass pass;
    uint256[] eds;
    address[] people;
    uint64 start;
    /// purchases that went through and withdrawals made, so the run is known to reach both
    uint256 public bought;
    uint256 public withdrawals;

    constructor(SeasonPass pass_, uint256[] memory eds_, uint64 start_) {
        pass = pass_;
        eds = eds_;
        start = start_;
        for (uint256 i; i < 6; ++i) people.push(makeAddr(string.concat("person", vm.toString(i))));
    }

    function buy(uint256 who, uint256 to, uint256 ed, uint256 day) external {
        vm.warp(start + bound(day, 0, 3 * 112) * 1 days);
        address buyer = people[who % people.length];
        address rec = people[to % people.length];
        uint256 e = eds[ed % eds.length];
        uint96 p = pass.edition(e).price;
        vm.deal(buyer, p);
        if (pass.owns(e, rec) || pass.seasonNow() != pass.edition(e).season) return;
        vm.prank(buyer);
        pass.buy{value: p}(e, rec, p);
        bought += 1;
    }

    function withdraw() external {
        if (address(pass).balance == 0) return;
        pass.withdraw();
        withdrawals += 1;
    }
}

contract SeasonPassInvariantTest is StdInvariant, SeasonPassBase {
    PassHandler handler;

    function setUp() public override {
        super.setUp();
        uint256[] memory eds = new uint256[](2);
        eds[0] = blossom;
        eds[1] = lantern;
        handler = new PassHandler(pass, eds, START);
        targetContract(address(handler));
    }

    /// Five items made for every pass sold, and none otherwise.
    function invariant_itemsMintedAreFivePerPass() public view {
        for (uint256 i; i < 5; ++i) {
            assertEq(market.design(blossomItems[i]).minted, pass.edition(blossom).sold);
            assertEq(market.design(lanternItems[i]).minted, pass.edition(lantern).sold);
        }
    }

    /// The random runs really buy passes and withdraw, rather than passing on empty books.
    function afterInvariant() external view {
        assertGt(handler.bought(), 0);
        assertGt(handler.withdrawals(), 0);
    }

    /// Everything taken in is either here or with the treasury.
    function invariant_theBooksBalance() public view {
        assertEq(address(pass).balance, pass.received() - pass.withdrawn());
        assertEq(treasury.balance, pass.withdrawn());
        assertEq(pass.received(), (pass.edition(blossom).sold + pass.edition(lantern).sold) * 0.1 ether);
    }
}
