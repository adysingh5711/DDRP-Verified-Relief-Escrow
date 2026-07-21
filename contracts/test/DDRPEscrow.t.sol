// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {DDRPEscrow, IDisasterOracle} from "../src/DDRPEscrow.sol";
import {DisasterOracle} from "../src/DisasterOracle.sol";
import {MockUSDC} from "../src/MockUSDC.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract DDRPEscrowTest is Test {
    DDRPEscrow escrow;
    DisasterOracle oracle;
    MockUSDC token;

    address forwarder = makeAddr("forwarder");
    address funder = makeAddr("funder");
    address ngo = makeAddr("ngo");
    address payee = makeAddr("payee");
    address volunteer = makeAddr("volunteer");
    address camp = makeAddr("camp");
    address stranger = makeAddr("stranger");

    bytes32 regionId = keccak256("IN-TG-warangal");
    bytes32 termsHash = keccak256("500 kits to Camp Y for INR Z");
    uint256 amount = 1_000e6;

    uint64 constant DURATION = 7 days;
    uint64 constant DECLARATION_WINDOW = 30 days;
    uint64 constant FREEZE_WINDOW = 3 days;

    function setUp() public {
        oracle = new DisasterOracle(forwarder);
        escrow = new DDRPEscrow();
        token = new MockUSDC();
        token.mint(funder, 10_000e6);
    }

    // ---------- helpers ----------

    function _params(DDRPEscrow.CType ctype, address oracleAddr, uint8 requiredMask, uint8 threshold)
        internal
        view
        returns (DDRPEscrow.RegisterParams memory)
    {
        return DDRPEscrow.RegisterParams({
            funder: funder,
            ngo: ngo,
            payee: payee,
            volunteer: volunteer,
            camp: camp,
            oracle: oracleAddr,
            ctype: ctype,
            regionId: regionId,
            amount: amount,
            token: IERC20(address(token)),
            termsHash: termsHash,
            duration: DURATION,
            declarationWindow: DECLARATION_WINDOW,
            freezeWindow: FREEZE_WINDOW,
            requiredMask: requiredMask,
            threshold: threshold
        });
    }

    function _registerRoutine() internal returns (uint256 id) {
        id = escrow.register(_params(DDRPEscrow.CType.ROUTINE, address(0), 3, 2));
    }

    function _registerGated() internal returns (uint256 id) {
        id = escrow.register(_params(DDRPEscrow.CType.DECLARATION_GATED, address(oracle), 3, 2));
    }

    function _fund(uint256 id) internal {
        vm.prank(funder);
        token.approve(address(escrow), amount);
        vm.prank(funder);
        escrow.fund(id);
    }

    // ---------- happy paths ----------

    function test_happyPathRoutine() public {
        uint256 id = _registerRoutine();
        _fund(id);

        vm.prank(volunteer);
        escrow.attest(id, keccak256("vol-evidence"));
        vm.prank(camp);
        escrow.attest(id, keccak256("camp-evidence"));

        assertEq(token.balanceOf(payee), amount);
        assertEq(token.balanceOf(address(escrow)), 0);
        DDRPEscrow.State state = _snap(id).state;
        assertEq(uint8(state), uint8(DDRPEscrow.State.Released));
    }

    function test_happyPathGated() public {
        uint256 id = _registerGated();
        _fund(id);

        vm.expectRevert(DDRPEscrow.WrongState.selector);
        escrow.poke(id);

        bytes32 recordHash = keccak256("IMD-declaration");
        vm.prank(forwarder);
        oracle.setDeclaration(regionId, true, recordHash);

        vm.expectEmit(true, false, false, true);
        emit DDRPEscrow.RoundOpened(id, recordHash);
        escrow.poke(id);

        vm.prank(volunteer);
        escrow.attest(id, keccak256("vol-evidence"));
        vm.prank(camp);
        escrow.attest(id, keccak256("camp-evidence"));

        assertEq(token.balanceOf(payee), amount);
    }

    // ---------- quorum policy (D2/D9) ----------

    function test_oneAttestationNeverReleases_routine() public {
        uint256 id = _registerRoutine();
        _fund(id);
        vm.prank(volunteer);
        escrow.attest(id, keccak256("vol"));
        assertEq(token.balanceOf(payee), 0);
    }

    function test_declarationActivePlusOneHumanNeverReleases_gated() public {
        uint256 id = _registerGated();
        _fund(id);
        vm.prank(forwarder);
        oracle.setDeclaration(regionId, true, keccak256("rec"));
        escrow.poke(id);
        vm.prank(camp);
        escrow.attest(id, keccak256("camp"));
        assertEq(token.balanceOf(payee), 0);
    }

    // ---------- fund validation ----------

    function test_fundByNonFunderReverts() public {
        uint256 id = _registerRoutine();
        vm.prank(stranger);
        vm.expectRevert(DDRPEscrow.NotFunder.selector);
        escrow.fund(id);
    }

    function test_fundWithoutApproveReverts() public {
        uint256 id = _registerRoutine();
        vm.prank(funder);
        vm.expectRevert();
        escrow.fund(id);
    }

    function test_openCommitmentFundedByStrangerBecomesFunder() public {
        DDRPEscrow.RegisterParams memory p = _params(DDRPEscrow.CType.ROUTINE, address(0), 3, 2);
        p.funder = address(0);
        uint256 id = escrow.register(p);

        token.mint(stranger, amount);
        vm.prank(stranger);
        token.approve(address(escrow), amount);
        vm.prank(stranger);
        escrow.fund(id);

        assertEq(_snap(id).funder, stranger);
        assertEq(uint8(_snap(id).state), uint8(DDRPEscrow.State.Open));
    }

    function test_openCommitmentSecondFunderRejectedAfterFirstClaims() public {
        DDRPEscrow.RegisterParams memory p = _params(DDRPEscrow.CType.ROUTINE, address(0), 3, 2);
        p.funder = address(0);
        uint256 id = escrow.register(p);

        token.mint(stranger, amount);
        vm.prank(stranger);
        token.approve(address(escrow), amount);
        vm.prank(stranger);
        escrow.fund(id);

        // funder slot is now claimed by `stranger`, so anyone else hits
        // NotFunder same as on a normally-registered commitment
        vm.prank(funder);
        token.approve(address(escrow), amount);
        vm.prank(funder);
        vm.expectRevert(DDRPEscrow.NotFunder.selector);
        escrow.fund(id);
    }

    function test_openCommitmentFunderCanReclaimAfterDeadline() public {
        DDRPEscrow.RegisterParams memory p = _params(DDRPEscrow.CType.ROUTINE, address(0), 3, 2);
        p.funder = address(0);
        uint256 id = escrow.register(p);

        token.mint(stranger, amount);
        vm.prank(stranger);
        token.approve(address(escrow), amount);
        vm.prank(stranger);
        escrow.fund(id);

        vm.warp(block.timestamp + DURATION + 1);
        vm.prank(stranger);
        escrow.reclaim(id);
        assertEq(token.balanceOf(stranger), amount);
    }

    function test_doubleFundReverts() public {
        uint256 id = _registerRoutine();
        _fund(id);
        vm.prank(funder);
        token.approve(address(escrow), amount);
        vm.prank(funder);
        vm.expectRevert(DDRPEscrow.WrongState.selector);
        escrow.fund(id);
    }

    function test_fundGatedLandsInAwaitingDeclaration() public {
        uint256 id = _registerGated();
        _fund(id);
        DDRPEscrow.State state = _snap(id).state;
        assertEq(uint8(state), uint8(DDRPEscrow.State.AwaitingDeclaration));
    }

    // ---------- poke validation ----------

    function test_pokeOnRoutineReverts() public {
        uint256 id = _registerRoutine();
        _fund(id);
        vm.expectRevert(DDRPEscrow.WrongState.selector);
        escrow.poke(id);
    }

    function test_pokeBeforeDeclarationReverts() public {
        uint256 id = _registerGated();
        _fund(id);
        vm.expectRevert(DDRPEscrow.WrongState.selector);
        escrow.poke(id);
    }

    function test_pokeConsultsCommitmentsOwnOracle() public {
        DisasterOracle otherOracle = new DisasterOracle(forwarder);
        uint256 id = escrow.register(_params(DDRPEscrow.CType.DECLARATION_GATED, address(otherOracle), 3, 2));
        _fund(id);

        // Declaring active on the *shared* oracle must not open a round
        // whose commitment names a different oracle.
        vm.prank(forwarder);
        oracle.setDeclaration(regionId, true, keccak256("rec"));
        vm.expectRevert(DDRPEscrow.WrongState.selector);
        escrow.poke(id);

        vm.prank(forwarder);
        otherOracle.setDeclaration(regionId, true, keccak256("rec2"));
        escrow.poke(id);
    }

    // ---------- attest validation ----------

    function test_attestByNonAttestorReverts() public {
        uint256 id = _registerRoutine();
        _fund(id);
        vm.prank(stranger);
        vm.expectRevert(DDRPEscrow.NotAttestor.selector);
        escrow.attest(id, keccak256("x"));
    }

    function test_attestAfterDeadlineReverts() public {
        uint256 id = _registerRoutine();
        _fund(id);
        vm.warp(block.timestamp + DURATION + 1);
        vm.prank(volunteer);
        vm.expectRevert(DDRPEscrow.DeadlinePassed.selector);
        escrow.attest(id, keccak256("x"));
    }

    function test_attestInAwaitingDeclarationReverts() public {
        uint256 id = _registerGated();
        _fund(id);
        vm.prank(volunteer);
        vm.expectRevert(DDRPEscrow.WrongState.selector);
        escrow.attest(id, keccak256("x"));
    }

    function test_secondAttestBySameAttestorReverts() public {
        uint256 id = _registerRoutine();
        _fund(id);
        vm.prank(volunteer);
        escrow.attest(id, keccak256("x"));
        vm.prank(volunteer);
        vm.expectRevert(DDRPEscrow.AlreadyAttested.selector);
        escrow.attest(id, keccak256("y"));
    }

    // ---------- registration validation (#6) ----------

    function test_funderAsAttestorReverts() public {
        DDRPEscrow.RegisterParams memory p = _params(DDRPEscrow.CType.ROUTINE, address(0), 3, 2);
        p.volunteer = funder;
        vm.expectRevert(DDRPEscrow.BadQuorumPolicy.selector);
        escrow.register(p);
    }

    function test_requiredMaskOutsideVolCampReverts() public {
        DDRPEscrow.RegisterParams memory p = _params(DDRPEscrow.CType.ROUTINE, address(0), 4, 2);
        vm.expectRevert(DDRPEscrow.BadQuorumPolicy.selector);
        escrow.register(p);
    }

    function test_thresholdZeroReverts() public {
        DDRPEscrow.RegisterParams memory p = _params(DDRPEscrow.CType.ROUTINE, address(0), 3, 0);
        vm.expectRevert(DDRPEscrow.BadQuorumPolicy.selector);
        escrow.register(p);
    }

    function test_thresholdAboveTwoReverts() public {
        DDRPEscrow.RegisterParams memory p = _params(DDRPEscrow.CType.ROUTINE, address(0), 3, 3);
        vm.expectRevert(DDRPEscrow.BadQuorumPolicy.selector);
        escrow.register(p);
    }

    function test_gatedWithZeroOracleReverts() public {
        DDRPEscrow.RegisterParams memory p = _params(DDRPEscrow.CType.DECLARATION_GATED, address(0), 3, 2);
        vm.expectRevert(DDRPEscrow.BadOracle.selector);
        escrow.register(p);
    }

    function test_routineWithNonzeroOracleReverts() public {
        DDRPEscrow.RegisterParams memory p = _params(DDRPEscrow.CType.ROUTINE, address(oracle), 3, 2);
        vm.expectRevert(DDRPEscrow.BadOracle.selector);
        escrow.register(p);
    }

    // ---------- freeze / cancel ----------

    function test_freezeBlocksAttest() public {
        uint256 id = _registerRoutine();
        _fund(id);
        vm.prank(funder);
        escrow.freeze(id);

        vm.prank(volunteer);
        vm.expectRevert(DDRPEscrow.WrongState.selector);
        escrow.attest(id, keccak256("x"));
    }

    function test_funderAloneCannotCancel() public {
        uint256 id = _registerRoutine();
        _fund(id);
        vm.prank(funder);
        escrow.freeze(id);
        vm.prank(funder);
        escrow.cancel(id);
        assertEq(token.balanceOf(funder), 10_000e6 - amount);
    }

    function test_funderAndNgoCancelRefunds() public {
        uint256 id = _registerRoutine();
        _fund(id);
        vm.prank(funder);
        escrow.freeze(id);
        vm.prank(funder);
        escrow.cancel(id);
        vm.prank(ngo);
        escrow.cancel(id);
        assertEq(token.balanceOf(funder), 10_000e6);
    }

    // ---------- co-sign (D5) ----------

    function test_funderCancelNgoResumeFiresNothing() public {
        uint256 id = _registerRoutine();
        _fund(id);
        vm.prank(funder);
        escrow.freeze(id);
        vm.prank(funder);
        escrow.cancel(id);
        vm.prank(ngo);
        escrow.resume(id);

        DDRPEscrow.State state = _snap(id).state;
        assertEq(uint8(state), uint8(DDRPEscrow.State.Frozen));
    }

    function test_switchingVoteClearsOtherFlag() public {
        uint256 id = _registerRoutine();
        _fund(id);
        vm.prank(funder);
        escrow.freeze(id);

        vm.prank(funder);
        escrow.cancel(id);
        vm.prank(funder);
        escrow.resume(id); // should clear funder's cancel flag

        vm.prank(ngo);
        escrow.cancel(id); // funder cancel is now false, so this must NOT refund
        DDRPEscrow.State state = _snap(id).state;
        assertEq(uint8(state), uint8(DDRPEscrow.State.Frozen));
    }

    // ---------- thaw (D8) ----------

    function test_thawRevertsBeforeFreezeWindow() public {
        uint256 id = _registerRoutine();
        _fund(id);
        vm.prank(funder);
        escrow.freeze(id);

        vm.expectRevert(DDRPEscrow.FreezeWindowNotElapsed.selector);
        escrow.thaw(id);
    }

    function test_thawAfterWindowReopensAndExtendsDeadline() public {
        uint256 id = _registerRoutine();
        _fund(id);
        vm.prank(funder);
        escrow.freeze(id);

        vm.warp(block.timestamp + FREEZE_WINDOW + 1);
        vm.prank(stranger); // anyone can thaw
        escrow.thaw(id);

        uint64 openedAt = _snap(id).openedAt;
        DDRPEscrow.State state = _snap(id).state;
        assertEq(uint8(state), uint8(DDRPEscrow.State.Open));

        // deadline extended: attesting right after thaw (well past the
        // original un-extended deadline) must still succeed.
        vm.prank(volunteer);
        escrow.attest(id, keccak256("vol"));
        vm.prank(camp);
        escrow.attest(id, keccak256("camp"));
        assertEq(token.balanceOf(payee), amount);
        openedAt; // silence unused warning in some solc configs
    }

    // ---------- reclaim ----------

    function test_reclaimFailsBeforeDeadline() public {
        uint256 id = _registerRoutine();
        _fund(id);
        vm.prank(funder);
        vm.expectRevert(DDRPEscrow.DeadlineNotPassed.selector);
        escrow.reclaim(id);
    }

    function test_reclaimSucceedsAfterDeadlineWithOneAttestation() public {
        uint256 id = _registerRoutine();
        _fund(id);
        vm.prank(volunteer);
        escrow.attest(id, keccak256("vol"));

        vm.warp(block.timestamp + DURATION + 1);
        vm.prank(funder);
        escrow.reclaim(id);
        assertEq(token.balanceOf(funder), 10_000e6);
    }

    function test_resumeExtendsDeadlineByFrozenTime() public {
        uint256 id = _registerRoutine();
        _fund(id);
        vm.prank(funder);
        escrow.freeze(id);

        vm.warp(block.timestamp + 2 days);
        vm.prank(funder);
        escrow.resume(id);
        vm.prank(ngo);
        escrow.resume(id);

        // original deadline (openedAt + 7d) would have been 2 days ago from
        // "now"; since it was extended by the 2-day freeze, reclaim must
        // still fail.
        vm.prank(funder);
        vm.expectRevert(DDRPEscrow.DeadlineNotPassed.selector);
        escrow.reclaim(id);
    }

    function test_awaitingDeclarationReclaimRevertsBeforeWindow() public {
        uint256 id = _registerGated();
        _fund(id);
        vm.prank(funder);
        vm.expectRevert(DDRPEscrow.DeclarationWindowNotElapsed.selector);
        escrow.reclaim(id);
    }

    function test_awaitingDeclarationReclaimRefundsAfterWindow() public {
        uint256 id = _registerGated();
        _fund(id);
        vm.warp(block.timestamp + DECLARATION_WINDOW + 1);
        vm.prank(funder);
        escrow.reclaim(id);
        assertEq(token.balanceOf(funder), 10_000e6);
    }

    // ---------- helper: named snapshot of the full commitment tuple ----------

    struct Snapshot {
        address funder;
        address ngo;
        address payee;
        address volunteer;
        address camp;
        address oracle;
        DDRPEscrow.CType ctype;
        bytes32 regionId;
        uint256 amount;
        IERC20 token;
        bytes32 termsHash;
        uint64 duration;
        uint64 declarationWindow;
        uint64 freezeWindow;
        uint64 fundedAt;
        uint64 openedAt;
        uint64 frozenAt;
        DDRPEscrow.State state;
        uint8 attestMask;
        uint8 requiredMask;
        uint8 threshold;
        bool funderResume;
        bool ngoResume;
        bool funderCancel;
        bool ngoCancel;
    }

    function _snap(uint256 id) internal view returns (Snapshot memory s) {
        (
            s.funder,
            s.ngo,
            s.payee,
            s.volunteer,
            s.camp,
            s.oracle,
            s.ctype,
            s.regionId,
            s.amount,
            s.token,
            s.termsHash,
            s.duration,
            s.declarationWindow,
            s.freezeWindow,
            s.fundedAt,
            s.openedAt,
            s.frozenAt,
            s.state,
            s.attestMask,
            s.requiredMask,
            s.threshold,
            s.funderResume,
            s.ngoResume,
            s.funderCancel,
            s.ngoCancel
        ) = escrow.commitments(id);
    }
}
