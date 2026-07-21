import { Address, BigInt } from "@graphprotocol/graph-ts";
import {
  Attested,
  CommitmentRegistered,
  Contributed,
  DDRPEscrow,
  Frozen,
  Funded,
  Refunded,
  Released,
  Resumed,
  RoundAdvanced,
  RoundOpened,
  Withdrawn,
} from "../generated/DDRPEscrow/DDRPEscrow";
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { DeclarationSet } from "../generated/DisasterOracle/DisasterOracle";
import { Commitment, Attestation, Contribution, Withdrawal, Settlement } from "../generated/schema";

const CTYPE_NAMES = ["ROUTINE", "DECLARATION_GATED"];

function loadCommitment(id: BigInt): Commitment {
  let c = Commitment.load(id.toString());
  if (c == null) throw new Error("Commitment not found: " + id.toString());
  return c as Commitment;
}

export function handleCommitmentRegistered(event: CommitmentRegistered): void {
  // registeredAt/fundingWindow/requiredMask/threshold/duration/termsHash are
  // registration-time policy that never appears in any event payload, so
  // the mapping reads them back once via the same `commitments(id)` view
  // the contract itself uses — a single eth_call at registration time, not
  // a recurring dependency.
  let onchain = DDRPEscrow.bind(event.address).commitments(event.params.id);

  let c = new Commitment(event.params.id.toString());
  c.funder = Address.zero(); // no funder is named at registration anymore — set on the round's first Contributed event
  c.ngo = event.params.ngo;
  c.payee = event.params.payee;
  c.ctype = CTYPE_NAMES[event.params.ctype];
  c.state = "Registered";
  c.round = BigInt.fromI32(0);
  c.amount = event.params.amount;
  c.raised = BigInt.fromI32(0);
  c.totalContributed = BigInt.fromI32(0);
  c.totalReleased = BigInt.fromI32(0);
  c.regionId = event.params.regionId;
  c.termsHash = onchain.value10; // not part of the event payload; read back like requiredMask/threshold/duration
  c.requiredMask = onchain.value19;
  c.threshold = onchain.value20;
  c.duration = onchain.value11;
  c.registeredAt = onchain.value26;
  c.fundingWindow = onchain.value27;
  c.save();
}

export function handleContributed(event: Contributed): void {
  let c = loadCommitment(event.params.id);
  if (c.raised.equals(BigInt.fromI32(0))) {
    c.funder = event.params.contributor; // first contributor of this round, display-only
  }
  c.raised = event.params.raised;
  c.totalContributed = c.totalContributed.plus(event.params.amount);
  c.save();

  let contributionId =
    event.params.id.toString() + "-" + event.transaction.hash.toHexString() + "-" + event.logIndex.toString();
  let contribution = new Contribution(contributionId);
  contribution.commitment = c.id;
  contribution.round = c.round;
  contribution.contributor = event.params.contributor;
  contribution.amount = event.params.amount;
  contribution.raisedAfter = event.params.raised;
  contribution.timestamp = event.block.timestamp;
  contribution.txHash = event.transaction.hash;
  contribution.save();
}

export function handleFunded(event: Funded): void {
  let c = loadCommitment(event.params.id);
  c.fundedAt = event.block.timestamp;
  if (c.ctype == "ROUTINE") {
    c.state = "Open";
    c.openedAt = event.block.timestamp;
    c.deadline = event.block.timestamp.plus(c.duration);
  } else {
    c.state = "AwaitingDeclaration";
  }
  c.save();
}

export function handleRoundOpened(event: RoundOpened): void {
  let c = loadCommitment(event.params.id);
  c.state = "Open";
  c.openedAt = event.block.timestamp;
  c.deadline = event.block.timestamp.plus(c.duration);
  c.declarationHash = event.params.declarationHash;
  c.save();
}

export function handleAttested(event: Attested): void {
  let c = loadCommitment(event.params.id);
  let attestationId = event.params.id.toString() + "-" + event.params.attestor.toHexString();
  let a = new Attestation(attestationId);
  a.commitment = c.id;
  a.attestor = event.params.attestor;
  a.evidenceHash = event.params.evidenceHash;
  a.timestamp = event.block.timestamp;
  a.txHash = event.transaction.hash;
  a.save();
}

export function handleReleased(event: Released): void {
  // Runs before handleRoundAdvanced for the same tx (event emission order in
  // _release()), so `c.round` here is still the round that just released —
  // that's the round the Settlement belongs to.
  let c = loadCommitment(event.params.id);
  c.state = "Released";
  c.totalReleased = c.totalReleased.plus(event.params.amount);
  c.save();

  let s = new Settlement(event.params.id.toString() + "-" + c.round.toString());
  s.commitment = c.id;
  s.round = c.round;
  s.kind = "RELEASED";
  s.to = event.params.payee;
  s.amount = event.params.amount;
  s.timestamp = event.block.timestamp;
  s.txHash = event.transaction.hash;
  s.save();
}

export function handleRoundAdvanced(event: RoundAdvanced): void {
  // A release doesn't end a commitment — it reopens it for the next round.
  // Round-scoped fields reset here; totalContributed/totalReleased and the
  // Contribution/Withdrawal/Settlement history are untouched.
  let c = loadCommitment(event.params.id);
  c.round = event.params.round;
  c.raised = BigInt.fromI32(0);
  c.funder = Address.zero();
  c.fundedAt = null;
  c.openedAt = null;
  c.deadline = null;
  c.registeredAt = event.block.timestamp;
  c.state = "Registered";
  c.save();
}

export function handleFrozen(event: Frozen): void {
  let c = loadCommitment(event.params.id);
  c.state = "Frozen";
  c.frozenAt = event.block.timestamp;
  c.save();
}

export function handleResumed(event: Resumed): void {
  // Covers both co-signed resume() and D8 auto-thaw() — both land on the
  // Resumed event and both extend the deadline by exactly the time spent
  // frozen (#10: a stale deadline here would mislead the dashboard's
  // reclaim timing).
  let c = loadCommitment(event.params.id);
  if (c.frozenAt !== null && c.deadline !== null) {
    let pausedFor = event.block.timestamp.minus(c.frozenAt as BigInt);
    c.deadline = (c.deadline as BigInt).plus(pausedFor);
  }
  c.state = "Open";
  c.frozenAt = null;
  c.save();
}

export function handleRefunded(event: Refunded): void {
  // Marks the pool as withdrawable — it does not mean every contributor
  // has been paid. Each contributor's actual payout lands as its own
  // Withdrawal entity via handleWithdrawn. This round ends for good — no
  // RoundAdvanced follows a refund.
  let c = loadCommitment(event.params.id);
  c.state = "Refunded";
  c.refundKind = event.params.kind;
  c.refundedAt = event.block.timestamp;
  c.save();
}

export function handleWithdrawn(event: Withdrawn): void {
  let c = loadCommitment(event.params.id);
  let w = new Withdrawal(event.params.id.toString() + "-" + event.params.contributor.toHexString());
  w.commitment = c.id;
  w.round = c.round;
  w.contributor = event.params.contributor;
  w.amount = event.params.amount;
  w.timestamp = event.block.timestamp;
  w.txHash = event.transaction.hash;
  w.save();
}

// The oracle's raw DeclarationSet is intentionally not written to any
// entity: the escrow's own RoundOpened event already carries the
// commitment id + declarationHash, which is the audit-trail record that
// matters (D9 — the declaration gates opening, it never joins the
// delivery quorum). This handler exists only so the oracle contract is
// indexed and directly queryable if that's ever needed.
export function handleDeclarationSet(event: DeclarationSet): void {}
