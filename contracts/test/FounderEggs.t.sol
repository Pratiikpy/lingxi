// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC721Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {FounderEggs, IFounderEggArt} from "../src/FounderEggs.sol";
import {FounderLook} from "../src/FounderLook.sol";
import {PetRegistry} from "../src/PetRegistry.sol";
import {PetLookBase, LookText} from "./PetLook.t.sol";
import {MockNFT} from "./HolderGift.t.sol";

/// A buyer or hatcher whose contract calls back into the sale while an egg or a pet is being handed to it.
contract Reenterer {
    FounderEggs immutable eggs;
    uint256 public mode; // 1 buy again, 2 crown, 3 withdraw, 4 gift
    bytes public caught;

    constructor(FounderEggs eggs_) {
        eggs = eggs_;
    }

    function setMode(uint256 m) external {
        mode = m;
    }

    function buy(uint256 q) external payable {
        eggs.buy{value: msg.value}(q, eggs.price());
    }

    function hatch(uint256 eggId, address proc) external {
        eggs.hatch(eggId, 0, proc, 1, 0);
    }

    function onERC721Received(address, address, uint256 id, bytes calldata) external returns (bytes4) {
        if (mode == 1) {
            uint256 p = eggs.price();
            eggs.buy{value: p}(1, p);
        } else if (mode == 2) {
            eggs.crown(1, id);
        } else if (mode == 3) {
            eggs.withdraw();
        } else if (mode == 4) {
            eggs.gift(address(this), 1);
        }
        return this.onERC721Received.selector;
    }

    receive() external payable {}
}

/// A treasury that refuses OKB.
contract Refuser {}

/// The sale against a real PetRegistry and PetLook on a mock TapeOut, with mock Test1 and Rig collections and a
/// four-entry snapshot built like HolderGift's.
abstract contract FounderBase is PetLookBase {
    FounderEggs eggs;
    FounderLook flook;
    MockNFT test1;
    MockNFT rig;
    address treasury = makeAddr("treasury");
    address dave = makeAddr("dave"); // in the snapshot with exactly the BEM minimum
    address erin = makeAddr("erin"); // in the snapshot with too little of both
    bytes32[4] leaves;
    bytes32 root;

    uint256 constant PRICE = 0.1 ether;
    uint256 constant SUPPLY = 419;
    uint256 constant RESERVE = 19;
    uint256 constant PER_WALLET = 2;
    uint256 constant BEM_MIN = 0.1e8;
    uint256 constant FAB_MIN = 10e8;
    uint64 opensAt;
    uint64 holderEndsAt;
    uint64 closesAt;

    function _leaf(address who, uint256 b, uint256 f) internal pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(who, b, f))));
    }

    function _pair(bytes32 a, bytes32 b) internal pure returns (bytes32) {
        return a < b ? keccak256(abi.encode(a, b)) : keccak256(abi.encode(b, a));
    }

    /// The proof for leaf i of the four-leaf tree.
    function _proof(uint256 i) internal view returns (bytes32[] memory p) {
        p = new bytes32[](2);
        p[0] = leaves[i ^ 1];
        p[1] = i < 2 ? _pair(leaves[2], leaves[3]) : _pair(leaves[0], leaves[1]);
    }

    function setUp() public virtual override {
        super.setUp();
        vm.warp(1_800_000_000);
        test1 = new MockNFT("TCT1");
        rig = new MockNFT("RIG");
        // alice 0.5 BEM, bob 20 FAB, dave exactly the BEM minimum, erin too little of both
        leaves = [_leaf(alice, 0.5e8, 0), _leaf(bob, 0, 20e8), _leaf(dave, BEM_MIN, 0), _leaf(erin, 0.09e8, 9e8)];
        root = _pair(_pair(leaves[0], leaves[1]), _pair(leaves[2], leaves[3]));
        opensAt = uint64(block.timestamp + 1 days);
        holderEndsAt = opensAt + 1 days;
        closesAt = opensAt + 14 days;
        eggs = _deploy(SUPPLY, RESERVE, PER_WALLET);
        flook = new FounderLook(look, reg, eggs, owner);
    }

    function _holders() internal view returns (FounderEggs.HolderTerms memory) {
        return FounderEggs.HolderTerms(address(test1), address(rig), root, BEM_MIN, FAB_MIN);
    }

    function _deploy(uint256 supply, uint256 reserve, uint256 perWallet) internal returns (FounderEggs) {
        return new FounderEggs(reg, owner, treasury, supply, reserve, perWallet, PRICE, opensAt, holderEndsAt, closesAt, _holders());
    }

    function _buy(address who, uint256 q) internal {
        vm.deal(who, who.balance + PRICE * q);
        vm.prank(who);
        eggs.buy{value: PRICE * q}(q, PRICE);
    }

    function _toPublic() internal {
        vm.warp(holderEndsAt);
    }
}

