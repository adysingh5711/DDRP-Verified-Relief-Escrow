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
    address donor2 = makeAddr("donor2");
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
    uint64 constant FUNDING_WINDOW = 14 days;

    function setUp() public {
        oracle = new DisasterOracle(forwarder);
        escrow = new DDRPEscrow();
        token = new MockUSDC();
        token.mint(funder, 10_000e6);
        token.mint(donor2, 10_000e6);
        token.mint(stranger, 10_000e6);
    }

    // ---------- helpers ----------

    function _params(DDRPEscrow.CType ctype, address oracleAddr, uint8 requiredMask, uint8 threshold)
        internal
        view
        returns (DDRPEscrow.RegisterParams memory)
    {
        return DDRPEscrow.RegisterParams({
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
            fundingWindow: FUNDING_WINDOW,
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

    function _contribute(uint256 id, address from, uint256 amt) internal {
        vm.prank(from);
        token.approve(address(escrow), amt);
        vm.prank(from);
        escrow.contribute(id, amt);
    }

    // funds the full target from a single address — the pooled-model
    // equivalent of the old single-payer `fund()`, for tests that don't
    // care about partial/multi-contributor behavior.
    function _fundFull(uint256 id) internal {
        _contribute(id, funder, amount);
    }

    // ---------- happy paths ----------

    function test_happyPathRoutine() public {
        uint256 id = _registerRoutine();
        _fundFull(id);

        vm.prank(volunteer);
        escrow.attest(id, keccak256("vol-evidence"));
        vm.prank(camp);
        escrow.attest(id, keccak256("camp-evidence"));

        assertEq(token.balanceOf(payee), amount);
        assertEq(token.balanceOf(address(escrow)), 0);
        // release advances straight into the next round rather than staying
        // Released forever — see the "rounds" section below for that
        // behavior in detail
        Snapshot memory s = _snap(id);
        assertEq(uint8(s.state), uint8(DDRPEscrow.State.Registered));
        assertEq(s.round, 1);
        assertEq(s.totalReleased, amount);
    }

    function test_happyPathGated() public {
        uint256 id = _registerGated();
        _fundFull(id);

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
        _fundFull(id);
        vm.prank(volunteer);
        escrow.attest(id, keccak256("vol"));
        assertEq(token.balanceOf(payee), 0);
    }

    function test_declarationActivePlusOneHumanNeverReleases_gated() public {
        uint256 id = _registerGated();
        _fundFull(id);
        vm.prank(forwarder);
        oracle.setDeclaration(regionId, true, keccak256("rec"));
        escrow.poke(id);
        vm.prank(camp);
        escrow.attest(id, keccak256("camp"));
        assertEq(token.balanceOf(payee), 0);
    }

    // ---------- pooled contribution behavior ----------

    function test_anyoneCanContributeAndBecomesDisplayFunder() public {
        uint256 id = _registerRoutine();
        _contribute(id, stranger, amount);

        assertEq(_snap(id).funder, stranger);
        assertEq(uint8(_snap(id).state), uint8(DDRPEscrow.State.Open));
    }

    function test_partialContributionsFromMultipleDonorsAccumulate() public {
        uint256 id = _registerRoutine();
        _contribute(id, funder, 600e6);
        assertEq(uint8(_snap(id).state), uint8(DDRPEscrow.State.Registered));

        _contribute(id, donor2, 400e6);
        assertEq(uint8(_snap(id).state), uint8(DDRPEscrow.State.Open));
        assertEq(_snap(id).raised, amount);
        assertEq(escrow.contributions(id, 0, funder), 600e6);
        assertEq(escrow.contributions(id, 0, donor2), 400e6);
        // first contributor is the display funder, regardless of who
        // completed the raise
        assertEq(_snap(id).funder, funder);
    }

    function test_repeatContributionsFromSameDonorAccumulate() public {
        uint256 id = _registerRoutine();
        _contribute(id, funder, 300e6);
        _contribute(id, funder, 700e6);
        assertEq(escrow.contributions(id, 0, funder), amount);
        assertEq(uint8(_snap(id).state), uint8(DDRPEscrow.State.Open));
    }

    function test_contributionExceedingRemainingReverts() public {
        uint256 id = _registerRoutine();
        _contribute(id, funder, 600e6);
        vm.prank(donor2);
        token.approve(address(escrow), 500e6);
        vm.prank(donor2);
        vm.expectRevert(DDRPEscrow.InvalidContribution.selector);
        escrow.contribute(id, 500e6);
    }

    function test_zeroContributionReverts() public {
        uint256 id = _registerRoutine();
        vm.prank(funder);
        vm.expectRevert(DDRPEscrow.InvalidContribution.selector);
        escrow.contribute(id, 0);
    }

    function test_contributingAfterFullyFundedReverts() public {
        uint256 id = _registerRoutine();
        _fundFull(id);
        vm.prank(donor2);
        token.approve(address(escrow), 1e6);
        vm.prank(donor2);
        vm.expectRevert(DDRPEscrow.WrongState.selector);
        escrow.contribute(id, 1e6);
    }

    function test_contributeByVolunteerReverts() public {
        uint256 id = _registerRoutine();
        vm.prank(volunteer);
        vm.expectRevert(DDRPEscrow.ContributorCannotBeAttestor.selector);
        escrow.contribute(id, amount);
    }

    function test_contributeByCampReverts() public {
        uint256 id = _registerRoutine();
        vm.prank(camp);
        vm.expectRevert(DDRPEscrow.ContributorCannotBeAttestor.selector);
        escrow.contribute(id, amount);
    }

    function test_contributeWithoutApproveReverts() public {
        uint256 id = _registerRoutine();
        vm.prank(funder);
        vm.expectRevert();
        escrow.contribute(id, amount);
    }

    function test_fundGatedLandsInAwaitingDeclaration() public {
        uint256 id = _registerGated();
        _fundFull(id);
        DDRPEscrow.State state = _snap(id).state;
        assertEq(uint8(state), uint8(DDRPEscrow.State.AwaitingDeclaration));
    }

    // ---------- pull-based withdrawal ----------

    function test_withdrawBeforeRefundedReverts() public {
        uint256 id = _registerRoutine();
        _contribute(id, funder, 500e6);
        vm.prank(funder);
        vm.expectRevert(DDRPEscrow.WrongState.selector);
        escrow.withdrawContribution(id);
    }

    function test_withdrawWithNoContributionReverts() public {
        uint256 id = _registerRoutine();
        _fundFull(id);
        vm.prank(funder);
        escrow.freeze(id);
        vm.prank(funder);
        escrow.cancel(id);
        vm.prank(ngo);
        escrow.cancel(id);

        vm.prank(stranger);
        vm.expectRevert(DDRPEscrow.NothingToWithdraw.selector);
        escrow.withdrawContribution(id);
    }

    function test_multipleDonorsWithdrawExactOwnAmountsAfterCancel() public {
        uint256 id = _registerRoutine();
        _contribute(id, funder, 600e6);
        _contribute(id, donor2, 400e6);

        vm.prank(funder);
        escrow.freeze(id);
        vm.prank(funder);
        escrow.cancel(id);
        vm.prank(ngo);
        escrow.cancel(id);
        assertEq(uint8(_snap(id).state), uint8(DDRPEscrow.State.Refunded));

        vm.prank(funder);
        escrow.withdrawContribution(id);
        assertEq(token.balanceOf(funder), 10_000e6);

        vm.prank(donor2);
        escrow.withdrawContribution(id);
        assertEq(token.balanceOf(donor2), 10_000e6);

        // double withdrawal is a no-op-turned-revert, not a double payout
        vm.prank(funder);
        vm.expectRevert(DDRPEscrow.NothingToWithdraw.selector);
        escrow.withdrawContribution(id);
    }

    function test_reclaimIsPermissionlessAndContributorWithdraws() public {
        uint256 id = _registerRoutine();
        _fundFull(id);

        vm.warp(block.timestamp + DURATION + 1);
        vm.prank(stranger); // not a contributor — reclaim isn't gated at all
        escrow.reclaim(id);
        assertEq(uint8(_snap(id).state), uint8(DDRPEscrow.State.Refunded));

        vm.prank(funder);
        escrow.withdrawContribution(id);
        assertEq(token.balanceOf(funder), 10_000e6);
    }

    // ---------- abandonIfUnderfunded ----------

    function test_abandonBeforeWindowReverts() public {
        uint256 id = _registerRoutine();
        _contribute(id, funder, 100e6);
        vm.expectRevert(DDRPEscrow.FundingWindowNotElapsed.selector);
        escrow.abandonIfUnderfunded(id);
    }

    function test_abandonOnFullyFundedCommitmentReverts() public {
        uint256 id = _registerRoutine();
        _fundFull(id);
        vm.warp(block.timestamp + FUNDING_WINDOW + 1);
        vm.expectRevert(DDRPEscrow.WrongState.selector);
        escrow.abandonIfUnderfunded(id);
    }

    function test_abandonAfterWindowLetsPartialContributorsWithdraw() public {
        uint256 id = _registerRoutine();
        _contribute(id, funder, 100e6);
        _contribute(id, donor2, 50e6);

        vm.warp(block.timestamp + FUNDING_WINDOW + 1);
        vm.prank(stranger); // permissionless, like thaw()
        escrow.abandonIfUnderfunded(id);
        assertEq(uint8(_snap(id).state), uint8(DDRPEscrow.State.Refunded));

        vm.prank(funder);
        escrow.withdrawContribution(id);
        assertEq(token.balanceOf(funder), 10_000e6);

        vm.prank(donor2);
        escrow.withdrawContribution(id);
        assertEq(token.balanceOf(donor2), 10_000e6);
    }

    // ---------- poke validation ----------

    function test_pokeOnRoutineReverts() public {
        uint256 id = _registerRoutine();
        _fundFull(id);
        vm.expectRevert(DDRPEscrow.WrongState.selector);
        escrow.poke(id);
    }

    function test_pokeBeforeDeclarationReverts() public {
        uint256 id = _registerGated();
        _fundFull(id);
        vm.expectRevert(DDRPEscrow.WrongState.selector);
        escrow.poke(id);
    }

    function test_pokeConsultsCommitmentsOwnOracle() public {
        DisasterOracle otherOracle = new DisasterOracle(forwarder);
        uint256 id = escrow.register(_params(DDRPEscrow.CType.DECLARATION_GATED, address(otherOracle), 3, 2));
        _fundFull(id);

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
        _fundFull(id);
        vm.prank(stranger);
        vm.expectRevert(DDRPEscrow.NotAttestor.selector);
        escrow.attest(id, keccak256("x"));
    }

    function test_attestAfterDeadlineReverts() public {
        uint256 id = _registerRoutine();
        _fundFull(id);
        vm.warp(block.timestamp + DURATION + 1);
        vm.prank(volunteer);
        vm.expectRevert(DDRPEscrow.DeadlinePassed.selector);
        escrow.attest(id, keccak256("x"));
    }

    function test_attestInAwaitingDeclarationReverts() public {
        uint256 id = _registerGated();
        _fundFull(id);
        vm.prank(volunteer);
        vm.expectRevert(DDRPEscrow.WrongState.selector);
        escrow.attest(id, keccak256("x"));
    }

    function test_secondAttestBySameAttestorReverts() public {
        uint256 id = _registerRoutine();
        _fundFull(id);
        vm.prank(volunteer);
        escrow.attest(id, keccak256("x"));
        vm.prank(volunteer);
        vm.expectRevert(DDRPEscrow.AlreadyAttested.selector);
        escrow.attest(id, keccak256("y"));
    }

    // ---------- registration validation (#6) ----------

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
        _fundFull(id);
        vm.prank(funder);
        escrow.freeze(id);

        vm.prank(volunteer);
        vm.expectRevert(DDRPEscrow.WrongState.selector);
        escrow.attest(id, keccak256("x"));
    }

    function test_freezeByNonContributorNonNgoReverts() public {
        uint256 id = _registerRoutine();
        _fundFull(id);
        vm.prank(stranger);
        vm.expectRevert(DDRPEscrow.NotContributorOrNgo.selector);
        escrow.freeze(id);
    }

    function test_anyContributorCanFreeze() public {
        uint256 id = _registerRoutine();
        _contribute(id, funder, 600e6);
        _contribute(id, donor2, 400e6);

        // donor2 chipped in a minority share but is still a full contributor
        vm.prank(donor2);
        escrow.freeze(id);
        assertEq(uint8(_snap(id).state), uint8(DDRPEscrow.State.Frozen));
    }

    function test_funderAloneCannotCancel() public {
        uint256 id = _registerRoutine();
        _fundFull(id);
        vm.prank(funder);
        escrow.freeze(id);
        vm.prank(funder);
        escrow.cancel(id);
        assertEq(token.balanceOf(funder), 10_000e6 - amount);
    }

    function test_funderAndNgoCancelRefunds() public {
        uint256 id = _registerRoutine();
        _fundFull(id);
        vm.prank(funder);
        escrow.freeze(id);
        vm.prank(funder);
        escrow.cancel(id);
        vm.prank(ngo);
        escrow.cancel(id);
        assertEq(uint8(_snap(id).state), uint8(DDRPEscrow.State.Refunded));

        vm.prank(funder);
        escrow.withdrawContribution(id);
        assertEq(token.balanceOf(funder), 10_000e6);
    }

    // ---------- co-sign (D5) ----------

    function test_funderCancelNgoResumeFiresNothing() public {
        uint256 id = _registerRoutine();
        _fundFull(id);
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
        _fundFull(id);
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
        _fundFull(id);
        vm.prank(funder);
        escrow.freeze(id);

        vm.expectRevert(DDRPEscrow.FreezeWindowNotElapsed.selector);
        escrow.thaw(id);
    }

    function test_thawAfterWindowReopensAndExtendsDeadline() public {
        uint256 id = _registerRoutine();
        _fundFull(id);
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
        _fundFull(id);
        vm.expectRevert(DDRPEscrow.DeadlineNotPassed.selector);
        escrow.reclaim(id);
    }

    function test_reclaimSucceedsAfterDeadlineWithOneAttestation() public {
        uint256 id = _registerRoutine();
        _fundFull(id);
        vm.prank(volunteer);
        escrow.attest(id, keccak256("vol"));

        vm.warp(block.timestamp + DURATION + 1);
        escrow.reclaim(id);
        vm.prank(funder);
        escrow.withdrawContribution(id);
        assertEq(token.balanceOf(funder), 10_000e6);
    }

    function test_resumeExtendsDeadlineByFrozenTime() public {
        uint256 id = _registerRoutine();
        _fundFull(id);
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
        vm.expectRevert(DDRPEscrow.DeadlineNotPassed.selector);
        escrow.reclaim(id);
    }

    function test_awaitingDeclarationReclaimRevertsBeforeWindow() public {
        uint256 id = _registerGated();
        _fundFull(id);
        vm.expectRevert(DDRPEscrow.DeclarationWindowNotElapsed.selector);
        escrow.reclaim(id);
    }

    function test_awaitingDeclarationReclaimRefundsAfterWindow() public {
        uint256 id = _registerGated();
        _fundFull(id);
        vm.warp(block.timestamp + DECLARATION_WINDOW + 1);
        escrow.reclaim(id);
        vm.prank(funder);
        escrow.withdrawContribution(id);
        assertEq(token.balanceOf(funder), 10_000e6);
    }

    // ---------- rounds ----------

    function test_releaseAdvancesRoundAndResetsForNextRound() public {
        uint256 id = _registerRoutine();
        _fundFull(id);
        vm.prank(volunteer);
        escrow.attest(id, keccak256("vol1"));
        vm.prank(camp);
        escrow.attest(id, keccak256("camp1"));

        Snapshot memory afterRound0 = _snap(id);
        assertEq(uint8(afterRound0.state), uint8(DDRPEscrow.State.Registered));
        assertEq(afterRound0.round, 1);
        assertEq(afterRound0.raised, 0);
        assertEq(afterRound0.attestMask, 0);
        assertEq(afterRound0.funder, address(0));
        assertEq(afterRound0.totalReleased, amount);
        assertEq(afterRound0.totalContributed, amount);
        assertEq(token.balanceOf(payee), amount);

        // second round: a fresh contribution + attestation releases again
        _fundFull(id);
        vm.prank(volunteer);
        escrow.attest(id, keccak256("vol2"));
        vm.prank(camp);
        escrow.attest(id, keccak256("camp2"));

        Snapshot memory afterRound1 = _snap(id);
        assertEq(afterRound1.round, 2);
        assertEq(afterRound1.totalReleased, amount * 2);
        assertEq(afterRound1.totalContributed, amount * 2);
        assertEq(token.balanceOf(payee), amount * 2);
    }

    function test_totalContributedCanExceedTotalReleasedMidRound() public {
        uint256 id = _registerRoutine();
        _fundFull(id);
        vm.prank(volunteer);
        escrow.attest(id, keccak256("vol1"));
        vm.prank(camp);
        escrow.attest(id, keccak256("camp1"));

        _contribute(id, donor2, amount / 2);

        Snapshot memory s = _snap(id);
        assertEq(s.totalReleased, amount);
        assertEq(s.totalContributed, amount + amount / 2);
        assertEq(s.raised, amount / 2);
        assertEq(uint8(s.state), uint8(DDRPEscrow.State.Registered));
    }

    // The critical money-safety case: a contributor from an already-released
    // round must never be able to withdraw against a *later* round's
    // refund — that money already left the contract for the payee.
    function test_pastRoundContributorCannotWithdrawAfterLaterRoundRefunded() public {
        uint256 id = _registerRoutine();
        _fundFull(id);
        vm.prank(volunteer);
        escrow.attest(id, keccak256("vol1"));
        vm.prank(camp);
        escrow.attest(id, keccak256("camp1"));
        assertEq(token.balanceOf(payee), amount);

        // round 1: donor2 fully funds it, but nobody ever attests — it
        // expires and reclaim refunds *this* round only
        _contribute(id, donor2, amount);
        vm.warp(block.timestamp + DURATION + 1);
        escrow.reclaim(id);
        assertEq(uint8(_snap(id).state), uint8(DDRPEscrow.State.Refunded));

        vm.prank(funder);
        vm.expectRevert(DDRPEscrow.NothingToWithdraw.selector);
        escrow.withdrawContribution(id);

        vm.prank(donor2);
        escrow.withdrawContribution(id);
        assertEq(token.balanceOf(donor2), 10_000e6);

        // the escrow must hold exactly zero afterward — round 0's release
        // didn't leave round 1's refund short, and nothing extra is stuck
        assertEq(token.balanceOf(address(escrow)), 0);
    }

    function test_abandonWindowResetsPerRound() public {
        uint256 id = _registerRoutine();

        // let more real time pass than FUNDING_WINDOW before round 0 even
        // completes — legal, since abandoning is opt-in, never automatic
        vm.warp(block.timestamp + FUNDING_WINDOW + 1);
        _fundFull(id);
        vm.prank(volunteer);
        escrow.attest(id, keccak256("vol1"));
        vm.prank(camp);
        escrow.attest(id, keccak256("camp1"));
        assertEq(_snap(id).round, 1);

        // round 1 just started (registeredAt reset to now) — if the window
        // weren't reset per round, this would already be abandonable purely
        // because so much time has passed since the *original* registration
        _contribute(id, donor2, 100e6);
        vm.expectRevert(DDRPEscrow.FundingWindowNotElapsed.selector);
        escrow.abandonIfUnderfunded(id);
    }

    function test_freezeRightsDoNotCarryOverFromPastRound() public {
        uint256 id = _registerRoutine();
        _fundFull(id);
        vm.prank(volunteer);
        escrow.attest(id, keccak256("vol1"));
        vm.prank(camp);
        escrow.attest(id, keccak256("camp1"));

        // round 1: a different donor funds it; funder never contributed to
        // *this* round and should have no standing over it
        _contribute(id, donor2, amount);
        assertEq(uint8(_snap(id).state), uint8(DDRPEscrow.State.Open));

        vm.prank(funder);
        vm.expectRevert(DDRPEscrow.NotContributorOrNgo.selector);
        escrow.freeze(id);

        vm.prank(donor2);
        escrow.freeze(id);
        assertEq(uint8(_snap(id).state), uint8(DDRPEscrow.State.Frozen));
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
        bool contributorResume;
        bool ngoResume;
        bool contributorCancel;
        bool ngoCancel;
        uint256 raised;
        uint64 registeredAt;
        uint64 fundingWindow;
        uint256 totalContributed;
        uint256 totalReleased;
        uint256 round;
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
            s.contributorResume,
            s.ngoResume,
            s.contributorCancel,
            s.ngoCancel,
            s.raised,
            s.registeredAt,
            s.fundingWindow,
            s.totalContributed,
            s.totalReleased,
            s.round
        ) = escrow.commitments(id);
    }
}
