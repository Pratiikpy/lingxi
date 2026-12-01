// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {VillageBook} from "../src/VillageBook.sol";

/// The village book against TapeOut's real factory and Lingxi's processor (#419) on a fork of X Layer: the gentle
/// starter brain (circuit 1) is a pet-shaped circuit on a real processor and is recorded; a contract that is not a
/// processor is refused; a circuit id the processor has never taped out is refused.
contract VillageBookForkTest is Test {
    address constant FACTORY = 0x1f09DAeFA827f02CBb40967cc91b259763760761;
    address constant LINGXI_CPU = 0xf70d324Da8C1C4Cb0dE3FF147E53E7E9db543c4e;
    address constant REGISTRY = 0x103d7252eB6b2fec22B3F65A6BB605945F280E99;
    VillageBook book;
    address writer = makeAddr("village signer");

    function setUp() public {
        if (block.chainid != 196) vm.skip(true);
        book = new VillageBook(writer, FACTORY);
    }

    function test_the_real_starter_brain_on_lingxis_processor_is_recorded() public {
        vm.prank(writer);
        book.record(1, LINGXI_CPU, 1, keccak256("a real week"));
        VillageBook.Week memory w = book.latest();
        assertEq(w.processor, LINGXI_CPU);
        assertEq(w.circuitId, 1);
    }

    function test_a_contract_that_is_not_a_processor_is_refused() public {
        vm.prank(writer);
        vm.expectRevert(VillageBook.NotAProcessor.selector);
        book.record(1, REGISTRY, 1, keccak256("a real week"));
    }

    function test_a_circuit_never_taped_out_is_refused() public {
        vm.prank(writer);
        vm.expectRevert();
        book.record(1, LINGXI_CPU, 999_999, keccak256("a real week"));
        assertEq(book.count(), 0);
    }
}
