# DDRP — Verified Relief Escrow

**Money that releases itself when people who don't trust each other agree it should.**

Disaster relief money moves slowly because it has to pass through a party
someone doesn't trust: the funder wants proof before releasing, the NGO wants
paid without months of paperwork, and nobody wants the outcome to depend on
one organization's private spreadsheet. DDRP replaces that single point of
trust with a **quorum**.

DDRP locks a relief budget in an escrow contract on **Base** and pays it out
only when a field volunteer *and* the receiving camp independently confirm
delivery on-chain. **Chainlink CRE** can gate *when* a disaster-relief round
is even allowed to open — proving a disaster is real — but it never gets a
vote on whether delivery happened; that's a human call, always. **ENS** gives
every funder, NGO, volunteer, and camp a human-readable identity, and **The
Graph** indexes the entire commitment → attestation → payout trail into a
public dashboard any donor or journalist can query — no permission needed,
no spreadsheet requested.

No party in this flow — not the funder, not the NGO, not the oracle — holds
an override key. The contract only ever *executes* a policy the funder and
NGO agreed to in advance; it never decides fund allocation on its own.

## Status

**Live on Base Sepolia.** Contracts, oracle, and subgraph are deployed;
frontend ships to Vercel. 33/33 contract tests passing.

| Piece | Address / URL |
|---|---|
| `DDRPEscrow` | `0xe6c7E14CC0746dc72ba4F0494f4870ba87F8b5da` |
| `DisasterOracle` | `0x2Abab414Ff2ECE486F654F3E564c20E8d1cca1eE` |
| Subgraph | The Graph Studio (`ddrp`) |
| Live demo | https://ddrp-verified-relief-escrow.vercel.app |

## How it works

```
                         ┌─────────────────────┐
   CRE workflow  ───────▶│   DisasterOracle     │  (write-only; can flip
   (or simulate-cre.ts)  │  isActive(regionId)  │   a declaration flag,
                         └──────────┬───────────┘   never move funds)
                                    │ read
                                    ▼
   funder ──fund──▶ ┌─────────────────────────────┐
   volunteer ─┐      │        DDRPEscrow            │──release──▶ payee (NGO)
   camp ──────┴─attest▶ (quorum-gated state machine) │──refund───▶ funder
                     └───────────────┬───────────────┘
                                     │ events
                                     ▼
                         ┌─────────────────────┐
                         │   Subgraph (Studio)   │──▶ public dashboard
                         │  Commitment/          │    + audit playground
                         │  Attestation/         │
                         │  Settlement           │
                         └─────────────────────┘
```

A commitment is registered up front — *"NGO X delivers Y relief kits to Camp
Z, verified by volunteer + camp attestation"* — before any money moves. Two
commitment types cover both cases that matter:

- **ROUTINE** — opens as soon as it's funded. This is the year-round rail:
  pre-monsoon kit procurement, run every season, proving the system works
  long before a disaster ever hits.
- **DECLARATION_GATED** — sits locked in `AwaitingDeclaration` until
  Chainlink CRE confirms a real disaster declaration for that region. The
  oracle only ever *opens the door*; humans still have to walk through it
  before money moves. The declaration itself never counts toward the
  delivery quorum — it just unlocks the round and lands in the audit trail.

Release requires both the volunteer *and* the camp to attest — a 2-of-2
human quorum fixed at registration, same as the amount and the deadline.
There's no admin key anywhere in the system: the only privileged address is
the oracle's forwarder, and all it can ever do is flip a declaration flag.
Funds can only ever move to the payee (on quorum) or back to the funder (on
timeout or a funder+NGO co-signed cancel) — never anywhere else, and never
unilaterally.

The commitment detail page reads the chain directly (wagmi
`useReadContract` + `useWatchContractEvent`), so an attestation and the
payout it triggers show up in the same block — no indexing lag on the page
that matters most.

## Repo layout

| Path | What it is |
|---|---|
| `contracts/` | Foundry project: `DDRPEscrow.sol`, `DisasterOracle.sol`, `MockUSDC.sol`, 33 tests, deploy script |
| `scripts/` | `simulate-cre.ts` (CRE fallback), `seed.ts` (demo data) |
| `subgraph/` | `schema.graphql`, mappings, deployed manifest |
| `frontend/` | Next.js + wagmi/viem + RainbowKit dashboard and commitment detail page |

## What's real vs. simulated

Being upfront about this matters more than pretending everything is finished:

| Piece | Status |
|---|---|
| Escrow state machine — quorum logic, freeze/thaw, refunds | **Real.** 33 tests cover every money path; full flow verified end-to-end on-chain. |
| `DisasterOracle` | **Real, deployed.** The only privileged address in the whole protocol — and all it can do is flip a declaration flag. |
| Chainlink CRE disaster feed | **Simulated, clearly labeled.** `scripts/simulate-cre.ts` submits the exact `setDeclaration` call a real CRE forwarder would make. Swapping in live CRE only changes the forwarder address — the contract interface doesn't move. |
| GPS + photo delivery evidence | **Simulated, clearly labeled.** A mock evidence payload gets a real `keccak256` hash submitted on-chain; the file itself isn't IPFS-pinned yet. |
| ENS identity | **Real, testnet.** Live ENS resolution via wagmi on Ethereum Sepolia, with an "unverified" badge as fallback. |
| The Graph | **Real**, deployed to Subgraph Studio. |

## Try it

```bash
# Contracts
cd contracts && forge test        # 33/33 passing
cd contracts && forge build       # compiles clean (via-ir)

# Subgraph
cd subgraph && npm run codegen && npm run build

# Frontend
cd frontend && npm run build && npm run lint
```

Or just open the [live demo](https://ddrp-verified-relief-escrow.vercel.app) — the dashboard shows
one `ROUTINE` and one `DECLARATION_GATED` commitment seeded on Base Sepolia.

## Demo walkthrough

Four wallet roles: **funder / NGO / volunteer / camp** — notice the NGO
never holds an attestor key.

1. Open the **gated** commitment, stuck in `AwaitingDeclaration`. The funder
   approved this before the flood; nobody can open it early.
2. Flip the disaster declaration (`scripts/simulate-cre.ts`, or a real CRE
   workflow) → the round opens, carrying the declaration hash on-chain.
3. **Volunteer** attests with delivery evidence → 1 of 2.
4. **Camp** attests → release fires in the *same transaction* → payee
   balance moves, visible on BaseScan.
5. Open the Graph Studio playground and independently verify a settlement —
   no party in this flow runs that database.
6. Point at the **routine** commitment: same rails, no disaster needed —
   proof the system works every season, not just in an emergency.

## Deliberately not built

Milestone/tranche releases, partial delivery, IPFS evidence pinning, EAS
attestations, an on-chain party registry, any admin override key,
attestor-collusion resistance beyond funder approval of the attestor set at
registration. Keeping the surface area small is the point — every one of
those adds a party you'd have to trust, or a v2 problem (stake/slash,
tranches) that doesn't change the core release logic.

## The honest failure case

This design bets on a real, structural trust conflict between funder, NGO,
and attestors that no single database can resolve. If it turns out an NGO's
actual pain point is donor paperwork rather than release-authority disputes,
that bet doesn't pay off at the scale of one NGO's own procurement — the
idea needs a genuine multi-NGO, multi-funder pilot to prove out. That pilot
hasn't happened yet; this build proves the rails work, not that the market
does.
