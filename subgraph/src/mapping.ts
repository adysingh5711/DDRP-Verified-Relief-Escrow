import { BigInt } from "@graphprotocol/graph-ts";
import {
  Attested,
  CommitmentRegistered,
  DDRPEscrow,
  Frozen,
  Funded,
  Refunded,
  Released,
  Resumed,
  RoundOpened,
} from "../generated/DDRPEscrow/DDRPEscrow";
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { DeclarationSet } from "../generated/DisasterOracle/DisasterOracle";
import { Commitment, Attestation, Settlement } from "../generated/schema";

const CTYPE_NAMES = ["ROUTINE", "DECLARATION_GATED"];

function loadCommitment(id: BigInt): Commitment {
  let c = Commitment.load(id.toString());
  if (c == null) throw new Error("Commitment not found: " + id.toString());
  return c as Commitment;
}

export function handleCommitmentRegistered(event: CommitmentRegistered): void {
  // requiredMask/threshold/duration/declarationWindow/freezeWindow are
  // registration-time policy that never appears in any event payload, so
  // the mapping reads them back once via the same `commitments(id)` view
  // the contract itself uses — a single eth_call at registration time, not
  // a recurring dependency.
  let onchain = DDRPEscrow.bind(event.address).commitments(event.params.id);

  let c = new Commitment(event.params.id.toString());
  c.funder = event.params.funder;
  c.ngo = event.params.ngo;
  c.payee = event.params.payee;
  c.ctype = CTYPE_NAMES[event.params.ctype];
  c.state = "Registered";
  c.amount = event.params.amount;
  c.regionId = event.params.regionId;
  c.termsHash = onchain.value10; // not part of the event payload; read back like requiredMask/threshold/duration
  c.requiredMask = onchain.value19;
  c.threshold = onchain.value20;
  c.duration = onchain.value11;
  c.save();
}

export function handleFunded(event: Funded): void {
  let c = loadCommitment(event.params.id);
  // Backfills the real funder for open commitments (registered with
  // funder == address(0)); a no-op for pre-named funders since only the
  // matching address could have gotten this far.
  c.funder = event.transaction.from;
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
  let c = loadCommitment(event.params.id);
  c.state = "Released";
  c.save();

  let s = new Settlement(event.params.id.toString());
  s.commitment = c.id;
  s.kind = "RELEASED";
  s.to = event.params.payee;
  s.amount = event.params.amount;
  s.timestamp = event.block.timestamp;
  s.txHash = event.transaction.hash;
  s.save();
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
  // frozen (#10: a stale deadline here would mislead the funder's reclaim
  // timing on the dashboard).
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
  let c = loadCommitment(event.params.id);
  c.state = "Refunded";
  c.save();

  let s = new Settlement(event.params.id.toString());
  s.commitment = c.id;
  s.kind = event.params.kind; // EXPIRED | DECLARATION_EXPIRED | CANCELLED
  s.to = event.params.funder;
  s.amount = event.params.amount;
  s.timestamp = event.block.timestamp;
  s.txHash = event.transaction.hash;
  s.save();
}

// The oracle's raw DeclarationSet is intentionally not written to any
// entity: the escrow's own RoundOpened event already carries the
// commitment id + declarationHash, which is the audit-trail record that
// matters (D9 — the declaration gates opening, it never joins the
// delivery quorum). This handler exists only so the oracle contract is
// indexed and directly queryable if that's ever needed.
export function handleDeclarationSet(event: DeclarationSet): void {}
