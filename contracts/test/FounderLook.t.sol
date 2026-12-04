// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {FounderEggs, IFounderEggArt} from "../src/FounderEggs.sol";
import {FounderLook} from "../src/FounderLook.sol";
import {PetLook} from "../src/PetLook.sol";
import {PetRegistry} from "../src/PetRegistry.sol";
import {ITapeOutFactory} from "../src/interfaces/ITapeOut.sol";
import {LookText, MockTapeOutFactory} from "./PetLook.t.sol";
import {FounderBase} from "./FounderEggs.t.sol";

/// A picture contract whose drawing has no style block, to show FounderLook refuses rather than guesses.
contract StylelessLook {
    PetRegistry public immutable registry;

    constructor(PetRegistry r) {
        registry = r;
    }

    function lookOf(uint256) external pure returns (uint256, uint256, uint256, bool) {
        return (0, 1, 0, false);
    }

    function svgOf(uint256) external pure returns (string memory) {
        return '<svg xmlns="http://www.w3.org/2000/svg"><rect width="48" height="48"/></svg>';
    }

    function frame(uint256) external pure returns (bytes memory) {
        return "";
    }
}

/// Independent text helpers for building what FounderLook should return from what PetLook returns.
library Splice {
    function indexOf(bytes memory s, bytes memory needle, uint256 from) internal pure returns (uint256) {
        for (uint256 i = from; i + needle.length <= s.length; ++i) {
            bool hit = true;
            for (uint256 k; k < needle.length; ++k) {
                if (s[i + k] != needle[k]) {
                    hit = false;
                    break;
                }
            }
            if (hit) return i;
        }
        revert("needle not found");
    }

    function slice(bytes memory s, uint256 a, uint256 b) internal pure returns (bytes memory r) {
        r = new bytes(b - a);
        for (uint256 i; i < r.length; ++i) r[i] = s[a + i];
    }

    /// `svg` with everything between `<style>` and `</style>` replaced by `css`.
    function swapStyle(bytes memory svg, string memory css) internal pure returns (bytes memory) {
        uint256 open = indexOf(svg, "<style>", 0) + 7;
        uint256 close = indexOf(svg, "</style>", open);
        return bytes.concat(slice(svg, 0, open), bytes(css), slice(svg, close, svg.length));
    }

    /// The text between `<style>` and `</style>`.
    function styleOf(bytes memory svg) internal pure returns (bytes memory) {
        uint256 open = indexOf(svg, "<style>", 0) + 7;
        return slice(svg, open, indexOf(svg, "</style>", open));
    }

    /// `svg` with `extra` placed just before its closing `</svg>`.
    function beforeEnd(bytes memory svg, bytes memory extra) internal pure returns (bytes memory) {
        return bytes.concat(slice(svg, 0, svg.length - 6), extra, "</svg>");
    }
}

