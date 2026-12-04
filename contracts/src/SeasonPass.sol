// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// The parts of OutfitMarketV2 the pass uses: item kinds there take copies only from minters their creator grants.
interface IPassMarket {
    struct Design {
        address creator;
        uint96 price;
        uint32 maxSupply;
        uint32 minted;
        uint16 royaltyBps;
        bool closed;
        bool item;
        string name;
        bytes pixels;
    }

    function mintTo(uint256 id, address to, uint32 quantity) external;
    function design(uint256 id) external view returns (Design memory);
}

/// @title Lingxi season pass
/// @notice One pass per season of the world, bought once in OKB and kept for good. The world turns to its next season
/// every 28 days from Monday 16 November 2026 (Blossom, Lantern, Harvest, Frost, then Blossom again), exactly as the
/// game counts it (packages/game/src/worldSeason.ts), and a season's pass is sold only while that season is on, so a
/// season missed comes round again sixteen weeks later and is never lost. A pass gives its season's five pieces (an
/// outfit set of three and two home pieces), minted as ordinary item copies on the BEM market (resold there with its
/// fee burned), and records that the wallet holds the pass, which is what opens the season's courtyard in the game.
/// A pass may be bought for someone else; each wallet holds a season's pass once. Looks only: nothing here changes how
/// a pet thinks, plays or earns.
///
/// Income stays here until anyone calls `withdraw`, which sends all of it to the treasury. The owner adds a season's
/// edition (once per season), sets prices within fixed bounds and moves the treasury; the owner cannot sell a pass out
/// of its season, give one away, take one back or change what an edition contains.
/// @dev Invariants: each edition's five items are minted exactly once per pass sold; `received` is the sum of every
/// pass's price paid; the balance is `received - withdrawn` unless OKB was forced in, which `withdraw` sweeps too.
contract SeasonPass is Ownable2Step, ReentrancyGuard {
    /// The world's season clock: Monday 16 November 2026, 00:00 UTC, in 28-day seasons, four to a cycle.
    uint256 public constant SEASON_LENGTH = 28 days;
    uint8 public constant SEASONS = 4;
    /// What `seasonAt` answers before the clock began.
    uint8 public constant NO_SEASON = 255;
    /// Prices the owner may set: 0.001 to 10 OKB.
    uint96 public constant MIN_PRICE = 0.001 ether;
    uint96 public constant MAX_PRICE = 10 ether;
    uint256 public constant ITEMS = 5;

    struct Edition {
        uint8 season;
        uint96 price;
        uint32 sold;
        uint256[5] items;
    }

    IPassMarket public immutable market;
    uint64 public immutable start;

    address public treasury;
    uint256 public received;
    uint256 public withdrawn;

    /// Editions by id, from 1.
    Edition[] private _editions;
    /// season (0..3) => its edition id (0 = none yet)
    mapping(uint8 => uint256) public editionOf;
    /// edition id => wallet => holds the pass
    mapping(uint256 => mapping(address => bool)) public owns;

    event EditionAdded(uint256 indexed edition, uint8 indexed season, uint96 price, uint256[5] items);
    event PriceSet(uint256 indexed edition, uint96 price);
    event Bought(address indexed buyer, address indexed to, uint256 indexed edition, uint256 paid);
    event TreasurySet(address indexed treasury);
    event Withdrawn(address indexed to, uint256 amount);

    error BadTerms();
    error NoEdition();
    error SeasonTaken(uint256 edition);
    error NotAnItem(uint256 id);
    error NotInSeason(uint8 want, uint8 now);
    error AlreadyOwned();
    error PriceMoved();
    error WrongPayment();
    error NothingOwed();
    error TransferFailed();

    constructor(address owner_, IPassMarket market_, address treasury_, uint64 start_) Ownable(owner_) {
        if (address(market_) == address(0) || treasury_ == address(0) || start_ == 0) revert BadTerms();
        market = market_;
        treasury = treasury_;
        start = start_;
        emit TreasurySet(treasury_);
    }

    /* ── the season clock ──────────────────────────────────────────────── */

    /// @notice The world's season at a moment: 0 Blossom, 1 Lantern, 2 Harvest, 3 Frost; NO_SEASON before the clock.
    function seasonAt(uint256 timestamp) public view returns (uint8) {
        if (timestamp < start) return NO_SEASON;
        return uint8(((timestamp - start) / SEASON_LENGTH) % SEASONS);
    }

    function seasonNow() public view returns (uint8) {
        return seasonAt(block.timestamp);
    }

    /* ── editions ──────────────────────────────────────────────────────── */

    /// @notice Add a season's edition: its price and its five item kinds on the market (each a game item, made with
    /// `createItem`, and granted to this contract as a minter). One edition per season, for good.
    function addEdition(uint8 season, uint96 price, uint256[5] calldata items) external onlyOwner returns (uint256 id) {
        if (season >= SEASONS || price < MIN_PRICE || price > MAX_PRICE) revert BadTerms();
        uint256 taken = editionOf[season];
        if (taken != 0) revert SeasonTaken(taken);
        for (uint256 i; i < ITEMS; ++i) {
            if (!market.design(items[i]).item) revert NotAnItem(items[i]);
        }
        _editions.push(Edition({season: season, price: price, sold: 0, items: items}));
        id = _editions.length;
        editionOf[season] = id;
        emit EditionAdded(id, season, price, items);
    }

    /// @notice Set an edition's price within 0.001–10 OKB. A buyer always pays the price they were shown
    /// (`expectedPrice`), so a change in flight is refused, never charged.
    function setPrice(uint256 id, uint96 price) external onlyOwner {
        Edition storage e = _edition(id);
        if (price < MIN_PRICE || price > MAX_PRICE) revert BadTerms();
        e.price = price;
        emit PriceSet(id, price);
    }

    function setTreasury(address t) external onlyOwner {
        if (t == address(0)) revert BadTerms();
        treasury = t;
        emit TreasurySet(t);
    }

    /* ── buying ────────────────────────────────────────────────────────── */

    /// @notice Buy an edition's pass for `to` (yourself or a friend) while its season is on. The five pieces are minted
    /// to `to`, and `to` holds the pass for good. `expectedPrice` is the price the buyer was shown.
    function buy(uint256 id, address to, uint96 expectedPrice) external payable nonReentrant {
        Edition storage e = _edition(id);
        if (to == address(0)) revert BadTerms();
        uint8 now_ = seasonNow();
        if (now_ != e.season) revert NotInSeason(e.season, now_);
        if (owns[id][to]) revert AlreadyOwned();
        uint96 p = e.price;
        if (p != expectedPrice) revert PriceMoved();
        if (msg.value != p) revert WrongPayment();
        owns[id][to] = true;
        e.sold += 1;
        received += p;
        emit Bought(msg.sender, to, id, p);
        // every count is written before the copies are minted, which may call `to`'s contract
        uint256[5] memory items = e.items;
        for (uint256 i; i < ITEMS; ++i) market.mintTo(items[i], to, 1);
    }

    /* ── income ────────────────────────────────────────────────────────── */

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

    /* ── reading ───────────────────────────────────────────────────────── */

    function editions() external view returns (uint256) {
        return _editions.length;
    }

    function edition(uint256 id) external view returns (Edition memory) {
        return _edition(id);
    }

    /// @notice Which editions a wallet holds, in edition order (index 0 is edition 1).
    function passesOf(address wallet) external view returns (bool[] memory has) {
        has = new bool[](_editions.length);
        for (uint256 i; i < has.length; ++i) has[i] = owns[i + 1][wallet];
    }

    function _edition(uint256 id) private view returns (Edition storage) {
        if (id == 0 || id > _editions.length) revert NoEdition();
        return _editions[id - 1];
    }
}
