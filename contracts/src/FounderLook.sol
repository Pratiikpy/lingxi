// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {IPetRenderer, PetRegistry} from "./PetRegistry.sol";
import {PetLook} from "./PetLook.sol";
import {FounderEggs, IFounderEggArt} from "./FounderEggs.sol";

/// @title Lingxi founder pictures
/// @notice The pet registry's renderer once founder eggs exist. A pet with no founder number gets exactly what PetLook
/// gives it, byte for byte. A founder gets PetLook's own picture of its saved state with one thing changed: the colours
/// in its `<style>` block are its line's dawn palette (the dawn shell while it is still an egg). Every pixel, frame and
/// face is still PetLook's drawing, so the two can never drift apart, and no art is stored twice. Its metadata is
/// PetLook's, with its PetLook name, plus the attribute "Founder" with its number. Founder eggs are drawn here too:
/// PetLook's egg in the dawn shell, with the egg's number written on it.
/// @dev Palettes 0..2 colour founder pets by line (gentle, bold, curious) and 3 the dawn shell, 16 colours of 4 bytes
/// RGBA each, PetLook's format. They can be corrected until `freezeArt`, which needs all four.
contract FounderLook is IPetRenderer, IFounderEggArt, Ownable2Step {
    using Strings for uint256;

    uint256 public constant SHELL = 3;
    /// PetLook writes a see-through colour as `fill-opacity:.PP`; alpha 254 rounds to 100 and comes out broken.
    uint8 public constant UNWRITABLE_ALPHA = 254;

    PetLook public immutable look;
    PetRegistry public immutable registry;
    FounderEggs public immutable eggs;

    mapping(uint256 => bytes) public palette;
    bool public artFrozen;

    event PaletteSet(uint256 indexed id);
    event ArtFrozen();

    error BadSetup();
    error BadPalette();
    error ArtIsFrozen();
    error ArtIncomplete();
    error NoStyle();

    constructor(PetLook look_, PetRegistry registry_, FounderEggs eggs_, address owner_) Ownable(owner_) {
        if (address(look_.registry()) != address(registry_) || address(eggs_.registry()) != address(registry_)) revert BadSetup();
        look = look_;
        registry = registry_;
        eggs = eggs_;
    }

    /* ── the dawn palettes ─────────────────────────────────────────────── */

    function setPalette(uint256 id, bytes calldata colours) external onlyOwner {
        if (artFrozen) revert ArtIsFrozen();
        if (id > SHELL || colours.length != 64) revert BadPalette();
        for (uint256 r; r < 16; ++r) {
            if (uint8(colours[r * 4 + 3]) == UNWRITABLE_ALPHA) revert BadPalette();
        }
        palette[id] = colours;
        emit PaletteSet(id);
    }

    /// @notice Make the dawn colours permanent. All four palettes must be set first.
    function freezeArt() external onlyOwner {
        for (uint256 id; id <= SHELL; ++id) {
            if (palette[id].length != 64) revert ArtIncomplete();
        }
        artFrozen = true;
        emit ArtFrozen();
    }

    /* ── pets ──────────────────────────────────────────────────────────── */

    /// @notice A pet's metadata: PetLook's, unchanged, for a pet with no founder number; for a founder, PetLook's
    /// picture in its dawn colours, its name, its facts and its founder number.
    function tokenURI(uint256 petId) external view override returns (string memory) {
        uint256 n = eggs.numberOf(petId);
        if (n == 0) return look.tokenURI(petId);
        PetRegistry.Pet memory p = registry.pet(petId);
        string memory name = look.nameOf(petId);
        if (bytes(name).length == 0) name = string.concat("Lingxi #", petId.toString());
        string memory json = string.concat(
            '{"name":"',
            name,
            '","description":"A Lingxi pet. Its mind is a TapeOut circuit on X Layer, and this picture is drawn on chain from its saved state.","image":"data:image/svg+xml;base64,',
            Base64.encode(founderSvgOf(p.state)),
            '","attributes":',
            _attributes(p, n),
            "}"
        );
        return string.concat("data:application/json;base64,", Base64.encode(bytes(json)));
    }

    /// @notice A founder's picture for a state word: PetLook's `svgOf` with its style rebuilt from the dawn palette of
    /// the line PetLook draws (the dawn shell for an egg). Until that palette is set, PetLook's colours stay.
    function founderSvgOf(uint256 state) public view returns (bytes memory) {
        (uint256 line, uint256 stage,,) = look.lookOf(state);
        return _restyle(bytes(look.svgOf(state)), palette[stage == 0 ? SHELL : line], "");
    }

    /// PetLook's attributes (its `_attributes`, which is private), with the founder number last.
    function _attributes(PetRegistry.Pet memory p, uint256 n) private pure returns (string memory) {
        uint256 stage = (p.state >> 148) & 7;
        string[8] memory stages = ["egg", "baby", "child", "teen", "adult", "elder", "adult", "adult"];
        string memory facts = string.concat(
            '[{"trait_type":"stage","value":"',
            stages[stage],
            '"},{"trait_type":"days saved","value":',
            uint256(p.day).toString(),
            '},{"trait_type":"care mistakes","value":',
            ((p.state >> 220) & 63).toString(),
            '},{"trait_type":"kinship","value":',
            ((p.state >> 226) & 255).toString(),
            '},{"trait_type":"generation","value":',
            p.parentA == 0 ? "0" : "1",
            '},{"trait_type":"brain circuit","value":',
            uint256(p.brainId).toString()
        );
        return string.concat(facts, '},{"trait_type":"Founder","value":', n.toString(), "}]");
    }

    /* ── eggs ──────────────────────────────────────────────────────────── */

    /// @notice A founder egg's metadata: PetLook's egg in the dawn shell with the egg's number on it.
    function eggURI(uint256 eggId) external view returns (string memory) {
        string memory n = eggId.toString();
        string memory about = string.concat(
            "A Lingxi founder egg, one of ", eggs.supply().toString(), ". Hatching a pet from it, or giving it to a pet, makes that pet founder #", n, " for good."
        );
        string memory json = string.concat(
            '{"name":"Lingxi Founder Egg #',
            n,
            '","description":"',
            about,
            '","image":"data:image/svg+xml;base64,',
            Base64.encode(eggSvgOf(eggId)),
            '","attributes":[{"trait_type":"Founder","value":',
            n,
            "}]}"
        );
        return string.concat("data:application/json;base64,", Base64.encode(bytes(json)));
    }

    /// @notice The egg's picture: PetLook's egg (a stage-0 state) restyled in the dawn shell, the number written in
    /// the outline colour in the clear band above the egg that PetLook's frame leaves.
    function eggSvgOf(uint256 eggId) public view returns (bytes memory) {
        bytes memory f = look.frame(0);
        (uint256 x, uint256 y, uint256 size) = f.length == 3 ? (uint256(uint8(f[0])), uint256(uint8(f[1])), uint256(uint8(f[2]))) : (0, 0, 48);
        bytes memory number = abi.encodePacked(
            '<text x="', (x + size / 2).toString(), '" y="', (y + 7).toString(), '" font-family="monospace" font-size="6" text-anchor="middle" class="c1">#', eggId.toString(), "</text>"
        );
        return _restyle(bytes(look.svgOf(0)), palette[SHELL], number);
    }

    /* ── rewriting PetLook's picture ───────────────────────────────────── */

    bytes7 private constant STYLE_OPEN = "<style>";
    bytes8 private constant STYLE_CLOSE = "</style>";
    bytes6 private constant SVG_CLOSE = "</svg>";

    /// The picture with the text between `<style>` and `</style>` replaced by `pal`'s style (kept as it was when `pal`
    /// is not a full palette), and `extra` placed just before the closing `</svg>`. Nothing else changes.
    function _restyle(bytes memory svg, bytes memory pal, bytes memory extra) private pure returns (bytes memory out) {
        uint256 open = _find(svg, 0, bytes32(STYLE_OPEN), 7);
        uint256 close = _find(svg, open, bytes32(STYLE_CLOSE), 8);
        if (open == type(uint256).max || close == type(uint256).max) revert NoStyle();
        if (pal.length != 64 && extra.length == 0) return svg;
        uint256 bodyEnd = svg.length;
        if (extra.length != 0) {
            if (svg.length < 6 || bytes6(_word(svg, svg.length - 6)) != SVG_CLOSE) revert NoStyle();
            bodyEnd = svg.length - 6;
        }
        // the longest style is 16 colours of 35 bytes; 32 more so word copies may run past the end
        out = new bytes(svg.length + 560 + extra.length + 32);
        uint256 len = _copy(out, 0, svg, 0, open + 7);
        if (pal.length == 64) len = _style(out, len, pal);
        else len = _copy(out, len, svg, open + 7, close - open - 7);
        len = _copy(out, len, svg, close, bodyEnd - close);
        len = _copy(out, len, extra, 0, extra.length);
        if (bodyEnd != svg.length) len = _copy(out, len, svg, bodyEnd, 6);
        assembly {
            mstore(out, len)
        }
    }

    /// Where `needle` (its first `n` bytes, left-aligned in a word) first starts in `s` at or after `from`; the
    /// largest uint256 when it does not occur.
    function _find(bytes memory s, uint256 from, bytes32 needle, uint256 n) private pure returns (uint256) {
        if (from == type(uint256).max || s.length < n) return type(uint256).max;
        bytes32 mask = bytes32(~(type(uint256).max >> (8 * n)));
        for (uint256 i = from; i + n <= s.length; ++i) {
            if (_word(s, i) & mask == needle) return i;
        }
        return type(uint256).max;
    }

    /// The 32 bytes of `s` from `i` (bytes past the end read as whatever follows in memory; callers mask them).
    function _word(bytes memory s, uint256 i) private pure returns (bytes32 w) {
        assembly {
            w := mload(add(add(s, 32), i))
        }
    }

    /// Copies `len` bytes of `src` from `srcAt` into `dst` at `dstAt`, a word at a time, and returns `dstAt + len`.
    /// It may write up to 31 bytes past the copy, which `dst` has room for and the next copy overwrites.
    function _copy(bytes memory dst, uint256 dstAt, bytes memory src, uint256 srcAt, uint256 len) private pure returns (uint256) {
        assembly {
            let d := add(add(dst, 32), dstAt)
            let s := add(add(src, 32), srcAt)
            for { let i := 0 } lt(i, len) { i := add(i, 32) } { mstore(add(d, i), mload(add(s, i))) }
        }
        return dstAt + len;
    }

    bytes16 private constant HEX = "0123456789ABCDEF";

    /// PetLook's `_style`, written into `out` at `at`: ".cR{fill:#RRGGBB}" for roles 1..16, with a see-through colour's
    /// alpha as `;fill-opacity:.PP` (PP its rounded percentage). Returns the new length.
    function _style(bytes memory out, uint256 at, bytes memory pal) private pure returns (uint256) {
        for (uint256 r = 1; r <= 16; ++r) {
            out[at++] = ".";
            out[at++] = "c";
            if (r >= 10) out[at++] = bytes1(uint8(48 + r / 10));
            out[at++] = bytes1(uint8(48 + (r % 10)));
            at = _copy(out, at, bytes("{fill:#"), 0, 7);
            for (uint256 k; k < 3; ++k) {
                uint8 b = uint8(pal[(r - 1) * 4 + k]);
                out[at++] = HEX[b >> 4];
                out[at++] = HEX[b & 15];
            }
            uint256 alpha = uint8(pal[(r - 1) * 4 + 3]);
            if (alpha != 255) {
                at = _copy(out, at, bytes(";fill-opacity:."), 0, 15);
                uint256 pct = (alpha * 100 + 127) / 255;
                out[at++] = bytes1(uint8(48 + pct / 10));
                out[at++] = bytes1(uint8(48 + (pct % 10)));
            }
            out[at++] = "}";
        }
        return at;
    }
}
