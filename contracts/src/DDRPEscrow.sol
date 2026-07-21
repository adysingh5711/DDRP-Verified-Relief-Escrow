// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

interface IDisasterOracle {
    function isActive(bytes32 regionId) external view returns (bool);
    function declarationHash(bytes32 regionId) external view returns (bytes32);
}

/// @notice Single immutable escrow. No owner, no admin key, no upgrade path.
/// The only privileged address anywhere in the protocol is the CRE forwarder
/// on DisasterOracle, and it can only flip a declaration flag — never move
/// funds. Every fund movement in this contract happens in exactly three
/// places: `_release`, `contribute` (inbound), and `withdrawContribution`
/// (outbound, pull-based).
///
/// Funding is pooled and permissionless: anyone can call `contribute` on any
/// `Registered` commitment, in any amount up to the remaining gap, without
/// being named anywhere at registration. `Commitment.funder` only records
/// the first contributor of the current round for display — it carries no
/// special rights.
///
/// A commitment isn't one-shot: a disaster's need doesn't end after one
/// verified delivery. Releasing funds against a met quorum reopens the
/// commitment for another round (`round` increments, `raised` resets to
/// zero) instead of terminating it, so the same commitment can keep
/// delivering relief for as long as people keep contributing to it.
/// `totalContributed`/`totalReleased` track the lifetime totals across every
/// round; `raised`/`amount` track progress on the round in flight.
///
/// Refunds (cancel/expire/underfunded) end that round for good — no
/// auto-reopen — and never push a single lump payment; they flip the
/// commitment to `Refunded` and each contributor pulls their own share via
/// `withdrawContribution`, so a refund can never fail (or run out of gas)
/// because of how many people chipped in. Contributions are tracked
/// per-round specifically so a contributor from an already-released round
/// can never withdraw against a later round's refund — that money already
/// left the building.
contract DDRPEscrow {
    using SafeERC20 for IERC20;

    enum CType {
        ROUTINE,
        DECLARATION_GATED
    }

    // No `Funded` state (#10): ROUTINE goes straight to Open, GATED to
    // AwaitingDeclaration. `Funded` is emitted as an event only.
    enum State {
        Registered,
        AwaitingDeclaration,
        Open,
        Released,
        Frozen,
        Refunded
    }

    uint8 public constant VOLUNTEER_BIT = 1; // bit0
    uint8 public constant CAMP_BIT = 2; // bit1

    struct Commitment {
        address funder; // first contributor of the current round, display-only — no special rights
        address ngo;
        address payee; // ngo or supplier
        address volunteer;
        address camp;
        address oracle; // D10: per-commitment DisasterOracle; zero for ROUTINE
        CType ctype;
        bytes32 regionId;
        uint256 amount; // funding target, reused every round
        IERC20 token;
        bytes32 termsHash;
        uint64 duration; // deadline = openedAt + duration
        uint64 declarationWindow; // D3: max wait in AwaitingDeclaration, from fundedAt
        uint64 freezeWindow; // D8: max pause length before anyone can thaw
        uint64 fundedAt;
        uint64 openedAt;
        uint64 frozenAt;
        State state;
        uint8 attestMask; // D9: humans only — reset every round
        uint8 requiredMask; // D2: attestors that MUST sign
        uint8 threshold; // D2: total attestations needed
        bool contributorResume;
        bool ngoResume;
        bool contributorCancel;
        bool ngoCancel;
        // Appended after the fields above (rather than inlined next to their
        // logical neighbors) so the tuple indices the frontend/subgraph
        // already decode positionally never shift.
        uint256 raised; // contributed so far in the current round, toward `amount`
        uint64 registeredAt; // start-of-round timestamp; reset when a new round begins
        uint64 fundingWindow; // max time to reach `amount` before anyone can abandonIfUnderfunded
        uint256 totalContributed; // lifetime sum of every contribution ever made, across all rounds
        uint256 totalReleased; // lifetime sum actually released to payee, across all rounds
        uint256 round; // current round index, starts at 0, increments on every release
    }

    struct RegisterParams {
        address ngo;
        address payee;
        address volunteer;
        address camp;
        address oracle;
        CType ctype;
        bytes32 regionId;
        uint256 amount;
        IERC20 token;
        bytes32 termsHash;
        uint64 duration;
        uint64 declarationWindow;
        uint64 freezeWindow;
        uint64 fundingWindow;
        uint8 requiredMask;
        uint8 threshold;
    }

    uint256 public nextId;
    mapping(uint256 => Commitment) public commitments;
    // id => round => contributor => amount. Scoped by round so a contributor
    // from an already-released round is never mistaken for a contributor to
    // the live round (freeze/cancel rights) and can never withdraw against a
    // later round's refund (money-safety — see contract-level docs).
    mapping(uint256 => mapping(uint256 => mapping(address => uint256))) public contributions;

    event CommitmentRegistered(
        uint256 indexed id, address indexed ngo, address payee, CType ctype, bytes32 regionId, uint256 amount
    );
    event Contributed(uint256 indexed id, address indexed contributor, uint256 amount, uint256 raised);
    event Funded(uint256 indexed id, uint256 amount);
    event RoundOpened(uint256 indexed id, bytes32 declarationHash);
    event Attested(uint256 indexed id, address indexed attestor, bytes32 evidenceHash);
    event Released(uint256 indexed id, address indexed payee, uint256 amount);
    event RoundAdvanced(uint256 indexed id, uint256 round);
    event Frozen(uint256 indexed id, address indexed by);
    event Resumed(uint256 indexed id);
    event Refunded(uint256 indexed id, uint256 amount, string kind);
    event Withdrawn(uint256 indexed id, address indexed contributor, uint256 amount);

    error NotContributorOrNgo();
    error NotAttestor();
    error AlreadyAttested();
    error WrongState();
    error DeadlinePassed();
    error DeadlineNotPassed();
    error QuorumAlreadyMet();
    error BadQuorumPolicy();
    error BadOracle();
    error FreezeWindowNotElapsed();
    error DeclarationWindowNotElapsed();
    error FundingWindowNotElapsed();
    error ContributorCannotBeAttestor();
    error InvalidContribution();
    error NothingToWithdraw();

    function register(RegisterParams calldata p) external returns (uint256 id) {
        if (p.requiredMask == 0 || (p.requiredMask & ~(VOLUNTEER_BIT | CAMP_BIT)) != 0) {
            revert BadQuorumPolicy();
        }
        if (p.threshold < 1 || p.threshold > 2) revert BadQuorumPolicy();
        if (p.ctype == CType.DECLARATION_GATED && p.oracle == address(0)) revert BadOracle();
        if (p.ctype == CType.ROUTINE && p.oracle != address(0)) revert BadOracle();

        id = nextId++;
        Commitment storage c = commitments[id];
        c.ngo = p.ngo;
        c.payee = p.payee;
        c.volunteer = p.volunteer;
        c.camp = p.camp;
        c.oracle = p.oracle;
        c.ctype = p.ctype;
        c.regionId = p.regionId;
        c.amount = p.amount;
        c.token = p.token;
        c.termsHash = p.termsHash;
        c.duration = p.duration;
        c.declarationWindow = p.declarationWindow;
        c.freezeWindow = p.freezeWindow;
        c.requiredMask = p.requiredMask;
        c.threshold = p.threshold;
        c.state = State.Registered;
        c.registeredAt = uint64(block.timestamp);
        c.fundingWindow = p.fundingWindow;

        emit CommitmentRegistered(id, p.ngo, p.payee, p.ctype, p.regionId, p.amount);
    }

    /// @dev Anyone but the two attestors can contribute, in any amount up to
    /// the remaining gap — no allowlist, no pre-named funder. The evidence
    /// quorum (volunteer + camp) stays financially disinterested by
    /// construction: they can never also be a payer.
    /// ponytail: a contribution that would overshoot the target reverts
    /// rather than auto-capping + refunding the excess — the last
    /// contributor just sends a smaller amount. Add auto-capping if this
    /// becomes a real UX complaint.
    function contribute(uint256 id, uint256 amount) external {
        Commitment storage c = commitments[id];
        if (c.state != State.Registered) revert WrongState();
        if (msg.sender == c.volunteer || msg.sender == c.camp) revert ContributorCannotBeAttestor();
        if (amount == 0 || amount > c.amount - c.raised) revert InvalidContribution();

        if (c.raised == 0) c.funder = msg.sender;
        contributions[id][c.round][msg.sender] += amount;
        c.raised += amount;
        c.totalContributed += amount;
        c.token.safeTransferFrom(msg.sender, address(this), amount);
        emit Contributed(id, msg.sender, amount, c.raised);

        if (c.raised == c.amount) {
            c.fundedAt = uint64(block.timestamp);
            emit Funded(id, c.amount);
            if (c.ctype == CType.ROUTINE) {
                c.state = State.Open;
                c.openedAt = uint64(block.timestamp);
            } else {
                c.state = State.AwaitingDeclaration;
            }
        }
    }

    /// @dev Pull-based: a refunded commitment never sends anything by
    /// itself. Each contributor calls this once to claim their own share —
    /// no loop over contributors, so a refund can't fail because a crowd of
    /// small contributors would make a push-payout run out of gas. Scoped to
    /// the round that was actually refunded, so it can never touch a past
    /// round's already-released contributions.
    function withdrawContribution(uint256 id) external {
        Commitment storage c = commitments[id];
        if (c.state != State.Refunded) revert WrongState();
        uint256 amount = contributions[id][c.round][msg.sender];
        if (amount == 0) revert NothingToWithdraw();
        contributions[id][c.round][msg.sender] = 0;
        c.token.safeTransfer(msg.sender, amount);
        emit Withdrawn(id, msg.sender, amount);
    }

    /// @dev Permissionless like thaw(): a crowdfund that never reaches its
    /// target shouldn't lock contributor money forever just because there's
    /// no single funder left to call reclaim. Once fundingWindow elapses,
    /// anyone can flip it to Refunded so contributors can pull back what
    /// they put in. This round ends for good — it does not auto-reopen.
    function abandonIfUnderfunded(uint256 id) external {
        Commitment storage c = commitments[id];
        if (c.state != State.Registered) revert WrongState();
        if (block.timestamp <= c.registeredAt + c.fundingWindow) revert FundingWindowNotElapsed();
        _refund(id, c, "UNDERFUNDED");
    }

    /// @dev The declaration gates opening only — it never joins the delivery
    /// quorum (D9). `declarationHash` lands in the audit trail via the event.
    function poke(uint256 id) external {
        Commitment storage c = commitments[id];
        if (c.ctype != CType.DECLARATION_GATED) revert WrongState();
        if (c.state != State.AwaitingDeclaration) revert WrongState();
        if (!IDisasterOracle(c.oracle).isActive(c.regionId)) revert WrongState();

        c.state = State.Open;
        c.openedAt = uint64(block.timestamp);
        emit RoundOpened(id, IDisasterOracle(c.oracle).declarationHash(c.regionId));
    }

    function attest(uint256 id, bytes32 evidenceHash) external {
        Commitment storage c = commitments[id];
        if (msg.sender != c.volunteer && msg.sender != c.camp) revert NotAttestor();
        if (c.state != State.Open) revert WrongState();
        if (block.timestamp > c.openedAt + c.duration) revert DeadlinePassed();

        uint8 bit = msg.sender == c.volunteer ? VOLUNTEER_BIT : CAMP_BIT;
        if (c.attestMask & bit != 0) revert AlreadyAttested();
        c.attestMask |= bit;
        emit Attested(id, msg.sender, evidenceHash);

        if (_quorumMet(c)) _release(id, c);
    }

    function freeze(uint256 id) external {
        Commitment storage c = commitments[id];
        if (!_isContributor(id, msg.sender) && msg.sender != c.ngo) revert NotContributorOrNgo();
        if (c.state != State.Open) revert WrongState();
        if (_quorumMet(c)) revert QuorumAlreadyMet();

        c.state = State.Frozen;
        c.frozenAt = uint64(block.timestamp);
        emit Frozen(id, msg.sender);
    }

    /// @dev D8: freeze buys a pause, never a veto. Anyone can thaw once the
    /// pre-agreed freezeWindow elapses; the deadline is extended by exactly
    /// the time spent frozen.
    function thaw(uint256 id) external {
        Commitment storage c = commitments[id];
        if (c.state != State.Frozen) revert WrongState();
        if (block.timestamp <= c.frozenAt + c.freezeWindow) revert FreezeWindowNotElapsed();

        c.duration += uint64(block.timestamp) - c.frozenAt;
        c.state = State.Open;
        _clearVotes(c);
        emit Resumed(id);
    }

    /// @dev D5: casting one vote clears the caller's other vote. Any
    /// contributor to the current round (not just the first) can cast the
    /// contributor-side vote — safe because cancelling still requires the
    /// NGO to separately agree, so a single small contributor can never
    /// unilaterally cancel.
    function resume(uint256 id) external {
        Commitment storage c = commitments[id];
        if (c.state != State.Frozen) revert WrongState();
        bool isContributor = _isContributor(id, msg.sender);
        if (!isContributor && msg.sender != c.ngo) revert NotContributorOrNgo();

        if (isContributor) {
            c.contributorResume = true;
            c.contributorCancel = false;
        } else {
            c.ngoResume = true;
            c.ngoCancel = false;
        }

        if (c.contributorResume && c.ngoResume) {
            c.duration += uint64(block.timestamp) - c.frozenAt;
            c.state = State.Open;
            _clearVotes(c);
            emit Resumed(id);
        }
    }

    function cancel(uint256 id) external {
        Commitment storage c = commitments[id];
        if (c.state != State.Frozen) revert WrongState();
        bool isContributor = _isContributor(id, msg.sender);
        if (!isContributor && msg.sender != c.ngo) revert NotContributorOrNgo();

        if (isContributor) {
            c.contributorCancel = true;
            c.contributorResume = false;
        } else {
            c.ngoCancel = true;
            c.ngoResume = false;
        }

        if (c.contributorCancel && c.ngoCancel) _refund(id, c, "CANCELLED");
    }

    /// @dev Permissionless like thaw()/abandonIfUnderfunded(): there's no
    /// single funder left to gate this on, and triggering it doesn't pay the
    /// caller anything — it just unlocks withdrawContribution for everyone
    /// who put money into the current round.
    function reclaim(uint256 id) external {
        Commitment storage c = commitments[id];

        if (c.state == State.Open) {
            if (block.timestamp <= c.openedAt + c.duration) revert DeadlineNotPassed();
            if (_quorumMet(c)) revert QuorumAlreadyMet();
            _refund(id, c, "EXPIRED");
        } else if (c.state == State.AwaitingDeclaration) {
            if (block.timestamp <= c.fundedAt + c.declarationWindow) {
                revert DeclarationWindowNotElapsed();
            }
            _refund(id, c, "DECLARATION_EXPIRED");
        } else {
            revert WrongState();
        }
    }

    function _isContributor(uint256 id, address who) internal view returns (bool) {
        Commitment storage c = commitments[id];
        return contributions[id][c.round][who] > 0;
    }

    function _quorumMet(Commitment storage c) internal view returns (bool) {
        uint8 mask = c.attestMask;
        uint8 count = (mask & 1) + ((mask >> 1) & 1);
        return (mask & c.requiredMask) == c.requiredMask && count >= c.threshold;
    }

    /// @dev Pays out the round, then immediately reopens the commitment for
    /// the next one — an ongoing disaster keeps needing relief after one
    /// verified delivery. Round-scoped state resets; past rounds' entries in
    /// `contributions` are left untouched as an immutable per-round ledger,
    /// never reused.
    function _release(uint256 id, Commitment storage c) internal {
        c.totalReleased += c.amount;
        c.token.safeTransfer(c.payee, c.amount);
        emit Released(id, c.payee, c.amount);

        c.round += 1;
        c.raised = 0;
        c.attestMask = 0;
        c.fundedAt = 0;
        c.openedAt = 0;
        c.registeredAt = uint64(block.timestamp);
        c.funder = address(0);
        c.state = State.Registered;
        emit RoundAdvanced(id, c.round);
    }

    /// @dev Ends the current round for good — no auto-reopen. Contributors
    /// to this exact round pull their own share via withdrawContribution;
    /// nothing here touches any other round's ledger.
    function _refund(uint256 id, Commitment storage c, string memory kind) internal {
        c.state = State.Refunded;
        emit Refunded(id, c.raised, kind);
    }

    function _clearVotes(Commitment storage c) internal {
        c.contributorResume = false;
        c.ngoResume = false;
        c.contributorCancel = false;
        c.ngoCancel = false;
    }
}
