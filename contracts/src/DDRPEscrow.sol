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
/// funds. Every fund movement in this contract happens in exactly two
/// places: `_release` and `_refund`.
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
        address funder;
        address ngo;
        address payee; // ngo or supplier
        address volunteer;
        address camp;
        address oracle; // D10: per-commitment DisasterOracle; zero for ROUTINE
        CType ctype;
        bytes32 regionId;
        uint256 amount;
        IERC20 token;
        bytes32 termsHash;
        uint64 duration; // deadline = openedAt + duration
        uint64 declarationWindow; // D3: max wait in AwaitingDeclaration, from fundedAt
        uint64 freezeWindow; // D8: max pause length before anyone can thaw
        uint64 fundedAt;
        uint64 openedAt;
        uint64 frozenAt;
        State state;
        uint8 attestMask; // D9: humans only
        uint8 requiredMask; // D2: attestors that MUST sign
        uint8 threshold; // D2: total attestations needed
        bool funderResume;
        bool ngoResume;
        bool funderCancel;
        bool ngoCancel;
    }

    struct RegisterParams {
        address funder;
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
        uint8 requiredMask;
        uint8 threshold;
    }

    uint256 public nextId;
    mapping(uint256 => Commitment) public commitments;

    event CommitmentRegistered(
        uint256 indexed id, address indexed funder, address indexed ngo, address payee, CType ctype, bytes32 regionId, uint256 amount
    );
    event Funded(uint256 indexed id, uint256 amount);
    event RoundOpened(uint256 indexed id, bytes32 declarationHash);
    event Attested(uint256 indexed id, address indexed attestor, bytes32 evidenceHash);
    event Released(uint256 indexed id, address indexed payee, uint256 amount);
    event Frozen(uint256 indexed id, address indexed by);
    event Resumed(uint256 indexed id);
    event Refunded(uint256 indexed id, address indexed funder, uint256 amount, string kind);

    error NotFunder();
    error NotFunderOrNgo();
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

    function register(RegisterParams calldata p) external returns (uint256 id) {
        if (p.volunteer == p.funder || p.camp == p.funder) revert BadQuorumPolicy();
        if (p.requiredMask == 0 || (p.requiredMask & ~(VOLUNTEER_BIT | CAMP_BIT)) != 0) {
            revert BadQuorumPolicy();
        }
        if (p.threshold < 1 || p.threshold > 2) revert BadQuorumPolicy();
        if (p.ctype == CType.DECLARATION_GATED && p.oracle == address(0)) revert BadOracle();
        if (p.ctype == CType.ROUTINE && p.oracle != address(0)) revert BadOracle();

        id = nextId++;
        Commitment storage c = commitments[id];
        c.funder = p.funder;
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

        emit CommitmentRegistered(id, p.funder, p.ngo, p.payee, p.ctype, p.regionId, p.amount);
    }

    /// @dev Funding IS the funder's approval of the attestor set + quorum policy.
    /// Registering with funder == address(0) makes the commitment open: the
    /// first caller to fund it becomes the funder of record (and inherits
    /// freeze/cancel/reclaim rights) — lets an individual support the cause
    /// without being named at registration time.
    function fund(uint256 id) external {
        Commitment storage c = commitments[id];
        if (c.funder == address(0)) {
            c.funder = msg.sender;
        } else if (msg.sender != c.funder) {
            revert NotFunder();
        }
        if (c.state != State.Registered) revert WrongState();

        c.token.safeTransferFrom(msg.sender, address(this), c.amount);
        c.fundedAt = uint64(block.timestamp);
        emit Funded(id, c.amount);

        if (c.ctype == CType.ROUTINE) {
            c.state = State.Open;
            c.openedAt = uint64(block.timestamp);
        } else {
            c.state = State.AwaitingDeclaration;
        }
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
        if (msg.sender != c.funder && msg.sender != c.ngo) revert NotFunderOrNgo();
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

    /// @dev D5: casting one vote clears the caller's other vote.
    function resume(uint256 id) external {
        Commitment storage c = commitments[id];
        if (c.state != State.Frozen) revert WrongState();
        if (msg.sender != c.funder && msg.sender != c.ngo) revert NotFunderOrNgo();

        if (msg.sender == c.funder) {
            c.funderResume = true;
            c.funderCancel = false;
        } else {
            c.ngoResume = true;
            c.ngoCancel = false;
        }

        if (c.funderResume && c.ngoResume) {
            c.duration += uint64(block.timestamp) - c.frozenAt;
            c.state = State.Open;
            _clearVotes(c);
            emit Resumed(id);
        }
    }

    function cancel(uint256 id) external {
        Commitment storage c = commitments[id];
        if (c.state != State.Frozen) revert WrongState();
        if (msg.sender != c.funder && msg.sender != c.ngo) revert NotFunderOrNgo();

        if (msg.sender == c.funder) {
            c.funderCancel = true;
            c.funderResume = false;
        } else {
            c.ngoCancel = true;
            c.ngoResume = false;
        }

        if (c.funderCancel && c.ngoCancel) _refund(id, c, "CANCELLED");
    }

    function reclaim(uint256 id) external {
        Commitment storage c = commitments[id];
        if (msg.sender != c.funder) revert NotFunder();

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

    function _quorumMet(Commitment storage c) internal view returns (bool) {
        uint8 mask = c.attestMask;
        uint8 count = (mask & 1) + ((mask >> 1) & 1);
        return (mask & c.requiredMask) == c.requiredMask && count >= c.threshold;
    }

    function _release(uint256 id, Commitment storage c) internal {
        c.state = State.Released;
        c.token.safeTransfer(c.payee, c.amount);
        emit Released(id, c.payee, c.amount);
    }

    function _refund(uint256 id, Commitment storage c, string memory kind) internal {
        c.state = State.Refunded;
        c.token.safeTransfer(c.funder, c.amount);
        emit Refunded(id, c.funder, c.amount, kind);
    }

    function _clearVotes(Commitment storage c) internal {
        c.funderResume = false;
        c.ngoResume = false;
        c.funderCancel = false;
        c.ngoCancel = false;
    }
}
