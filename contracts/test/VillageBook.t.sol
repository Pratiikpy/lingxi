// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {VillageBook} from "../src/VillageBook.sol";

/// A TapeOut factory stand-in: it knows which processors are real.
contract MockFactory {
    mapping(address => bool) public isCPU;

    function setCPU(address cpu, bool yes) external {
        isCPU[cpu] = yes;
    }
}

/// A processor stand-in: a circuit has a shape, or it does not exist and the call reverts.
contract MockShapes {
    mapping(uint256 => uint256[2]) internal shape;

    function set(uint256 id, uint256 nIn, uint256 nOut) external {
        shape[id] = [nIn, nOut];
    }

    function circuitInfo(uint256 id) external view returns (uint256, uint256, uint256, uint256) {
        uint256[2] memory s = shape[id];
        require(s[0] != 0, "no such circuit");
        return (s[0], s[1], 8, 300);
    }
}

contract VillageBookTest is Test {
    VillageBook book;
    MockFactory factory;
    MockShapes cpu;
    address writer = address(0xB00C);
    bytes32 constant TALLY = keccak256("week 1 tally");

    event WeekRecorded(uint64 indexed week, address indexed processor, uint256 circuitId, bytes32 tally);

    function setUp() public {
        factory = new MockFactory();
        cpu = new MockShapes();
        factory.setCPU(address(cpu), true);
        cpu.set(7, 16, 8);
        cpu.set(8, 16, 8);
        book = new VillageBook(writer, address(factory));
    }

    function test_refuses_a_missing_writer_or_factory() public {
        vm.expectRevert(VillageBook.ZeroAddress.selector);
        new VillageBook(address(0), address(factory));
        vm.expectRevert(VillageBook.ZeroAddress.selector);
        new VillageBook(writer, address(0));
    }

    function test_the_writer_records_a_week_and_anyone_reads_it() public {
        vm.warp(1_800_000_000);
        vm.expectEmit(true, true, false, true);
        emit WeekRecorded(1, address(cpu), 7, TALLY);
        vm.prank(writer);
        book.record(1, address(cpu), 7, TALLY);
        assertEq(book.count(), 1);
        VillageBook.Week memory w = book.weekAt(0);
        assertEq(w.week, 1);
        assertEq(w.processor, address(cpu));
        assertEq(w.circuitId, 7);
        assertEq(w.tally, TALLY);
        assertEq(w.recordedAt, 1_800_000_000);
        assertEq(book.latest().circuitId, 7);
    }

    function test_nobody_else_records() public {
        vm.expectRevert(VillageBook.NotWriter.selector);
        book.record(1, address(cpu), 7, TALLY);
        vm.prank(address(0xBAD));
        vm.expectRevert(VillageBook.NotWriter.selector);
        book.record(1, address(cpu), 7, TALLY);
    }

    function test_weeks_only_move_forward() public {
        vm.startPrank(writer);
        vm.expectRevert(abi.encodeWithSelector(VillageBook.WeekNotNew.selector, uint64(0)));
        book.record(0, address(cpu), 7, TALLY);
        book.record(3, address(cpu), 7, TALLY);
        vm.expectRevert(abi.encodeWithSelector(VillageBook.WeekNotNew.selector, uint64(3)));
        book.record(3, address(cpu), 8, TALLY);
        vm.expectRevert(abi.encodeWithSelector(VillageBook.WeekNotNew.selector, uint64(3)));
        book.record(2, address(cpu), 8, TALLY);
        // a quiet week may be skipped: the next recorded week is any later one
        book.record(5, address(cpu), 8, TALLY);
        vm.stopPrank();
        assertEq(book.count(), 2);
        assertEq(book.latest().week, 5);
    }

    function test_only_a_real_processor_and_a_pet_shaped_circuit() public {
        MockShapes fake = new MockShapes();
        fake.set(7, 16, 8);
        vm.startPrank(writer);
        vm.expectRevert(VillageBook.NotAProcessor.selector);
        book.record(1, address(fake), 7, TALLY);
        cpu.set(9, 16, 4);
        vm.expectRevert(VillageBook.NotAPetBrain.selector);
        book.record(1, address(cpu), 9, TALLY);
        vm.expectRevert(bytes("no such circuit"));
        book.record(1, address(cpu), 99, TALLY);
        vm.expectRevert(VillageBook.EmptyTally.selector);
        book.record(1, address(cpu), 7, bytes32(0));
        vm.stopPrank();
        assertEq(book.count(), 0);
    }

    function test_reading_an_empty_book() public {
        assertEq(book.count(), 0);
        vm.expectRevert(VillageBook.NoWeeks.selector);
        book.latest();
        vm.expectRevert(VillageBook.NoWeeks.selector);
        book.weekAt(0);
    }

    function testFuzz_any_rising_weeks_are_kept_in_order(uint64[8] memory steps) public {
        uint64 week;
        vm.startPrank(writer);
        for (uint256 i; i < steps.length; i++) {
            week += uint64(bound(steps[i], 1, 1_000));
            book.record(week, address(cpu), 7 + (i % 2), keccak256(abi.encode(i)));
        }
        vm.stopPrank();
        assertEq(book.count(), steps.length);
        for (uint256 i = 1; i < steps.length; i++) {
            assertGt(book.weekAt(i).week, book.weekAt(i - 1).week);
        }
        assertEq(book.latest().week, week);
    }

    function testFuzz_a_week_not_after_the_last_is_refused(uint64 first, uint64 again) public {
        first = uint64(bound(first, 1, type(uint64).max));
        again = uint64(bound(again, 0, first));
        vm.startPrank(writer);
        book.record(first, address(cpu), 7, TALLY);
        vm.expectRevert(abi.encodeWithSelector(VillageBook.WeekNotNew.selector, first));
        book.record(again, address(cpu), 8, TALLY);
        vm.stopPrank();
        assertEq(book.count(), 1);
    }

    function testFuzz_only_the_writer(address who) public {
        vm.assume(who != writer);
        vm.prank(who);
        vm.expectRevert(VillageBook.NotWriter.selector);
        book.record(1, address(cpu), 7, TALLY);
    }
}
