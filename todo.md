# DDRP v2 — Build TODO

Source of truth: `idea.md` §8 (gap fills) + design doc `~/.gstack/projects/RemixAIHackathon/aditya-main-design-20260711-182800.md`.
Rule for every task: ship the demo path first, label every simulation as simulated.

Locked decisions (don't re-litigate mid-build):
- Foundry + Solidity, Base Sepolia, immutable contract, no owner/admin key.
- Token: Base Sepolia USDC `0x036CbD53842c5426634e7929541eC2318f3dCF7e`; `MockUSDC` fallback.
- Two commitment types: `ROUTINE` (2-of-2 human) and `DECLARATION_GATED` (2-of-3 incl. oracle-adapter).
- Refunds are never unilateral: deadline-expiry (quorum < 2) or funder+NGO co-signed cancel from Frozen. Freeze pauses the deadline clock.
- ENS = lookup/labeling in UI, not subname issuance. Evidence = keccak256 hash on-chain, file off-chain.

---

## Phase 0 — Setup (~1h)

- [ ] `git init`, commit `idea.md` + `todo.md`
- [ ] `forge init contracts` (Foundry), add OpenZeppelin (`forge install OpenZeppelin/openzeppelin-contracts`)
- [ ] Create Base Sepolia wallets: **deployer, funder, ngo, volunteer, camp** (5 keys — write down which is which; you'll need them as separate browser profiles for the demo)
- [ ] Fund deployer + funder with Base Sepolia ETH (faucet) and testnet USDC (Circle faucet)
  - Decision point: if USDC faucet is dead/rate-limited → deploy `MockUSDC` (plain OZ ERC20 with public `mint`) and use it everywhere. Don't burn >30 min on faucets.
- [ ] `.env` with the 5 keys + Base Sepolia RPC (`https://sepolia.base.org`); `.gitignore` it

## Phase 1 — Contracts (core, day 1)

- [ ] `DisasterOracle.sol` — tiny, deployed first so escrow can reference it

```solidity
contract DisasterOracle {
    address public immutable creForwarder;      // only privileged key in the system
    mapping(bytes32 => bool) public isActive;   // regionId => declared
    mapping(bytes32 => bytes32) public declarationHash; // regionId => hash of source record

    constructor(address _forwarder) { creForwarder = _forwarder; }

    function setDeclaration(bytes32 regionId, bool active, bytes32 recordHash) external {
        require(msg.sender == creForwarder);
        isActive[regionId] = active;
        declarationHash[regionId] = recordHash;
        emit DeclarationSet(regionId, active, recordHash);
    }
}
```

- [ ] `DDRPEscrow.sol` — single contract, commitments as structs

```solidity
enum CType { ROUTINE, DECLARATION_GATED }
enum State { Registered, Funded, AwaitingDeclaration, Open, Released, Frozen, Refunded }

struct Commitment {
    address funder; address ngo; address payee;        // payee = ngo or supplier
    address volunteer; address camp;                   // human attestors (funder-approved)
    CType ctype; bytes32 regionId;
    uint256 amount; IERC20 token;
    bytes32 termsHash;              // hash of "500 kits to Camp Y for ₹Z" doc
    uint64 duration;                // deadline = openedAt + duration (clock starts at Open)
    uint64 openedAt; uint64 frozenAt;
    State state;
    uint8 attestMask;               // bit0 volunteer, bit1 camp, bit2 oracle
    bool funderCancel; bool ngoCancel;  // co-sign flags for mutual cancel / resume
}
```

State transitions (pseudocode — implement each as its own function + event):

```
register(c)                    -> Registered   (anyone assembles; funder/ngo/attestors fixed here)
fund(id)          [funder]     -> pulls USDC via transferFrom
                                  ROUTINE            -> Open   (openedAt = now)
                                  DECLARATION_GATED  -> AwaitingDeclaration
poke(id)          [anyone]     -> if AwaitingDeclaration && oracle.isActive(regionId)
                                  -> Open (openedAt = now), auto-set oracle attest bit
                                     with evidenceHash = oracle.declarationHash(regionId)
attest(id, hash)  [vol|camp]   -> require state == Open && now <= openedAt + duration
                                  set bit once per attestor, emit Attested(attestor, hash)
                                  if popcount(attestMask) >= 2 -> _release(id)
_release(id)                   -> token.transfer(payee, amount); state = Released
freeze(id)        [funder|ngo] -> require Open && quorum not reached
                                  state = Frozen; frozenAt = now  // deadline clock pauses
resume(id)        [funder&ngo] -> both must call; duration += (now - frozenAt); state = Open
cancel(id)        [funder&ngo] -> both must call from Frozen; refund funder; state = Refunded
reclaim(id)       [funder]     -> require Open && now > openedAt + duration && quorum < 2
                                  refund funder; state = Refunded (the "Expired" path)
```

  - Invariants to encode as require()s: attestor can't be funder; each attestor attests once; no function moves funds except `_release`, `cancel`, `reclaim`; contract has **no owner**.
- [ ] Events exactly as spec'd (subgraph depends on them): `PartyRegistered, CommitmentRegistered, Funded, RoundOpened, Attested, Released, Frozen, Resumed, Refunded`
- [ ] Party registry (can live in the escrow contract): `registerParty(address, string ensName, string role)` → `PartyRegistered`. UI marks names it can't verify on mainnet ENS as "unverified".
- [ ] Foundry tests — the one runnable check per non-trivial path:
  - [ ] happy path ROUTINE: fund → 2 human attests → payee balance increases
  - [ ] happy path GATED: fund → poke fails → oracle flips → poke opens + oracle bit set → 1 human attest → released
  - [ ] freeze blocks attest; funder alone cannot cancel; funder+ngo cancel refunds
  - [ ] reclaim fails before deadline, succeeds after with 1 attestation; resume extends deadline by frozen time
  - [ ] second attest by same attestor reverts; funder-as-attestor registration reverts
- [ ] `forge script` deploy to Base Sepolia (DisasterOracle first, forwarder = deployer for now), verify both on BaseScan
- [ ] Smoke-test the whole flow once with `cast` before touching any frontend

## Phase 2 — Chainlink CRE leg (day 1–2, timebox: half a day)

- [ ] Stand up mock declaration endpoint: one static JSON (Vercel edge function or even a gist): `{ "regionId": "IN-TG-warangal", "declared": true, "source": "IMD-mock", "issuedAt": ... }`
- [ ] Attempt real CRE: scaffold workflow from Chainlink CRE starter kit — cron trigger → HTTP fetch mock endpoint → onchain write to `DisasterOracle.setDeclaration` (forwarder = CRE forwarder address; redeploy oracle with it)
- [ ] **Fallback (pre-written, not improvised):** `scripts/simulate-cre.ts` — fetches the same endpoint, signs `setDeclaration` from the forwarder key. README + demo label it "CRE simulation — same contract interface"
- [ ] Decision point at the timebox: if the CRE toolchain isn't writing on-chain within ~4h of effort, ship the fallback and move on. The contract interface is identical either way — this is why `DisasterOracle` exists as a seam.

## Phase 3 — Subgraph (day 2, ~3h)

- [ ] `graph init` → Subgraph Studio, network `base-sepolia`, source = escrow + oracle addresses
- [ ] `schema.graphql`:

```graphql
type Party @entity { id: ID!            # address
  ensName: String! role: String! }
type Commitment @entity { id: ID!       # commitmentId
  funder: Party! ngo: Party! payee: Bytes!
  ctype: String! state: String! amount: BigInt! regionId: Bytes!
  termsHash: Bytes! openedAt: BigInt deadline: BigInt
  attestations: [Attestation!]! @derivedFrom(field: "commitment")
  settlement: Settlement }
type Attestation @entity(immutable: true) { id: ID!
  commitment: Commitment! attestor: Bytes! evidenceHash: Bytes! timestamp: BigInt! }
type Settlement @entity(immutable: true) { id: ID!
  commitment: Commitment! kind: String!  # RELEASED | REFUNDED
  to: Bytes! amount: BigInt! timestamp: BigInt! txHash: Bytes! }
```

- [ ] Mappings: one handler per event; `state` mirrors the enum as string
- [ ] Deploy to Studio; verify in the playground with the money query — this exact query is the demo's audit moment:

```graphql
{ commitments { id state amount funder { ensName } ngo { ensName }
    attestations { attestor evidenceHash timestamp }
    settlement { kind to amount txHash } } }
```

## Phase 4 — Frontend (day 2–3)

- [ ] Next.js + wagmi/viem + RainbowKit, chain = Base Sepolia. Data reads from **the subgraph** (not RPC) — the dashboard being independently queryable IS the pitch; only writes go through wagmi
- [ ] Pages (keep to 3):
  - [ ] `/` dashboard — commitment list + lifecycle timeline (Registered → … → Released) rendered from subgraph; ₹ conversion display-only; "unverified" badge on non-mainnet-ENS names
  - [ ] `/commitment/[id]` — detail: parties, terms hash, attestation log with evidence hashes linking to BaseScan events, freeze/cancel/reclaim buttons (only enabled for the connected role)
  - [ ] `/attest/[id]` — volunteer/camp view: mock photo+GPS upload → client-side keccak256 → `attest(id, hash)`. Label: "evidence simulated — hash is real, storage is local"
- [ ] Role detection: connected address matched against commitment fields → show only that party's actions (this makes the 3-browser-profile demo legible)
- [ ] Seed script: registers parties, creates 1 ROUTINE + 1 GATED commitment, funds both — so the demo never starts from a blank screen
- [ ] Deploy to Vercel

## Phase 5 — Demo & submission (day 3)

- [ ] 3-minute script, rehearsed with three browser profiles (funder / NGO+volunteer / camp):
  1. Dashboard: funded ROUTINE commitment, escrow balance visible on BaseScan (30s)
  2. Volunteer attests (photo → hash → tx). State: 1/2 (45s)
  3. Camp attests → **auto-release fires in the same tx** → payee balance jump on BaseScan (45s)
  4. Graph playground: run the audit query live — "no party in this flow runs this database" (30s)
  5. GATED commitment stuck in AwaitingDeclaration → CRE (or labeled sim) flips declaration → poke opens it (30s)
- [ ] README: what's real vs simulated table (lift from idea.md §5), architecture diagram, deployed addresses, the failure criterion from idea.md §6 stated honestly
- [ ] Verify contracts on BaseScan, links in README
- [ ] Dry-run the full demo once on a clean machine/profile

## Cut order if time runs out (cut from the bottom, never the top)

1. Contract + tests + deploy (without this there is nothing)
2. Subgraph + audit query (the transparency story)
3. Minimal frontend (even just `/` + `/attest`)
4. CRE real workflow (fallback sim is pre-approved)
5. Freeze/resume UI (contract has it; demoing it is optional)
6. Seed data polish, ENS mainnet verification badge

## Explicitly NOT building (from idea.md §8.6)

Milestones/tranches, partial delivery, IPFS, EAS, real ddrp.eth subnames, upgradability, zkVerify, x402, any admin/override key.