contract FounderLookTest is FounderBase {
    using LookText for bytes;
    using Splice for bytes;

    event PaletteSet(uint256 indexed id);
    event ArtFrozen();

    bytes[4] dawn;

    function setUp() public override {
        super.setUp();
        _installCompleteArt();
        for (uint256 id; id < 4; ++id) {
            dawn[id] = _palette(uint8(0xD0 + id));
            vm.prank(owner);
            flook.setPalette(id, dawn[id]);
        }
        vm.prank(owner);
        eggs.setLook(IFounderEggArt(address(flook)));
    }

    /// An egg from the reserve, used by `who` on their pet `pet`; returns the number.
    function _crown(address who, uint256 pet) internal returns (uint256 n) {
        n = eggs.sold() + eggs.gifted() + 1;
        vm.prank(owner);
        eggs.gift(who, 1);
        vm.prank(who);
        eggs.crown(n, pet);
    }

    function _json(string memory uri) internal pure returns (bytes memory) {
        return LookText.decode64(string(bytes(uri).after_("data:application/json;base64,")));
    }

    function _image(bytes memory json) internal pure returns (bytes memory) {
        string memory img = vm.parseJsonString(string(json), ".image");
        return LookText.decode64(string(bytes(img).after_("data:image/svg+xml;base64,")));
    }

    /// What a founder's metadata must be: PetLook's, with the founder picture as its image and the number last.
    function _expectedFounderJson(uint256 petId, uint256 n, bytes memory founderSvg) internal view returns (bytes memory) {
        bytes memory plain = _json(look.tokenURI(petId));
        bytes memory head = bytes('"image":"data:image/svg+xml;base64,');
        uint256 imgAt = plain.indexOf(head, 0) + head.length;
        uint256 imgEnd = plain.indexOf('","attributes":', imgAt);
        return bytes.concat(
            plain.slice(0, imgAt),
            bytes(Base64.encode(founderSvg)),
            plain.slice(imgEnd, plain.length - 2), // up to the attributes' closing "]}"
            ',{"trait_type":"Founder","value":',
            bytes(Strings.toString(n)),
            "}]}"
        );
    }

    /* ── pets with no number ───────────────────────────────────────────── */

    function test_anOrdinaryPetReadsExactlyAsPetLookDrawsIt() public {
        uint256[4] memory states = [_moodState(0, 0, 0), _moodState(1, 2, 2), _moodState(2, 4, 13), _moodState(0, 3, 14)];
        for (uint256 i; i < states.length; ++i) {
            uint256 id = _hatch(alice, states[i]);
            assertEq(flook.tokenURI(id), look.tokenURI(id));
        }
        // a named, settled pet with a saved state
        uint256 named = _settledWith(bob, _moodState(1, 4, 1));
        vm.prank(bob);
        look.setName(named, "Mochi");
        assertEq(flook.tokenURI(named), look.tokenURI(named));
        // through the registry once FounderLook is its renderer
        vm.prank(owner);
        reg.setRenderer(flook);
        assertEq(reg.tokenURI(named), look.tokenURI(named));
    }

    /* ── founders ──────────────────────────────────────────────────────── */

    function test_aFoundersPictureIsPetLooksWithOnlyTheStyleRebuilt() public {
        uint256 state = _moodState(1, 3, 2); // bold, teen, sparkly (trace lit)
        uint256 pet = _settledWith(carol, state);
        vm.prank(carol);
        look.setName(pet, "Dawn");
        uint256 n = _crown(carol, pet);
        bytes memory plainSvg = bytes(look.svgOf(state));
        bytes memory expectedSvg = plainSvg.swapStyle(_css(dawn[1]));
        assertEq(flook.founderSvgOf(state), expectedSvg);
        bytes memory json = _json(flook.tokenURI(pet));
        assertEq(_image(json), expectedSvg);
        assertEq(json, _expectedFounderJson(pet, n, expectedSvg));
        assertEq(vm.parseJsonString(string(json), ".name"), "Dawn");
        assertEq(vm.parseJsonString(string(json), ".attributes[6].trait_type"), "Founder");
        assertEq(vm.parseJsonUint(string(json), ".attributes[6].value"), n);
        // everything outside the style block is untouched
        bytes memory got = _image(json);
        assertEq(got.slice(0, got.indexOf("<style>", 0)), plainSvg.slice(0, plainSvg.indexOf("<style>", 0)));
        assertEq(got.slice(got.indexOf("</style>", 0), got.length), plainSvg.slice(plainSvg.indexOf("</style>", 0), plainSvg.length));
        // and the registry serves it once FounderLook is the renderer
        vm.prank(owner);
        reg.setRenderer(flook);
        assertEq(reg.tokenURI(pet), flook.tokenURI(pet));
    }

    function test_eachLineWearsItsOwnDawnPaletteAndAnEggTheShell() public view {
        for (uint256 line; line < 3; ++line) {
            uint256 s = _moodState(line, 2, 1);
            assertEq(Splice.styleOf(flook.founderSvgOf(s)), bytes(_css(dawn[line])));
        }
        assertEq(Splice.styleOf(flook.founderSvgOf(_moodState(2, 0, 0))), bytes(_css(dawn[3])));
        // a line PetLook reads as gentle (stored 3) is drawn gentle here too
        assertEq(Splice.styleOf(flook.founderSvgOf(_state(3, 2, 500, 300, 500))), bytes(_css(dawn[0])));
    }

    function test_anUnnamedFounderIsCalledByItsNumberLikeAnyPet() public {
        uint256 pet = _hatch(carol, _moodState(0, 1, 0));
        uint256 n = _crown(carol, pet);
        bytes memory json = _json(flook.tokenURI(pet));
        assertEq(vm.parseJsonString(string(json), ".name"), string.concat("Lingxi #", Strings.toString(pet)));
        assertEq(json, _expectedFounderJson(pet, n, flook.founderSvgOf(_moodState(0, 1, 0))));
    }

    function test_aHatchedFounderIsDrawnInDawnColours() public {
        _toPublic();
        _buy(carol, 1);
        vm.prank(carol);
        uint256 pet = eggs.hatch(1, 2, proc, uint64(BRAIN), _moodState(2, 1, 1));
        bytes memory json = _json(flook.tokenURI(pet));
        assertEq(_image(json), bytes(look.svgOf(_moodState(2, 1, 1))).swapStyle(_css(dawn[2])));
        assertEq(vm.parseJsonUint(string(json), ".attributes[6].value"), 1);
    }

    function test_aFounderKeepsItsColoursWhenItChangesHands() public {
        uint256 pet = _hatch(carol, _moodState(0, 2, 0));
        _crown(carol, pet);
        string memory before = flook.tokenURI(pet);
        vm.prank(carol);
        reg.transferFrom(carol, bob, pet);
        assertEq(flook.tokenURI(pet), before);
    }

    function test_untilItsPaletteIsSetAFounderKeepsPetLooksColours() public {
        FounderLook fresh = new FounderLook(look, reg, eggs, owner);
        uint256 state = _moodState(1, 2, 0);
        uint256 pet = _hatch(carol, state);
        uint256 n = _crown(carol, pet);
        assertEq(fresh.founderSvgOf(state), bytes(look.svgOf(state)));
        bytes memory json = _json(fresh.tokenURI(pet));
        assertEq(vm.parseJsonUint(string(json), ".attributes[6].value"), n);
    }

    function test_aLongPictureIsCopiedWhole() public {
        // a body of 400 runs, the most a layer may hold: the copy runs over hundreds of words
        bytes memory runs;
        for (uint256 i; i < 400; ++i) runs = bytes.concat(runs, _run(i % 40, i / 40, 1 + (i % 8), 1 + (i % 16)));
        _setLayer(100 + _slot(0, 4), runs);
        uint256 state = _moodState(0, 4, 2);
        bytes memory plain = bytes(look.svgOf(state));
        assertGt(plain.length, 15_000);
        assertEq(flook.founderSvgOf(state), plain.swapStyle(_css(dawn[0])));
    }

    /* ── the palettes ──────────────────────────────────────────────────── */

    function test_paletteRefusals() public {
        vm.startPrank(owner);
        vm.expectRevert(FounderLook.BadPalette.selector);
        flook.setPalette(4, dawn[0]);
        vm.expectRevert(FounderLook.BadPalette.selector);
        flook.setPalette(0, bytes.concat(dawn[0], hex"00"));
        vm.expectRevert(FounderLook.BadPalette.selector);
        flook.setPalette(0, LookText.after_(dawn[0], hex"D0"));
        vm.stopPrank();
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, carol));
        flook.setPalette(0, dawn[0]);
    }

    /// Alpha 254 is the one PetLook would write as broken CSS; every other alpha reads back as a two-digit opacity.
    function testFuzz_alpha254IsRefusedInAnyRoleAndEveryOtherAlphaWrites(uint8 role, uint8 alpha) public {
        role = uint8(bound(role, 0, 15));
        bytes memory pal = dawn[0];
        pal[role * 4 + 3] = bytes1(alpha);
        vm.prank(owner);
        if (alpha == 254) vm.expectRevert(FounderLook.BadPalette.selector);
        flook.setPalette(0, pal);
        if (alpha != 254) assertEq(Splice.styleOf(flook.founderSvgOf(_moodState(0, 2, 0))), bytes(_css(pal)));
    }

    function test_theArtFreezesOnlyWhenComplete() public {
        FounderLook fresh = new FounderLook(look, reg, eggs, owner);
        vm.startPrank(owner);
        for (uint256 id; id < 4; ++id) {
            vm.expectRevert(FounderLook.ArtIncomplete.selector);
            fresh.freezeArt();
            vm.expectEmit(address(fresh));
            emit PaletteSet(id);
            fresh.setPalette(id, dawn[id]);
        }
        vm.expectEmit(address(fresh));
        emit ArtFrozen();
        fresh.freezeArt();
        assertTrue(fresh.artFrozen());
        vm.expectRevert(FounderLook.ArtIsFrozen.selector);
        fresh.setPalette(0, dawn[1]);
        vm.stopPrank();
        assertEq(fresh.palette(0), dawn[0]);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, carol));
        flook.freezeArt();
    }

    /* ── eggs ──────────────────────────────────────────────────────────── */

    function test_anEggIsPetLooksEggInTheDawnShellWithItsNumber() public {
        vm.prank(owner);
        look.setFrame(0, 10, 12, 28);
        bytes memory expected = bytes(look.svgOf(0)).swapStyle(_css(dawn[3])).beforeEnd(
            '<text x="24" y="19" font-family="monospace" font-size="6" text-anchor="middle" class="c1">#17</text>'
        );
        assertEq(flook.eggSvgOf(17), expected);
        bytes memory json = _json(flook.eggURI(17));
        assertEq(_image(json), expected);
        assertEq(vm.parseJsonString(string(json), ".name"), "Lingxi Founder Egg #17");
        assertEq(
            vm.parseJsonString(string(json), ".description"),
            "A Lingxi founder egg, one of 419. Hatching a pet from it, or giving it to a pet, makes that pet founder #17 for good."
        );
        assertEq(vm.parseJsonString(string(json), ".attributes[0].trait_type"), "Founder");
        assertEq(vm.parseJsonUint(string(json), ".attributes[0].value"), 17);
    }

    function test_withoutAFrameTheNumberSitsAtTheTopOfTheWholeCanvas() public view {
        assertTrue(
            flook.eggSvgOf(419).contains('<text x="24" y="7" font-family="monospace" font-size="6" text-anchor="middle" class="c1">#419</text></svg>')
        );
    }

    function test_theEggContractServesTheDrawnEgg() public {
        _toPublic();
        _buy(carol, 2);
        assertEq(eggs.tokenURI(2), flook.eggURI(2));
    }

    /* ── setup and refusals ────────────────────────────────────────────── */

    function test_itOnlyPairsPartsOfOneRegistry() public {
        PetRegistry other = new PetRegistry(ITapeOutFactory(address(new MockTapeOutFactory())), owner);
        PetLook otherLook = new PetLook(other, owner);
        vm.expectRevert(FounderLook.BadSetup.selector);
        new FounderLook(otherLook, reg, eggs, owner);
        vm.expectRevert(FounderLook.BadSetup.selector);
        new FounderLook(look, other, eggs, owner);
        FounderLook ok = new FounderLook(look, reg, eggs, owner);
        assertEq(address(ok.look()), address(look));
        assertEq(address(ok.registry()), address(reg));
        assertEq(address(ok.eggs()), address(eggs));
        assertEq(ok.owner(), owner);
    }

    function test_aPictureWithNoStyleIsRefusedNotGuessed() public {
        FounderLook odd = new FounderLook(PetLook(address(new StylelessLook(reg))), reg, eggs, owner);
        vm.expectRevert(FounderLook.NoStyle.selector);
        odd.founderSvgOf(0);
        vm.expectRevert(FounderLook.NoStyle.selector);
        odd.eggSvgOf(1);
    }

    function test_anUnknownPetHasNoMetadata() public {
        uint256 pet = _hatch(carol, 0);
        _crown(carol, pet);
        vm.expectRevert(PetRegistry.UnknownPet.selector);
        flook.tokenURI(pet + 1);
    }

    /* ── fuzz ──────────────────────────────────────────────────────────── */

    /// Any saved state: an ordinary pet reads exactly as through PetLook, and its picture as a founder differs from
    /// PetLook's only inside the style block.
    function testFuzz_anyStateDiffersOnlyInTheStyle(uint256 state) public {
        uint256 pet = _settledWith(carol, state);
        assertEq(flook.tokenURI(pet), look.tokenURI(pet));
        uint256 saved = reg.pet(pet).state;
        (uint256 line, uint256 stage,,) = look.lookOf(saved);
        assertEq(flook.founderSvgOf(saved), bytes(look.svgOf(saved)).swapStyle(_css(dawn[stage == 0 ? 3 : line])));
        uint256 n = _crown(carol, pet);
        assertEq(_json(flook.tokenURI(pet)), _expectedFounderJson(pet, n, flook.founderSvgOf(saved)));
    }

    function testFuzz_anyEggNumberIsWritten(uint256 eggId) public view {
        eggId = bound(eggId, 1, type(uint256).max);
        bytes memory svg = flook.eggSvgOf(eggId);
        assertTrue(svg.contains(bytes(string.concat(">#", Strings.toString(eggId), "</text></svg>"))));
        assertEq(Splice.styleOf(svg), bytes(_css(dawn[3])));
    }
}