contract FounderEggsTest is FounderBase {
    using LookText for bytes;

    event Bought(address indexed buyer, uint256 firstEgg, uint256 quantity, uint256 paid, uint8 way);
    event Gifted(address indexed to, uint256 firstEgg, uint256 quantity);
    event Founded(uint256 indexed eggId, uint256 indexed petId, address indexed owner, bool hatched);
    event Withdrawn(address indexed to, uint256 amount);

    /* ── setup ─────────────────────────────────────────────────────────── */

    function test_theTermsAreStoredAsGiven() public view {
        assertEq(eggs.name(), "Lingxi Founder Egg");
        assertEq(eggs.symbol(), "LXEGG");
        assertEq(address(eggs.registry()), address(reg));
        assertEq(eggs.owner(), owner);
        assertEq(eggs.treasury(), treasury);
        assertEq(eggs.supply(), SUPPLY);
        assertEq(eggs.reserve(), RESERVE);
        assertEq(eggs.perWallet(), PER_WALLET);
        assertEq(eggs.price(), PRICE);
        assertEq(eggs.opens(), opensAt);
        assertEq(eggs.holderEnds(), holderEndsAt);
        assertEq(eggs.closes(), closesAt);
        assertEq(eggs.test1(), address(test1));
        assertEq(eggs.rig(), address(rig));
        assertEq(eggs.snapshotRoot(), root);
        assertEq(eggs.bemMin(), BEM_MIN);
        assertEq(eggs.fabMin(), FAB_MIN);
    }

    /// The grouped holder terms are the same constructor bytes as the five values written out flat.
    function test_holderTermsEncodeLikeFlatArguments() public view {
        FounderEggs.HolderTerms memory h = _holders();
        assertEq(abi.encode(h), abi.encode(h.test1, h.rig, h.snapshotRoot, h.bemMin, h.fabMin));
    }

    function test_badSetupsAreRefused() public {
        FounderEggs.HolderTerms memory h = _holders();
        uint64 o = opensAt;
        vm.expectRevert(FounderEggs.BadSetup.selector);
        new FounderEggs(PetRegistry(address(0)), owner, treasury, 10, 1, 2, PRICE, o, o + 1, o + 2, h);
        vm.expectRevert(FounderEggs.BadSetup.selector);
        new FounderEggs(reg, owner, address(0), 10, 1, 2, PRICE, o, o + 1, o + 2, h);
        vm.expectRevert(FounderEggs.BadSetup.selector);
        new FounderEggs(reg, owner, treasury, 0, 0, 2, PRICE, o, o + 1, o + 2, h);
        vm.expectRevert(FounderEggs.BadSetup.selector);
        new FounderEggs(reg, owner, treasury, 10, 11, 2, PRICE, o, o + 1, o + 2, h);
        vm.expectRevert(FounderEggs.BadSetup.selector);
        new FounderEggs(reg, owner, treasury, 10, 1, 0, PRICE, o, o + 1, o + 2, h);
        vm.expectRevert(FounderEggs.BadSetup.selector);
        new FounderEggs(reg, owner, treasury, 10, 1, 2, 0.001 ether - 1, o, o + 1, o + 2, h);
        vm.expectRevert(FounderEggs.BadSetup.selector);
        new FounderEggs(reg, owner, treasury, 10, 1, 2, 10 ether + 1, o, o + 1, o + 2, h);
        vm.expectRevert(FounderEggs.BadSetup.selector);
        new FounderEggs(reg, owner, treasury, 10, 1, 2, PRICE, o + 2, o + 1, o + 3, h); // holders end before opening
        vm.expectRevert(FounderEggs.BadSetup.selector);
        new FounderEggs(reg, owner, treasury, 10, 1, 2, PRICE, o, o + 3, o + 2, h); // closes before holders end
        vm.expectRevert(FounderEggs.BadSetup.selector);
        new FounderEggs(reg, owner, treasury, 10, 1, 2, PRICE, o, o, o, h); // never open
        for (uint256 i; i < 5; ++i) {
            // a fresh copy each time: memory structs are references
            FounderEggs.HolderTerms memory bad = _holders();
            if (i == 0) bad.test1 = address(0);
            if (i == 1) bad.rig = address(0);
            if (i == 2) bad.snapshotRoot = bytes32(0);
            if (i == 3) bad.bemMin = 0;
            if (i == 4) bad.fabMin = 0;
            vm.expectRevert(FounderEggs.BadSetup.selector);
            new FounderEggs(reg, owner, treasury, 10, 1, 2, PRICE, o, o + 1, o + 2, bad);
        }
        // the edges: price at both bounds, no reserve, no holders' window, all reserved
        new FounderEggs(reg, owner, treasury, 10, 0, 2, 0.001 ether, o, o, o + 1, h);
        new FounderEggs(reg, owner, treasury, 10, 10, 2, 10 ether, o, o + 1, o + 1, h);
    }

    /* ── buying in the open window ─────────────────────────────────────── */

    function test_buyingOneEggChargesThePriceShownAndNumbersIt() public {
        _toPublic();
        vm.deal(carol, 1 ether);
        vm.expectEmit(address(eggs));
        emit Bought(carol, 1, 1, PRICE, 0);
        vm.prank(carol);
        eggs.buy{value: PRICE}(1, PRICE);
        assertEq(eggs.ownerOf(1), carol);
        assertEq(eggs.balanceOf(carol), 1);
        assertEq(eggs.boughtBy(carol), 1);
        assertEq(eggs.sold(), 1);
        assertEq(eggs.received(), PRICE);
        assertEq(address(eggs).balance, PRICE);
        assertEq(carol.balance, 1 ether - PRICE);
        assertEq(eggs.saleState().left, SUPPLY - RESERVE - 1);
    }

    function test_twoEggsInOneCallAreNumberedInOrder() public {
        _toPublic();
        _buy(alice, 1);
        _buy(bob, 2);
        assertEq(eggs.ownerOf(1), alice);
        assertEq(eggs.ownerOf(2), bob);
        assertEq(eggs.ownerOf(3), bob);
        assertEq(eggs.sold(), 3);
        assertEq(address(eggs).balance, 3 * PRICE);
    }

    function test_aThirdEggForOneWalletIsRefused() public {
        _toPublic();
        _buy(carol, 2);
        vm.deal(carol, PRICE);
        vm.prank(carol);
        vm.expectRevert(FounderEggs.WalletFull.selector);
        eggs.buy{value: PRICE}(1, PRICE);
        // passing the eggs on does not make room: the cap counts eggs bought, not eggs held
        vm.startPrank(carol);
        eggs.transferFrom(carol, bob, 1);
        eggs.transferFrom(carol, bob, 2);
        vm.expectRevert(FounderEggs.WalletFull.selector);
        eggs.buy{value: PRICE}(1, PRICE);
        vm.stopPrank();
        // and three at once is refused outright
        vm.deal(dave, 3 * PRICE);
        vm.prank(dave);
        vm.expectRevert(FounderEggs.WalletFull.selector);
        eggs.buy{value: 3 * PRICE}(3, PRICE);
    }

    function test_buyingIsRefusedBeforeTheOpenWindowAndAfterClosing() public {
        vm.deal(carol, 1 ether);
        vm.startPrank(carol);
        vm.expectRevert(FounderEggs.NotOpen.selector);
        eggs.buy{value: PRICE}(1, PRICE); // before anything opens
        vm.warp(opensAt);
        vm.expectRevert(FounderEggs.NotOpen.selector);
        eggs.buy{value: PRICE}(1, PRICE); // the holders' day
        vm.warp(holderEndsAt - 1);
        vm.expectRevert(FounderEggs.NotOpen.selector);
        eggs.buy{value: PRICE}(1, PRICE);
        vm.warp(holderEndsAt);
        eggs.buy{value: PRICE}(1, PRICE); // the first second of the open sale
        vm.warp(closesAt - 1);
        eggs.buy{value: PRICE}(1, PRICE); // the last second
        vm.warp(closesAt);
        vm.expectRevert(FounderEggs.NotOpen.selector);
        eggs.buy{value: PRICE}(1, PRICE);
        vm.stopPrank();
        assertEq(eggs.sold(), 2);
    }

    function test_aPriceChangedInFlightIsRefusedNotCharged() public {
        _toPublic();
        vm.prank(owner);
        eggs.setPrice(0.2 ether);
        vm.deal(carol, 1 ether);
        vm.prank(carol);
        vm.expectRevert(FounderEggs.PriceMoved.selector);
        eggs.buy{value: PRICE}(1, PRICE);
        vm.prank(carol);
        eggs.buy{value: 0.2 ether}(1, 0.2 ether);
        assertEq(eggs.received(), 0.2 ether);
    }

    function test_onlyTheExactPaymentIsAccepted() public {
        _toPublic();
        vm.deal(carol, 1 ether);
        vm.startPrank(carol);
        vm.expectRevert(FounderEggs.WrongPayment.selector);
        eggs.buy{value: PRICE - 1}(1, PRICE);
        vm.expectRevert(FounderEggs.WrongPayment.selector);
        eggs.buy{value: PRICE + 1}(1, PRICE);
        vm.expectRevert(FounderEggs.WrongPayment.selector);
        eggs.buy{value: PRICE}(2, PRICE);
        vm.expectRevert(FounderEggs.WrongPayment.selector);
        eggs.buy(1, PRICE);
        vm.stopPrank();
        assertEq(carol.balance, 1 ether);
    }

    function test_zeroEggsIsRefused() public {
        _toPublic();
        vm.prank(carol);
        vm.expectRevert(FounderEggs.BadTerms.selector);
        eggs.buy(0, PRICE);
    }

    function test_theSaleStopsAtSupplyLessReserve() public {
        eggs = _deploy(5, 2, 2);
        _toPublic();
        _buy(alice, 2);
        _buy(bob, 1);
        vm.deal(carol, 1 ether);
        vm.prank(carol);
        vm.expectRevert(FounderEggs.SoldOut.selector);
        eggs.buy{value: PRICE}(1, PRICE);
        assertEq(eggs.saleState().left, 0);
        // the reserve is still there to give
        vm.prank(owner);
        eggs.gift(carol, 2);
        assertEq(eggs.ownerOf(4), carol);
        assertEq(eggs.ownerOf(5), carol);
        vm.prank(owner);
        vm.expectRevert(FounderEggs.ReserveSpent.selector);
        eggs.gift(carol, 1);
    }

    function test_aRunThatWouldPassTheLastEggIsRefusedWhole() public {
        eggs = _deploy(4, 1, 2);
        _toPublic();
        _buy(alice, 2);
        vm.deal(bob, 1 ether);
        vm.prank(bob);
        vm.expectRevert(FounderEggs.SoldOut.selector);
        eggs.buy{value: 2 * PRICE}(2, PRICE);
        _buy(bob, 1);
        assertEq(eggs.sold(), 3);
    }

    /* ── buying as a holder ────────────────────────────────────────────── */

    function test_aTest1HolderBuysOnTheHoldersDay() public {
        test1.mint(carol, 7);
        vm.warp(opensAt);
        vm.deal(carol, 1 ether);
        vm.expectEmit(address(eggs));
        emit Bought(carol, 1, 2, 2 * PRICE, 1);
        vm.prank(carol);
        eggs.buyAsHolderWithNft{value: 2 * PRICE}(address(test1), 7, 2, PRICE);
        assertEq(eggs.balanceOf(carol), 2);
        assertEq(eggs.nftBuyer(address(test1), 7), carol);
    }

    function test_aRigHolderBuysAndMayComeBackWithTheSameRig() public {
        rig.mint(carol, 3);
        vm.warp(opensAt);
        vm.deal(carol, 1 ether);
        vm.startPrank(carol);
        eggs.buyAsHolderWithNft{value: PRICE}(address(rig), 3, 1, PRICE);
        eggs.buyAsHolderWithNft{value: PRICE}(address(rig), 3, 1, PRICE);
        vm.expectRevert(FounderEggs.WalletFull.selector);
        eggs.buyAsHolderWithNft{value: PRICE}(address(rig), 3, 1, PRICE);
        vm.stopPrank();
    }

    function test_oneHolderNftCannotServeTwoWallets() public {
        test1.mint(carol, 7);
        vm.warp(opensAt);
        vm.deal(carol, 1 ether);
        vm.prank(carol);
        eggs.buyAsHolderWithNft{value: PRICE}(address(test1), 7, 1, PRICE);
        vm.prank(carol);
        test1.transferFrom(carol, bob, 7);
        vm.deal(bob, 1 ether);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(FounderEggs.TokenTied.selector, carol));
        eggs.buyAsHolderWithNft{value: PRICE}(address(test1), 7, 1, PRICE);
        // the same number in the other collection is another token
        rig.mint(bob, 7);
        vm.prank(bob);
        eggs.buyAsHolderWithNft{value: PRICE}(address(rig), 7, 1, PRICE);
    }

    function test_holderNftRefusals() public {
        test1.mint(carol, 7);
        vm.deal(carol, 1 ether);
        vm.deal(bob, 1 ether);
        vm.prank(carol);
        vm.expectRevert(FounderEggs.NotOpen.selector);
        eggs.buyAsHolderWithNft{value: PRICE}(address(test1), 7, 1, PRICE);
        vm.warp(opensAt);
        MockNFT other = new MockNFT("X");
        other.mint(carol, 7);
        vm.prank(carol);
        vm.expectRevert(FounderEggs.UnknownCollection.selector);
        eggs.buyAsHolderWithNft{value: PRICE}(address(other), 7, 1, PRICE);
        vm.prank(bob);
        vm.expectRevert(FounderEggs.NotHolder.selector);
        eggs.buyAsHolderWithNft{value: PRICE}(address(test1), 7, 1, PRICE);
        // a token that does not exist reverts in the collection itself
        vm.prank(carol);
        vm.expectRevert();
        eggs.buyAsHolderWithNft{value: PRICE}(address(test1), 8, 1, PRICE);
        // a failed purchase does not tie the token
        assertEq(eggs.nftBuyer(address(test1), 7), address(0));
        vm.prank(carol);
        vm.expectRevert(FounderEggs.WrongPayment.selector);
        eggs.buyAsHolderWithNft{value: 1}(address(test1), 7, 1, PRICE);
        assertEq(eggs.nftBuyer(address(test1), 7), address(0));
        vm.warp(closesAt);
        vm.prank(carol);
        vm.expectRevert(FounderEggs.NotOpen.selector);
        eggs.buyAsHolderWithNft{value: PRICE}(address(test1), 7, 1, PRICE);
    }

    function test_snapshotHoldersBuyWithTheirProofs() public {
        vm.warp(opensAt);
        vm.deal(alice, 1 ether);
        vm.deal(bob, 1 ether);
        vm.deal(dave, 1 ether);
        vm.prank(alice);
        eggs.buyAsHolderWithSnapshot{value: PRICE}(0.5e8, 0, _proof(0), 1, PRICE);
        vm.prank(bob);
        eggs.buyAsHolderWithSnapshot{value: 2 * PRICE}(0, 20e8, _proof(1), 2, PRICE);
        vm.prank(dave);
        eggs.buyAsHolderWithSnapshot{value: PRICE}(BEM_MIN, 0, _proof(2), 1, PRICE);
        assertEq(eggs.sold(), 4);
        // a snapshot holder may still buy in the open sale, within the same cap
        _toPublic();
        vm.prank(alice);
        eggs.buy{value: PRICE}(1, PRICE);
        vm.prank(alice);
        vm.expectRevert(FounderEggs.WalletFull.selector);
        eggs.buyAsHolderWithSnapshot{value: PRICE}(0.5e8, 0, _proof(0), 1, PRICE);
    }

    function test_snapshotRefusals() public {
        vm.deal(alice, 1 ether);
        vm.deal(carol, 1 ether);
        vm.deal(erin, 1 ether);
        vm.prank(alice);
        vm.expectRevert(FounderEggs.NotOpen.selector);
        eggs.buyAsHolderWithSnapshot{value: PRICE}(0.5e8, 0, _proof(0), 1, PRICE);
        vm.warp(opensAt);
        // a different balance than the snapshot's
        vm.prank(alice);
        vm.expectRevert(FounderEggs.NotHolder.selector);
        eggs.buyAsHolderWithSnapshot{value: PRICE}(5e8, 0, _proof(0), 1, PRICE);
        // someone else's entry
        vm.prank(carol);
        vm.expectRevert(FounderEggs.NotHolder.selector);
        eggs.buyAsHolderWithSnapshot{value: PRICE}(0.5e8, 0, _proof(0), 1, PRICE);
        // in the snapshot, under both minimums
        vm.prank(erin);
        vm.expectRevert(FounderEggs.NotHolder.selector);
        eggs.buyAsHolderWithSnapshot{value: PRICE}(0.09e8, 9e8, _proof(3), 1, PRICE);
        // an inner node passed as a leaf, with a one-step proof
        bytes32[] memory p = new bytes32[](1);
        p[0] = _pair(leaves[2], leaves[3]);
        vm.prank(alice);
        vm.expectRevert(FounderEggs.NotHolder.selector);
        eggs.buyAsHolderWithSnapshot{value: PRICE}(0.5e8, 0, p, 1, PRICE);
        vm.warp(closesAt);
        vm.prank(alice);
        vm.expectRevert(FounderEggs.NotOpen.selector);
        eggs.buyAsHolderWithSnapshot{value: PRICE}(0.5e8, 0, _proof(0), 1, PRICE);
    }

    /* ── the reserve ───────────────────────────────────────────────────── */

    function test_theOwnerGivesReservedEggsAtAnyTime() public {
        vm.expectEmit(address(eggs));
        emit Gifted(carol, 1, 3);
        vm.prank(owner);
        eggs.gift(carol, 3); // before the sale opens
        _toPublic();
        _buy(alice, 1);
        assertEq(eggs.ownerOf(4), alice); // numbering runs on across gifts and sales
        vm.warp(closesAt + 365 days);
        vm.prank(owner);
        eggs.gift(bob, RESERVE - 3); // long after it closes
        assertEq(eggs.gifted(), RESERVE);
        assertEq(eggs.sold(), 1);
        assertEq(eggs.ownerOf(4 + RESERVE - 3), bob);
        vm.prank(owner);
        vm.expectRevert(FounderEggs.ReserveSpent.selector);
        eggs.gift(bob, 1);
    }

    function test_giftRefusals() public {
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, carol));
        eggs.gift(carol, 1);
        vm.startPrank(owner);
        vm.expectRevert(FounderEggs.BadTerms.selector);
        eggs.gift(carol, 0);
        vm.expectRevert(FounderEggs.BadTerms.selector);
        eggs.gift(address(0), 1);
        vm.expectRevert(FounderEggs.ReserveSpent.selector);
        eggs.gift(carol, RESERVE + 1);
        vm.stopPrank();
    }

    /// The owner buys like anyone else: the reserve does not open the sale's eggs to them.
    function test_theOwnerCannotMintPastTheLimits() public {
        eggs = _deploy(4, 1, 10);
        vm.prank(owner);
        eggs.gift(owner, 1);
        _toPublic();
        _buy(owner, 3);
        vm.deal(owner, 1 ether);
        vm.startPrank(owner);
        vm.expectRevert(FounderEggs.SoldOut.selector);
        eggs.buy{value: PRICE}(1, PRICE);
        vm.expectRevert(FounderEggs.ReserveSpent.selector);
        eggs.gift(owner, 1);
        vm.stopPrank();
        assertEq(eggs.sold() + eggs.gifted(), 4);
    }

    /* ── hatching ──────────────────────────────────────────────────────── */

    function test_hatchingBurnsTheEggAndNumbersTheNewPet() public {
        _toPublic();
        _buy(carol, 2);
        uint256 expected = reg.nextPetId();
        vm.expectEmit(address(eggs));
        emit Founded(2, expected, carol, true);
        vm.prank(carol);
        uint256 petId = eggs.hatch(2, 1, proc, uint64(BRAIN), 0x1234);
        assertEq(petId, expected);
        assertEq(reg.ownerOf(petId), carol);
        assertEq(reg.pet(petId).line, 1);
        assertEq(reg.pet(petId).state, 0x1234);
        assertEq(eggs.numberOf(petId), 2);
        assertEq(eggs.petOfEgg(2), petId);
        assertEq(eggs.used(), 1);
        assertEq(eggs.balanceOf(carol), 1);
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721NonexistentToken.selector, 2));
        eggs.ownerOf(2);
        // the burned egg cannot be used again
        vm.prank(carol);
        vm.expectRevert(FounderEggs.NotEggOwner.selector);
        eggs.hatch(2, 1, proc, uint64(BRAIN), 0);
    }

    function test_onlyTheEggsOwnerHatches() public {
        _toPublic();
        _buy(carol, 1);
        vm.prank(bob);
        vm.expectRevert(FounderEggs.NotEggOwner.selector);
        eggs.hatch(1, 0, proc, uint64(BRAIN), 0);
        // an operator the owner approved still cannot spend the egg
        vm.prank(carol);
        eggs.setApprovalForAll(bob, true);
        vm.prank(bob);
        vm.expectRevert(FounderEggs.NotEggOwner.selector);
        eggs.hatch(1, 0, proc, uint64(BRAIN), 0);
        // an egg never minted has no owner
        vm.prank(carol);
        vm.expectRevert(FounderEggs.NotEggOwner.selector);
        eggs.hatch(99, 0, proc, uint64(BRAIN), 0);
    }

    function test_aHatchTheRegistryRefusesLeavesTheEggUnspent() public {
        _toPublic();
        _buy(carol, 1);
        vm.prank(carol);
        vm.expectRevert(PetRegistry.NotStarter.selector);
        eggs.hatch(1, 0, proc, 2, 0); // not an approved starter brain
        assertEq(eggs.ownerOf(1), carol);
        assertEq(eggs.used(), 0);
    }

    /* ── crowning ──────────────────────────────────────────────────────── */

    function test_crowningNumbersAPetTheCallerKeeps() public {
        uint256 pet = _hatch(carol, 0);
        _toPublic();
        _buy(carol, 1);
        vm.expectEmit(address(eggs));
        emit Founded(1, pet, carol, false);
        vm.prank(carol);
        eggs.crown(1, pet);
        assertEq(eggs.numberOf(pet), 1);
        assertEq(eggs.petOfEgg(1), pet);
        assertEq(eggs.used(), 1);
        assertEq(eggs.balanceOf(carol), 0);
        assertEq(reg.ownerOf(pet), carol); // the pet never moves
    }

    function test_crowningNeedsTheCallerToOwnBoth() public {
        uint256 carols = _hatch(carol, 0);
        uint256 bobs = _hatch(bob, 0);
        _toPublic();
        _buy(carol, 1);
        _buy(bob, 1);
        // carol's egg on bob's pet
        vm.prank(carol);
        vm.expectRevert(FounderEggs.NotPetOwner.selector);
        eggs.crown(1, bobs);
        // bob's egg, used by carol on her own pet
        vm.prank(carol);
        vm.expectRevert(FounderEggs.NotEggOwner.selector);
        eggs.crown(2, carols);
        // an operator for both the egg and the pet is still not the owner
        vm.startPrank(carol);
        eggs.setApprovalForAll(alice, true);
        reg.setApprovalForAll(alice, true);
        vm.stopPrank();
        vm.prank(alice);
        vm.expectRevert(FounderEggs.NotEggOwner.selector);
        eggs.crown(1, carols);
        // a pet that does not exist
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721NonexistentToken.selector, 999));
        eggs.crown(1, 999);
    }

    function test_aPetTakesOnlyOneNumber() public {
        uint256 pet = _hatch(carol, 0);
        _toPublic();
        _buy(carol, 2);
        vm.prank(carol);
        eggs.crown(1, pet);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(FounderEggs.AlreadyFounder.selector, 1));
        eggs.crown(2, pet);
        // a hatched founder cannot be crowned again either
        vm.prank(carol);
        uint256 hatched = eggs.hatch(2, 0, proc, uint64(BRAIN), 0);
        vm.prank(owner);
        eggs.gift(carol, 1);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(FounderEggs.AlreadyFounder.selector, 2));
        eggs.crown(3, hatched);
        assertEq(eggs.ownerOf(3), carol);
    }

    function test_aFounderKeepsItsNumberWhenItChangesHands() public {
        uint256 pet = _hatch(carol, 0);
        _toPublic();
        _buy(carol, 1);
        vm.prank(carol);
        eggs.crown(1, pet);
        vm.prank(carol);
        reg.transferFrom(carol, bob, pet);
        assertEq(eggs.numberOf(pet), 1);
        assertEq(eggs.petOfEgg(1), pet);
    }

    /* ── income ────────────────────────────────────────────────────────── */

    function test_anyoneSendsTheIncomeToTheTreasury() public {
        _toPublic();
        _buy(carol, 2);
        _buy(bob, 1);
        vm.expectEmit(address(eggs));
        emit Withdrawn(treasury, 3 * PRICE);
        vm.prank(makeAddr("stranger"));
        eggs.withdraw();
        assertEq(treasury.balance, 3 * PRICE);
        assertEq(address(eggs).balance, 0);
        assertEq(eggs.withdrawn(), 3 * PRICE);
        assertEq(eggs.received(), 3 * PRICE);
        vm.expectRevert(FounderEggs.NothingOwed.selector);
        eggs.withdraw();
    }

    function test_aTreasuryThatRefusesOkbKeepsTheIncomeHereUntilItIsMoved() public {
        _toPublic();
        _buy(carol, 1);
        address refuser = address(new Refuser());
        vm.prank(owner);
        eggs.setTreasury(refuser);
        vm.expectRevert(FounderEggs.TransferFailed.selector);
        eggs.withdraw();
        assertEq(address(eggs).balance, PRICE);
        assertEq(eggs.withdrawn(), 0);
        vm.prank(owner);
        eggs.setTreasury(treasury);
        eggs.withdraw();
        assertEq(treasury.balance, PRICE);
    }

    function test_okbForcedInIsSweptToTheTreasuryToo() public {
        _toPublic();
        _buy(carol, 1);
        // OKB can arrive without a purchase (a self-destructing contract, a block reward); set it directly
        vm.deal(address(eggs), address(eggs).balance + 1 ether);
        assertEq(address(eggs).balance, PRICE + 1 ether);
        eggs.withdraw();
        assertEq(treasury.balance, PRICE + 1 ether);
        assertEq(eggs.withdrawn(), PRICE + 1 ether);
    }

    function test_plainTransfersOfOkbAreRefused() public {
        vm.deal(carol, 1 ether);
        vm.prank(carol);
        (bool ok,) = address(eggs).call{value: 1}("");
        assertFalse(ok);
    }

    /* ── the owner's settings ──────────────────────────────────────────── */

    function test_priceBoundsAndTheClosingDate() public {
        vm.startPrank(owner);
        vm.expectRevert(FounderEggs.BadTerms.selector);
        eggs.setPrice(0.001 ether - 1);
        vm.expectRevert(FounderEggs.BadTerms.selector);
        eggs.setPrice(10 ether + 1);
        eggs.setPrice(0.001 ether);
        eggs.setPrice(10 ether);
        vm.warp(closesAt - 1);
        eggs.setPrice(PRICE);
        vm.warp(closesAt);
        vm.expectRevert(FounderEggs.SaleClosed.selector);
        eggs.setPrice(PRICE);
        vm.stopPrank();
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, carol));
        eggs.setPrice(PRICE);
    }

    function test_treasuryAndLookAreTheOwnersOnly() public {
        vm.startPrank(carol);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, carol));
        eggs.setTreasury(carol);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, carol));
        eggs.setLook(IFounderEggArt(address(flook)));
        vm.stopPrank();
        vm.prank(owner);
        vm.expectRevert(FounderEggs.BadTerms.selector);
        eggs.setTreasury(address(0));
    }

    function test_ownershipMovesInTwoSteps() public {
        vm.prank(owner);
        eggs.transferOwnership(carol);
        assertEq(eggs.owner(), owner);
        vm.prank(carol);
        eggs.acceptOwnership();
        assertEq(eggs.owner(), carol);
        vm.prank(carol);
        eggs.gift(carol, 1);
    }

    /* ── reading ───────────────────────────────────────────────────────── */

    function test_saleStateFollowsTheClock() public {
        assertEq(eggs.saleState().phase, eggs.BEFORE());
        vm.warp(opensAt);
        assertEq(eggs.saleState().phase, eggs.HOLDERS());
        vm.warp(holderEndsAt);
        assertEq(eggs.saleState().phase, eggs.OPEN());
        _buy(carol, 2);
        vm.prank(owner);
        eggs.gift(bob, 1);
        vm.prank(carol);
        eggs.hatch(1, 0, proc, uint64(BRAIN), 0);
        vm.warp(closesAt);
        FounderEggs.SaleState memory s = eggs.saleState();
        assertEq(s.phase, eggs.CLOSED());
        assertEq(s.price, PRICE);
        assertEq(s.supply, SUPPLY);
        assertEq(s.reserve, RESERVE);
        assertEq(s.perWallet, PER_WALLET);
        assertEq(s.sold, 2);
        assertEq(s.gifted, 1);
        assertEq(s.used, 1);
        assertEq(s.left, SUPPLY - RESERVE - 2);
        assertEq(s.opens, opensAt);
        assertEq(s.holderEnds, holderEndsAt);
        assertEq(s.closes, closesAt);
    }

    function test_numbersOfManyPetsInOneCall() public {
        uint256 a = _hatch(carol, 0);
        uint256 b = _hatch(carol, 0);
        _toPublic();
        _buy(carol, 1);
        vm.prank(carol);
        eggs.crown(1, b);
        uint256[] memory ids = new uint256[](3);
        ids[0] = a;
        ids[1] = b;
        ids[2] = 12345;
        uint256[] memory n = eggs.numbersOf(ids);
        assertEq(n.length, 3);
        assertEq(n[0], 0);
        assertEq(n[1], 1);
        assertEq(n[2], 0);
    }

    function test_anEggsMetadataIsPlainJsonUntilALookIsSet() public {
        _toPublic();
        _buy(carol, 1);
        string memory json = string(LookText.decode64(string(bytes(eggs.tokenURI(1)).after_("data:application/json;base64,"))));
        assertEq(vm.parseJsonString(json, ".name"), "Lingxi Founder Egg #1");
        assertEq(vm.parseJsonString(json, ".attributes[0].trait_type"), "Founder");
        assertEq(vm.parseJsonUint(json, ".attributes[0].value"), 1);
        vm.prank(owner);
        eggs.setLook(IFounderEggArt(address(flook)));
        assertEq(eggs.tokenURI(1), flook.eggURI(1));
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721NonexistentToken.selector, 2));
        eggs.tokenURI(2);
    }

    function test_supportsErc721() public view {
        assertTrue(eggs.supportsInterface(0x80ac58cd));
        assertTrue(eggs.supportsInterface(0x5b5e139f));
    }

    /* ── calling back in ───────────────────────────────────────────────── */

    function test_aBuyerContractCannotBuyAgainWhileItsEggIsHandedOver() public {
        Reenterer r = new Reenterer(eggs);
        _toPublic();
        vm.deal(address(r), 1 ether);
        r.setMode(1);
        vm.expectRevert(ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        r.buy{value: PRICE}(1);
        r.setMode(3);
        vm.expectRevert(ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        r.buy{value: PRICE}(1);
        r.setMode(0);
        r.buy{value: PRICE}(1);
        assertEq(eggs.ownerOf(1), address(r));
    }

    function test_aHatcherCannotCrownThePetWhileItIsHandedOver() public {
        Reenterer r = new Reenterer(eggs);
        _toPublic();
        vm.deal(address(r), 1 ether);
        r.buy{value: 2 * PRICE}(2);
        r.setMode(2);
        vm.expectRevert(ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        r.hatch(2, proc);
        assertEq(eggs.ownerOf(2), address(r));
        r.setMode(0);
        r.hatch(2, proc);
        assertEq(eggs.used(), 1);
    }

    function test_theOwnerCannotGiftFromInsideAHandOver() public {
        Reenterer r = new Reenterer(eggs);
        vm.prank(owner);
        eggs.transferOwnership(address(r));
        vm.prank(address(r));
        eggs.acceptOwnership();
        r.setMode(4);
        vm.prank(address(r));
        vm.expectRevert(ReentrancyGuard.ReentrancyGuardReentrantCall.selector);
        eggs.gift(address(r), 1);
    }

    /* ── fuzz ──────────────────────────────────────────────────────────── */

    function testFuzz_onlyTheExactPriceTimesQuantityBuys(uint256 q, uint256 value) public {
        q = bound(q, 0, 5);
        value = bound(value, 0, 10 ether);
        _toPublic();
        vm.deal(carol, 10 ether);
        bool ok = q >= 1 && q <= PER_WALLET && value == PRICE * q;
        vm.prank(carol);
        if (!ok) vm.expectRevert();
        eggs.buy{value: value}(q, PRICE);
        assertEq(eggs.sold(), ok ? q : 0);
        assertEq(address(eggs).balance, ok ? value : 0);
        assertEq(carol.balance, 10 ether - (ok ? value : 0));
    }

    function testFuzz_eachWayOpensOnlyInItsWindow(uint256 t) public {
        t = bound(t, block.timestamp, closesAt + 30 days);
        vm.warp(t);
        test1.mint(alice, 1);
        vm.deal(alice, 1 ether);
        vm.deal(carol, 1 ether);
        vm.deal(bob, 1 ether);
        bool holders = t >= opensAt && t < closesAt;
        bool everyone = t >= holderEndsAt && t < closesAt;
        vm.prank(alice);
        if (!holders) vm.expectRevert(FounderEggs.NotOpen.selector);
        eggs.buyAsHolderWithNft{value: PRICE}(address(test1), 1, 1, PRICE);
        vm.prank(bob);
        if (!holders) vm.expectRevert(FounderEggs.NotOpen.selector);
        eggs.buyAsHolderWithSnapshot{value: PRICE}(0, 20e8, _proof(1), 1, PRICE);
        vm.prank(carol);
        if (!everyone) vm.expectRevert(FounderEggs.NotOpen.selector);
        eggs.buy{value: PRICE}(1, PRICE);
        assertEq(eggs.sold(), (holders ? 2 : 0) + (everyone ? 1 : 0));
    }

    function testFuzz_setPriceStaysInBounds(uint256 p) public {
        bool ok = p >= 0.001 ether && p <= 10 ether;
        vm.prank(owner);
        if (!ok) vm.expectRevert(FounderEggs.BadTerms.selector);
        eggs.setPrice(p);
        assertEq(eggs.price(), ok ? p : PRICE);
    }

    function testFuzz_giftsNeverPassTheReserve(uint8[6] memory qs) public {
        uint256 total;
        for (uint256 i; i < qs.length; ++i) {
            uint256 q = bound(qs[i], 0, 25);
            bool ok = q != 0 && total + q <= RESERVE;
            vm.prank(owner);
            if (!ok) vm.expectRevert();
            eggs.gift(carol, q);
            if (ok) total += q;
        }
        assertEq(eggs.gifted(), total);
        assertEq(eggs.balanceOf(carol), total);
        assertLe(eggs.gifted(), RESERVE);
    }

    function testFuzz_anyPriceInBoundsChargesExactly(uint256 p, uint256 q) public {
        p = bound(p, 0.001 ether, 10 ether);
        q = bound(q, 1, PER_WALLET);
        vm.prank(owner);
        eggs.setPrice(p);
        _toPublic();
        vm.deal(carol, p * q);
        vm.prank(carol);
        eggs.buy{value: p * q}(q, p);
        assertEq(carol.balance, 0);
        assertEq(eggs.received(), p * q);
        eggs.withdraw();
        assertEq(treasury.balance, p * q);
    }
}
