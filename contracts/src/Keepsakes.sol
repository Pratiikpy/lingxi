// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {PetRegistry} from "./PetRegistry.sol";
import {PetLook} from "./PetLook.sol";

/// What a keepsake asks of the founder eggs: a pet's founder number (0 = not a founder).
interface IFounderNumbers {
    function numberOf(uint256 petId) external view returns (uint256);
}

/// What a keepsake asks of FounderLook: a founder's picture of a state word, in its dawn colours.
interface IFounderPicture {
    function founderSvgOf(uint256 state) external view returns (bytes memory);
}

/// @title Lingxi growing-up keepsakes
/// @notice Three days in a pet's life are marked, as a baby's first year is kept in Chinese families: 满月 (thirty days),
/// 百日 (a hundred days) and 周岁 (a year). For a pet kept on X Layer, whoever owns it may make each day's keepsake once,
/// in OKB, any time after the day: a page drawn on chain from the pet's saved state when it is made (its picture, its
/// name, its founder number if it has one, how often it was fed, played with, washed and patted, the lessons it
/// holds), which the raiser keeps for good. A keepsake cannot be moved or sold, and it stays with the person who made
/// it when the pet later changes hands; the pet may have each day's keepsake only once, whoever owns it.
///
/// Age is the chain's: a pet has lived `day` days when that many days have passed since the registry's `born`, and the
/// page is made only once the pet has a save of that day or later, so it is drawn from a real saved state. Income
/// stays here until anyone calls `withdraw`, which sends all of it to the treasury. The owner sets each day's price
/// within fixed bounds and moves the treasury; the owner cannot make, move or remove a keepsake.
/// @dev Invariants: at most one keepsake per pet per day; `received` is the sum of every price paid; the balance is
/// `received - withdrawn` unless OKB was forced in, which `withdraw` sweeps too.
contract Keepsakes is ERC721, Ownable2Step, ReentrancyGuard {
    using Strings for uint256;

    /// Prices the owner may set: 0.001 to 10 OKB.
    uint256 public constant MIN_PRICE = 0.001 ether;
    uint256 public constant MAX_PRICE = 10 ether;

    struct Page {
        uint64 petId;
        uint16 day;
        /// the pet's last saved day when the keepsake was made
        uint32 savedDay;
        uint40 born;
        uint40 madeAt;
        uint64 founder;
        bytes32 logHash;
        uint256 state;
        string name;
    }

    PetRegistry public immutable registry;
    PetLook public immutable look;
    /// FounderEggs and FounderLook; the zero address when founders do not exist (a page then has no number).
    IFounderNumbers public immutable founders;
    IFounderPicture public immutable founderLook;

    address public treasury;
    uint256 public received;
    uint256 public withdrawn;
    uint256 public nextId = 1;

    /// day (30, 100, 365) => price in OKB (wei)
    mapping(uint256 => uint256) public price;
    /// pet id => day => its keepsake's token id (0 = not made)
    mapping(uint256 => mapping(uint256 => uint256)) public made;
    mapping(uint256 => Page) private _pages;

    event Made(uint256 indexed keepsake, uint256 indexed petId, uint16 indexed day, address raiser, uint256 paid);
    event PriceSet(uint16 indexed day, uint256 price);
    event TreasurySet(address indexed treasury);
    event Withdrawn(address indexed to, uint256 amount);

    error BadSetup();
    error BadTerms();
    error BadDay();
    error NotPetOwner();
    error TooEarly(uint256 readyAt);
    error NotSaved(uint32 savedDay);
    error AlreadyMade();
    error PriceMoved();
    error WrongPayment();
    error NotTransferable();
    error NothingOwed();
    error TransferFailed();

    constructor(
        PetRegistry registry_,
        PetLook look_,
        IFounderNumbers founders_,
        IFounderPicture founderLook_,
        address owner_,
        address treasury_,
        uint256 price_
    ) ERC721("Lingxi Keepsake", "LXKEEP") Ownable(owner_) {
        if (address(registry_) == address(0) || address(look_) == address(0) || treasury_ == address(0)) revert BadSetup();
        if (address(look_.registry()) != address(registry_)) revert BadSetup();
        if (price_ < MIN_PRICE || price_ > MAX_PRICE) revert BadSetup();
        registry = registry_;
        look = look_;
        founders = founders_;
        founderLook = founderLook_;
        treasury = treasury_;
        price[30] = price_;
        price[100] = price_;
        price[365] = price_;
        emit TreasurySet(treasury_);
        emit PriceSet(30, price_);
        emit PriceSet(100, price_);
        emit PriceSet(365, price_);
    }

    /// @notice The days kept: 30 (满月), 100 (百日) and 365 (周岁).
    function isDay(uint256 day) public pure returns (bool) {
        return day == 30 || day == 100 || day == 365;
    }

    /* ── making a keepsake ─────────────────────────────────────────────── */

    /// @notice Make a pet's keepsake of `day`: you must own the pet yourself (not a sitter, not an operator), it must
    /// have lived `day` days on chain and have a save of that day or later, and it must not have that day's keepsake
    /// yet. `expectedPrice` is the price you were shown.
    function make(uint256 petId, uint16 day, uint256 expectedPrice) external payable nonReentrant returns (uint256 id) {
        if (!isDay(day)) revert BadDay();
        PetRegistry.Pet memory p = registry.pet(petId);
        if (registry.ownerOf(petId) != msg.sender) revert NotPetOwner();
        uint256 readyAt = uint256(p.born) + uint256(day) * 1 days;
        if (block.timestamp < readyAt) revert TooEarly(readyAt);
        if (p.day < day) revert NotSaved(p.day);
        if (made[petId][day] != 0) revert AlreadyMade();
        uint256 cost = price[day];
        if (cost != expectedPrice) revert PriceMoved();
        if (msg.value != cost) revert WrongPayment();
        id = nextId++;
        _keep(id, petId, day, p);
        made[petId][day] = id;
        received += cost;
        emit Made(id, petId, day, msg.sender, cost);
        // every record is written before the mint, which may call the raiser's contract
        _safeMint(msg.sender, id);
    }

    /// The page's record: the pet's saved state and facts at this moment, its PetLook name and its founder number.
    function _keep(uint256 id, uint256 petId, uint16 day, PetRegistry.Pet memory p) private {
        Page storage pg = _pages[id];
        pg.petId = uint64(petId);
        pg.day = day;
        pg.savedDay = p.day;
        pg.born = p.born;
        pg.madeAt = uint40(block.timestamp);
        pg.founder = uint64(address(founders) == address(0) ? 0 : founders.numberOf(petId));
        pg.logHash = p.logHash;
        pg.state = p.state;
        pg.name = look.nameOf(petId);
    }

    /// A keepsake stays with the person who made it: minted once, never moved.
    function _update(address to, uint256 tokenId, address auth) internal override returns (address from) {
        from = _ownerOf(tokenId);
        if (from != address(0) && to != address(0)) revert NotTransferable();
        return super._update(to, tokenId, auth);
    }

    /* ── income and terms ──────────────────────────────────────────────── */

    /// @notice Send everything this contract holds to the treasury. Anyone may call it; only the treasury receives.
    function withdraw() external nonReentrant {
        uint256 amount = address(this).balance;
        if (amount == 0) revert NothingOwed();
        withdrawn += amount;
        address to = treasury;
        emit Withdrawn(to, amount);
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    /// @notice Set a day's price within 0.001–10 OKB. A raiser always pays the price shown (`expectedPrice`).
    function setPrice(uint16 day, uint256 p) external onlyOwner {
        if (!isDay(day)) revert BadDay();
        if (p < MIN_PRICE || p > MAX_PRICE) revert BadTerms();
        price[day] = p;
        emit PriceSet(day, p);
    }

    function setTreasury(address t) external onlyOwner {
        if (t == address(0)) revert BadTerms();
        treasury = t;
        emit TreasurySet(t);
    }

    /* ── the page ──────────────────────────────────────────────────────── */

    function page(uint256 id) external view returns (Page memory) {
        _requireOwned(id);
        return _pages[id];
    }

    /// @notice The pet's picture on a keepsake: PetLook's drawing of the saved state, or a founder's in its dawn
    /// colours (FounderLook), exactly as the registry's renderer draws it.
    function portraitOf(uint256 id) public view returns (bytes memory) {
        _requireOwned(id);
        Page storage pg = _pages[id];
        if (pg.founder != 0 && address(founderLook) != address(0)) return founderLook.founderSvgOf(pg.state);
        return bytes(look.svgOf(pg.state));
    }

    /// @notice The keepsake's page as an SVG document: the day, the pet's portrait, its name and founder number, and the
    /// care it was given, from the state saved when the page was made.
    function pageSvgOf(uint256 id) public view returns (bytes memory) {
        return bytes.concat(_pageHead(id), _pageCare(_pages[id]), _pageFoot(_pages[id]));
    }

    function _nameOf(Page storage pg) private view returns (string memory) {
        return bytes(pg.name).length != 0 ? pg.name : string.concat("Lingxi #", uint256(pg.petId).toString());
    }

    function _pageHead(uint256 id) private view returns (bytes memory) {
        (string memory zh, string memory en) = _dayWords(_pages[id].day);
        return abi.encodePacked(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 160" font-family="sans-serif" text-anchor="middle">',
            '<rect width="120" height="160" rx="6" fill="#FFF7E8"/><rect x="4" y="4" width="112" height="152" rx="4" fill="none" stroke="#FF7A59" stroke-width="1.5"/>',
            '<text x="60" y="20" font-size="11" font-weight="700" fill="#2B2140">',
            zh,
            '</text><text x="60" y="30" font-size="6" fill="#5B4E73">',
            en,
            '</text><image x="20" y="31" width="80" height="80" style="image-rendering:pixelated" href="data:image/svg+xml;base64,',
            Base64.encode(portraitOf(id)),
            '"/>'
        );
    }

    function _pageCare(Page storage pg) private view returns (bytes memory) {
        uint256 s = pg.state;
        bytes memory who = abi.encodePacked(
            '<text x="60" y="117" font-size="9" font-weight="700" fill="#2B2140">',
            _nameOf(pg),
            pg.founder != 0 ? string.concat(unicode" · 创始 #", uint256(pg.founder).toString()) : "",
            '</text><text x="60" y="128" font-size="5.5" fill="#5B4E73">'
        );
        bytes memory care = abi.encodePacked(
            unicode"喂 ",
            ((s >> 155) & 255).toString(),
            unicode" · 玩 ",
            ((s >> 163) & 255).toString(),
            unicode" · 洗 ",
            ((s >> 171) & 255).toString(),
            unicode" · 摸 ",
            ((s >> 179) & 255).toString(),
            unicode" · 学 ",
            ((s >> 187) & 255).toString()
        );
        return bytes.concat(who, care);
    }

    function _pageFoot(Page storage pg) private view returns (bytes memory) {
        string memory saved = uint256(pg.savedDay).toString();
        return abi.encodePacked(
            unicode'</text><text x="60" y="137" font-size="5" fill="#5B4E73">fed · played · washed · patted · lessons</text>',
            '<text x="60" y="148" font-size="5" fill="#5B4E73">',
            unicode"第 ",
            saved,
            unicode" 天保存 · saved day ",
            saved,
            unicode" · X Layer</text></svg>"
        );
    }

    /// @notice ERC-721 metadata: the page, its day, and the pet's facts.
    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireOwned(id);
        Page storage pg = _pages[id];
        (string memory zh, string memory en) = _dayWords(pg.day);
        string memory json = string.concat(
            '{"name":"',
            zh,
            unicode" · ",
            _nameOf(pg),
            '","description":"A Lingxi growing-up keepsake (',
            en,
            "), drawn on chain from the pet's saved state when it was made. It stays with the person who raised the pet.\",\"image\":\"data:image/svg+xml;base64,",
            Base64.encode(pageSvgOf(id)),
            '","attributes":',
            _attributes(pg),
            "}"
        );
        return string.concat("data:application/json;base64,", Base64.encode(bytes(json)));
    }

    function _attributes(Page storage pg) private view returns (string memory) {
        return string.concat(
            '[{"trait_type":"pet","value":',
            uint256(pg.petId).toString(),
            '},{"trait_type":"day","value":',
            uint256(pg.day).toString(),
            '},{"trait_type":"saved day","value":',
            uint256(pg.savedDay).toString(),
            pg.founder != 0 ? string.concat('},{"trait_type":"Founder","value":', uint256(pg.founder).toString()) : "",
            "}]"
        );
    }

    function _dayWords(uint16 day) private pure returns (string memory zh, string memory en) {
        if (day == 30) return (unicode"满月", "one month");
        if (day == 100) return (unicode"百日", "a hundred days");
        return (unicode"周岁", "one year");
    }
}
