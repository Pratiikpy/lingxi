// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {PetRegistry} from "./PetRegistry.sol";

/// What FounderEggs asks of its picture contract (FounderLook): an egg's metadata, drawn on chain.
interface IFounderEggArt {
    function eggURI(uint256 eggId) external view returns (string memory);
}

interface IHolderNft {
    function ownerOf(uint256 tokenId) external view returns (address);
}

/// @title Lingxi founder eggs
/// @notice A small, numbered run of eggs for Lingxi's first supporters, sold in OKB for a fixed time. An egg's id is
/// its founder number (1..supply, in the order minted). Using an egg makes one pet a founder for good: `hatch` brings a
/// new pet out of it through the pet registry, and `crown` gives the number to a pet its owner already keeps; either
/// way the egg is burned and the number is recorded against the pet both ways. A founder looks different (FounderLook
/// draws it in its line's dawn colours) and plays exactly the same.
///
/// The sale: TapeOut holders may buy from `opens` (a TapeCode-Test1 or TapeOut Rig they own, or a BEM or FAB entry in
/// the holder gift's snapshot, checked exactly as HolderGift checks them), everyone from `holderEnds`, nobody from
/// `closes`. Each wallet buys at most `perWallet` eggs; `reserve` eggs are kept back for the owner to give, at any
/// time, and the rest are sold. Eggs never sold are never minted. Income stays here until anyone calls `withdraw`,
/// which sends all of it to the treasury, so a purchase never sends value onward.
///
/// The owner can give the reserved eggs, set the price within fixed bounds until the sale closes, move the treasury
/// and choose the picture contract. The owner cannot mint past the limits, renumber an egg or a pet, take an egg back
/// or move a pet.
/// @dev Invariants: `sold + gifted <= supply`, `sold <= supply - reserve`, `gifted <= reserve`; `numberOf` and
/// `petOfEgg` are inverse one-to-one maps; an egg id once burned is never minted again (ids only grow); the balance is
/// `received - withdrawn` unless OKB was forced in, and `withdraw` sweeps that too.
contract FounderEggs is ERC721, Ownable2Step, ReentrancyGuard {
    using Strings for uint256;

    /// Prices the owner may set: 0.001 to 10 OKB.
    uint256 public constant MIN_PRICE = 0.001 ether;
    uint256 public constant MAX_PRICE = 10 ether;

    /// How a purchase proved it may buy (the `way` of `Bought`).
    uint8 public constant WAY_PUBLIC = 0;
    uint8 public constant WAY_NFT = 1;
    uint8 public constant WAY_SNAPSHOT = 2;

    /// Where the sale stands (the `phase` of `saleState`).
    uint8 public constant BEFORE = 0;
    uint8 public constant HOLDERS = 1;
    uint8 public constant OPEN = 2;
    uint8 public constant CLOSED = 3;

    PetRegistry public immutable registry;
    uint256 public immutable supply;
    uint256 public immutable reserve;
    uint256 public immutable perWallet;
    uint64 public immutable opens;
    uint64 public immutable holderEnds;
    uint64 public immutable closes;
    /// The holder checks, HolderGift's values on mainnet (read from it by the deploy script).
    address public immutable test1;
    address public immutable rig;
    bytes32 public immutable snapshotRoot;
    uint256 public immutable bemMin;
    uint256 public immutable fabMin;

    /// Price of one egg in OKB (wei).
    uint256 public price;
    address public treasury;
    /// Draws the eggs; until set, an egg's metadata is plain JSON.
    IFounderEggArt public look;

    uint256 public sold;
    uint256 public gifted;
    /// Eggs used (hatched or crowned) and so burned.
    uint256 public used;
    /// OKB taken in by purchases, and OKB sent to the treasury (forced-in OKB included once swept).
    uint256 public received;
    uint256 public withdrawn;

    mapping(address => uint256) public boughtBy;
    /// pet id => its founder number (0 = not a founder)
    mapping(uint256 => uint256) public numberOf;
    /// egg id => the pet it made (0 = unused, or never minted)
    mapping(uint256 => uint256) public petOfEgg;
    /// collection => token id => the wallet that first bought with it; that token serves no other wallet
    mapping(address => mapping(uint256 => address)) public nftBuyer;

    /// HolderGift's holder checks. A struct of fixed-size fields is ABI-encoded in place, so the constructor's
    /// arguments are the same bytes as the five values written out one by one; grouping them only keeps the
    /// constructor within the stack the compiler allows without the IR pipeline.
    struct HolderTerms {
        address test1;
        address rig;
        bytes32 snapshotRoot;
        uint256 bemMin;
        uint256 fabMin;
    }

    struct SaleState {
        uint256 price;
        uint256 supply;
        uint256 reserve;
        uint256 perWallet;
        uint256 sold;
        uint256 gifted;
        uint256 used;
        /// eggs still for sale: supply - reserve - sold
        uint256 left;
        uint64 opens;
        uint64 holderEnds;
        uint64 closes;
        uint8 phase;
    }

    event Bought(address indexed buyer, uint256 firstEgg, uint256 quantity, uint256 paid, uint8 way);
    event Gifted(address indexed to, uint256 firstEgg, uint256 quantity);
    event Founded(uint256 indexed eggId, uint256 indexed petId, address indexed owner, bool hatched);
    event PriceSet(uint256 price);
    event TreasurySet(address indexed treasury);
    event LookSet(address indexed look);
    event Withdrawn(address indexed to, uint256 amount);

    error BadSetup();
    error BadTerms();
    error NotOpen();
    error SoldOut();
    error ReserveSpent();
    error WalletFull();
    error PriceMoved();
    error WrongPayment();
    error UnknownCollection();
    error NotHolder();
    error TokenTied(address wallet);
    error NotEggOwner();
    error NotPetOwner();
    error AlreadyFounder(uint256 number);
    error SaleClosed();
    error NothingOwed();
    error TransferFailed();

    constructor(
        PetRegistry registry_,
        address owner_,
        address treasury_,
        uint256 supply_,
        uint256 reserve_,
        uint256 perWallet_,
        uint256 price_,
        uint64 opens_,
        uint64 holderEnds_,
        uint64 closes_,
        HolderTerms memory holders
    ) ERC721("Lingxi Founder Egg", "LXEGG") Ownable(owner_) {
        if (address(registry_) == address(0) || treasury_ == address(0) || supply_ == 0 || reserve_ > supply_ || perWallet_ == 0) revert BadSetup();
        if (price_ < MIN_PRICE || price_ > MAX_PRICE || opens_ > holderEnds_ || holderEnds_ > closes_ || opens_ == closes_) revert BadSetup();
        if (holders.test1 == address(0) || holders.rig == address(0) || holders.snapshotRoot == bytes32(0) || holders.bemMin == 0 || holders.fabMin == 0) {
            revert BadSetup();
        }
        registry = registry_;
        supply = supply_;
        reserve = reserve_;
        perWallet = perWallet_;
        opens = opens_;
        holderEnds = holderEnds_;
        closes = closes_;
        test1 = holders.test1;
        rig = holders.rig;
        snapshotRoot = holders.snapshotRoot;
        bemMin = holders.bemMin;
        fabMin = holders.fabMin;
        price = price_;
        treasury = treasury_;
        emit PriceSet(price_);
        emit TreasurySet(treasury_);
    }

    /* ── buying ──────────────────────────────────────────────────────────── */

    /// @notice Buy eggs, open to everyone from `holderEnds` until `closes`. `expectedPrice` is the price the buyer
    /// was shown; a price changed in flight is refused rather than charged.
    function buy(uint256 quantity, uint256 expectedPrice) external payable nonReentrant {
        if (block.timestamp < holderEnds || block.timestamp >= closes) revert NotOpen();
        _sell(quantity, expectedPrice, WAY_PUBLIC);
    }

    /// @notice Buy as a holder of a TapeCode-Test1 or a TapeOut Rig you own, from `opens` until `closes`. The token
    /// is tied to the first wallet that buys with it, so passing it around cannot open the holders' window to others.
    function buyAsHolderWithNft(address collection, uint256 tokenId, uint256 quantity, uint256 expectedPrice) external payable nonReentrant {
        if (block.timestamp < opens || block.timestamp >= closes) revert NotOpen();
        if (collection != test1 && collection != rig) revert UnknownCollection();
        if (IHolderNft(collection).ownerOf(tokenId) != msg.sender) revert NotHolder();
        address tied = nftBuyer[collection][tokenId];
        if (tied == address(0)) nftBuyer[collection][tokenId] = msg.sender;
        else if (tied != msg.sender) revert TokenTied(tied);
        _sell(quantity, expectedPrice, WAY_NFT);
    }

    /// @notice Buy as a BEM or FAB holder in the holder gift's snapshot, with your entry's proof, from `opens` until
    /// `closes`. The leaf and the minimums are HolderGift's.
    function buyAsHolderWithSnapshot(uint256 bemAtSnapshot, uint256 fabAtSnapshot, bytes32[] calldata proof, uint256 quantity, uint256 expectedPrice)
        external
        payable
        nonReentrant
    {
        if (block.timestamp < opens || block.timestamp >= closes) revert NotOpen();
        bytes32 leaf = keccak256(bytes.concat(keccak256(abi.encode(msg.sender, bemAtSnapshot, fabAtSnapshot))));
        if (!MerkleProof.verifyCalldata(proof, snapshotRoot, leaf)) revert NotHolder();
        if (bemAtSnapshot < bemMin && fabAtSnapshot < fabMin) revert NotHolder();
        _sell(quantity, expectedPrice, WAY_SNAPSHOT);
    }

    /// @dev Every check and every count before any egg is minted; the mint may call the buyer's contract.
    function _sell(uint256 quantity, uint256 expectedPrice, uint8 way) private {
        uint256 p = price;
        if (p != expectedPrice) revert PriceMoved();
        if (quantity == 0) revert BadTerms();
        if (sold + quantity > supply - reserve) revert SoldOut();
        uint256 bought = boughtBy[msg.sender] + quantity;
        if (bought > perWallet) revert WalletFull();
        uint256 total = p * quantity;
        if (msg.value != total) revert WrongPayment();
        uint256 first = _nextEgg();
        boughtBy[msg.sender] = bought;
        sold += quantity;
        received += total;
        emit Bought(msg.sender, first, quantity, total, way);
        _mintRun(msg.sender, first, quantity);
    }

    /* ── the owner's reserve ─────────────────────────────────────────────── */

    /// @notice Give reserved eggs (builders, community prizes), at any time, never more than `reserve` in all.
    function gift(address to, uint256 quantity) external onlyOwner nonReentrant {
        if (quantity == 0 || to == address(0)) revert BadTerms();
        if (gifted + quantity > reserve) revert ReserveSpent();
        uint256 first = _nextEgg();
        gifted += quantity;
        emit Gifted(to, first, quantity);
        _mintRun(to, first, quantity);
    }

    /// Eggs are numbered in the order minted, sold and gifted alike: the next is one past every egg minted so far.
    function _nextEgg() private view returns (uint256) {
        return sold + gifted + 1;
    }

    function _mintRun(address to, uint256 first, uint256 quantity) private {
        for (uint256 i; i < quantity; ++i) _safeMint(to, first + i);
    }

    /* ── using an egg ────────────────────────────────────────────────────── */

    /// @notice Hatch a new founder pet from your egg: the egg is burned and the registry hatches the pet to you, with
    /// an approved starter brain as any hatch needs. The pet's founder number is the egg's id.
    function hatch(uint256 eggId, uint8 line, address processor, uint64 brainId, uint256 initialState)
        external
        nonReentrant
        returns (uint256 petId)
    {
        if (_ownerOf(eggId) != msg.sender) revert NotEggOwner();
        _burn(eggId);
        used += 1;
        petId = registry.hatch(msg.sender, line, processor, brainId, initialState);
        _record(eggId, petId, true);
    }

    /// @notice Make a pet you already keep a founder: you must own the egg and the pet yourself (an operator cannot
    /// spend someone's egg or number someone's pet), and the pet must not have a number yet. The egg is burned.
    function crown(uint256 eggId, uint256 petId) external nonReentrant {
        if (_ownerOf(eggId) != msg.sender) revert NotEggOwner();
        if (registry.ownerOf(petId) != msg.sender) revert NotPetOwner();
        uint256 n = numberOf[petId];
        if (n != 0) revert AlreadyFounder(n);
        _burn(eggId);
        used += 1;
        _record(eggId, petId, false);
    }

    function _record(uint256 eggId, uint256 petId, bool hatched) private {
        numberOf[petId] = eggId;
        petOfEgg[eggId] = petId;
        emit Founded(eggId, petId, msg.sender, hatched);
    }

    /* ── income ──────────────────────────────────────────────────────────── */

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

    /* ── the owner ───────────────────────────────────────────────────────── */

    /// @notice Set the price within 0.001–10 OKB, while the sale has not closed. A buyer always pays the price they
    /// were shown (`expectedPrice`), so a change in flight is refused, never charged.
    function setPrice(uint256 p) external onlyOwner {
        if (block.timestamp >= closes) revert SaleClosed();
        if (p < MIN_PRICE || p > MAX_PRICE) revert BadTerms();
        price = p;
        emit PriceSet(p);
    }

    function setTreasury(address t) external onlyOwner {
        if (t == address(0)) revert BadTerms();
        treasury = t;
        emit TreasurySet(t);
    }

    function setLook(IFounderEggArt l) external onlyOwner {
        look = l;
        emit LookSet(address(l));
    }

    /* ── reading ─────────────────────────────────────────────────────────── */

    /// @notice The whole sale in one call: terms, counts, eggs left and where the sale stands now.
    function saleState() external view returns (SaleState memory s) {
        uint8 phase = block.timestamp < opens ? BEFORE : block.timestamp < holderEnds ? HOLDERS : block.timestamp < closes ? OPEN : CLOSED;
        s = SaleState({
            price: price,
            supply: supply,
            reserve: reserve,
            perWallet: perWallet,
            sold: sold,
            gifted: gifted,
            used: used,
            left: supply - reserve - sold,
            opens: opens,
            holderEnds: holderEnds,
            closes: closes,
            phase: phase
        });
    }

    /// @notice The founder numbers of many pets in one call (0 = not a founder).
    function numbersOf(uint256[] calldata petIds) external view returns (uint256[] memory out) {
        out = new uint256[](petIds.length);
        for (uint256 i; i < petIds.length; ++i) out[i] = numberOf[petIds[i]];
    }

    /// @notice An egg's metadata: drawn on chain by the picture contract once set, plain JSON before.
    function tokenURI(uint256 eggId) public view override returns (string memory) {
        _requireOwned(eggId);
        if (address(look) != address(0)) return look.eggURI(eggId);
        string memory json = string.concat(
            '{"name":"Lingxi Founder Egg #',
            eggId.toString(),
            '","description":"A Lingxi founder egg. Hatching a pet from it, or giving it to a pet, makes that pet founder #',
            eggId.toString(),
            ' for good.","attributes":[{"trait_type":"Founder","value":',
            eggId.toString(),
            "}]}"
        );
        return string.concat("data:application/json;base64,", Base64.encode(bytes(json)));
    }
}
