// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ITapeOutProcessor, ITapeOutFactory} from "./interfaces/ITapeOut.sol";

/// @title Lingxi village book
/// @notice The village pet's brain, week by week. Each Sunday the players' winning lesson is compiled into the village
/// pet's brain and taped out; the village signer records here which circuit it is and the SHA-256 of that week's public
/// tally file (every proposal and vote as received, with their signatures), so anyone can fetch the file, check its
/// hash against this record, recount it, and run that week's brain on the processor named here. One writer, fixed at
/// deployment; no owner, no upgrade, no way to change a week once written.
contract VillageBook {
    struct Week {
        uint64 week;
        uint64 recordedAt;
        address processor;
        uint256 circuitId;
        bytes32 tally;
    }

    /// The village signer, the only address that records a week.
    address public immutable writer;
    /// TapeOut's factory, which knows every real processor.
    ITapeOutFactory public immutable factory;

    Week[] internal _weeks;

    event WeekRecorded(uint64 indexed week, address indexed processor, uint256 circuitId, bytes32 tally);

    error ZeroAddress();
    error NotWriter();
    error WeekNotNew(uint64 last);
    error NotAProcessor();
    error NotAPetBrain();
    error EmptyTally();
    error NoWeeks();

    constructor(address writer_, address factory_) {
        if (writer_ == address(0) || factory_ == address(0)) revert ZeroAddress();
        writer = writer_;
        factory = ITapeOutFactory(factory_);
    }

    /// @notice Records a week: its number (later than the last one recorded; a quiet week may be skipped), the
    /// processor and circuit of that week's brain, and the SHA-256 of its tally file. The circuit must exist on a real
    /// TapeOut processor with a pet brain's shape (16 inputs, 8 outputs). That the circuit is the week's LX-PET/1 brain is
    /// checked off chain: anyone compiles the tally's lessons and compares the netlist (checkVillageWeek, the recount).
    function record(uint64 week, address processor, uint256 circuitId, bytes32 tally) external {
        if (msg.sender != writer) revert NotWriter();
        uint64 last = _weeks.length == 0 ? 0 : _weeks[_weeks.length - 1].week;
        if (week <= last) revert WeekNotNew(last);
        if (tally == bytes32(0)) revert EmptyTally();
        if (!factory.isCPU(processor)) revert NotAProcessor();
        (uint256 nIn, uint256 nOut,,) = ITapeOutProcessor(processor).circuitInfo(circuitId);
        if (nIn != 16 || nOut != 8) revert NotAPetBrain();
        _weeks.push(Week(week, uint64(block.timestamp), processor, circuitId, tally));
        emit WeekRecorded(week, processor, circuitId, tally);
    }

    /// @notice How many weeks are recorded.
    function count() external view returns (uint256) {
        return _weeks.length;
    }

    /// @notice The i-th recorded week, oldest first.
    function weekAt(uint256 i) external view returns (Week memory) {
        if (i >= _weeks.length) revert NoWeeks();
        return _weeks[i];
    }

    /// @notice The latest recorded week: the village pet's brain now.
    function latest() external view returns (Week memory) {
        if (_weeks.length == 0) revert NoWeeks();
        return _weeks[_weeks.length - 1];
    }
}
