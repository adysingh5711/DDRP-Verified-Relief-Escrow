# DDRP v2 — Build TODO

Source of truth: `idea.md` §8 (gap fills) + design doc `~/.gstack/projects/RemixAIHackathon/aditya-main-design-20260711-182800.md`.
Rule for every task: ship the demo path first, label every simulation as simulated.

Locked decisions (don't re-litigate mid-build; D-refs = /plan-eng-review 2026-07-11):
- Foundry + Solidity, Base Sepolia, immutable contract, no owner/admin key.
- Token: Base Sepolia USDC `0x036CbD53842c5426634e7929541eC2318f3dCF7e` (verified on BaseScan/Circle); `MockUSDC` fallback.
- Two commitment types: `ROUTINE` and `DECLARATION_GATED`.
- **Oracle gates, humans attest (D9):** the declaration NEVER counts toward the delivery quorum — it only opens `DECLARATION_GATED` rounds (its `declarationHash` is emitted in `RoundOpened` for the audit trail). `attestMask` is humans-only: bit0 volunteer, bit1 camp.
- **Quorum is policy-encoded per commitment (D2):** `requiredMask` (attestors that MUST sign) + `threshold`, validated against the live human attestor set (#6). Release iff `(attestMask & requiredMask) == requiredMask && popcount(attestMask) >= threshold`. Demo policy for BOTH types: volunteer+camp required, threshold 2. "Who decided the quorum?" = funder+NGO at registration, same as the amount.
- **Each GATED commitment names its oracle address at registration (D10)** — no global oracle ref in the escrow, so a late-arriving real CRE forwarder means a new oracle deploy + new commitments, never an escrow/subgraph/frontend redeploy.
- Refund paths (never unilateral except pre-agreed timeouts): deadline-expiry reclaim from `Open`; **declarationWindow-expiry reclaim from `AwaitingDeclaration` (D3)**; funder+NGO co-signed cancel from `Frozen`. Freeze pauses the deadline clock. **Frozen auto-thaws (D8):** after `frozenAt + freezeWindow`, anyone can `thaw()` back to `Open` (deadline extended by frozen time) — freeze buys a pause, never a veto.
- Co-sign state = two explicit flag pairs, `resumeApproved` + `cancelApproved` per party; casting one vote clears your other vote (D5).
- No on-chain Party registry (D1), but **ENS is real (D11, testnet-only per user):** register a free .eth name on **Ethereum Sepolia** (app.ens.domains, faucet ETH — zero cost) with subname address records for the 5 demo wallets; UI resolves live via wagmi `useEnsName`/`useEnsAddress` pinned to `chainId: sepolia`, `parties.ts` map as fallback. No mainnet purchase. Evidence = keccak256 hash on-chain, file off-chain; the audit claim is "independently verify the **money trail**" (#11), not the evidence files.
- Frontend reads split by purpose (D7): `/commitment/[id]` reads live chain state (wagmi `useReadContract` + `useWatchContractEvent`); `/` dashboard + audit view read the subgraph.
- **Demo leads with the GATED flow (D12):** GATED is the protocol story ("remove the blockchain" survivor); ROUTINE is the year-round on-ramp exercising the same rails.

---

## Phase 0 — Setup (~1h)

- [ ] `git init`, commit `idea.md` + `todo.md`
- [ ] `forge init contracts` (Foundry), add OpenZeppelin (`forge install OpenZeppelin/openzeppelin-contracts`)
- [ ] Create Base Sepolia wallets: **deployer, funder, ngo, volunteer, camp** (5 keys — write down which is which; you'll need them as separate browser profiles for the demo)
- [ ] Fund **all 5 wallets** with Base Sepolia ETH (#7 — volunteer, camp, and NGO all send txs: attest, votes) and the funder with testnet USDC (Circle faucet)
- [ ] ENS (D11, testnet): get Ethereum Sepolia faucet ETH → register one .eth on Sepolia via app.ens.domains → set subname address records for the 5 demo wallets (funder.X.eth, ngo.X.eth, volunteer.X.eth, camp-12.X.eth, supplier.X.eth) + reverse records. Free — no mainnet spend
  - Decision point: if USDC faucet is dead/rate-limited → deploy `MockUSDC` (plain OZ ERC20 with public `mint`) and use it everywhere. Don't burn >30 min on faucets.
- [ ] `.env` with the 5 keys + Base Sepolia RPC (`https://sepolia.base.org`); `.gitignore` it
- [ ] **CRE unblock (D4, do day 0):** request Chainlink CRE Early Access (`cre account access` or app.chain.link/cre/request-access), confirm Base Sepolia is a supported write target, scaffold the starter kit. Approval latency runs in parallel with Phase 1; if Base isn't supported, the Phase 2 fallback becomes the deliberate plan.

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
enum State { Registered, AwaitingDeclaration, Open, Released, Frozen, Refunded }
// #10: no `Funded` state — ROUTINE goes straight to Open, GATED to AwaitingDeclaration.
// `Funded` remains an EVENT only. Deadline-expiry refunds emit Refunded(kind="EXPIRED").

struct Commitment {
    address funder; address ngo; address payee;        // payee = ngo or supplier
    address volunteer; address camp;                   // human attestors; funding IS the funder's approval of this set
    address oracle;                 // D10: per-commitment DisasterOracle (GATED only; zero for ROUTINE)
    CType ctype; bytes32 regionId;
    uint256 amount; IERC20 token;
    bytes32 termsHash;              // hash of "500 kits to Camp Y for ₹Z" doc
    uint64 duration;                // deadline = openedAt + duration (clock starts at Open)
    uint64 declarationWindow;       // D3: max wait in AwaitingDeclaration, from fundedAt
    uint64 freezeWindow;            // D8: max pause length; after it, anyone can thaw
    uint64 fundedAt; uint64 openedAt; uint64 frozenAt;
    State state;
    uint8 attestMask;               // D9: humans only — bit0 volunteer, bit1 camp
    uint8 requiredMask;             // D2: attestors that MUST sign (demo: both bits)
    uint8 threshold;                // D2: total attestations needed (demo: 2)
    bool funderResume; bool ngoResume;   // D5: per-action co-sign pairs;
    bool funderCancel; bool ngoCancel;   //     casting one vote clears your other vote
}
```

State transitions (pseudocode — implement each as its own function + event):

```
register(c)                    -> Registered   (anyone assembles; funder/ngo/attestors/oracle/quorum-policy fixed here)
fund(id)          [funder]     -> pulls USDC via transferFrom (#8: funder sends approve(escrow, amount) FIRST —
                                  two txs; seed script + demo checklist must include both); fundedAt = now
                                  // funding = funder's approval of attestor set + quorum policy
                                  ROUTINE            -> Open   (openedAt = now)
                                  DECLARATION_GATED  -> AwaitingDeclaration
poke(id)          [anyone]     -> require ctype == DECLARATION_GATED (reverts on ROUTINE)
                                  if AwaitingDeclaration && IOracle(c.oracle).isActive(regionId)
                                  -> Open (openedAt = now)
                                  emit RoundOpened(id, IOracle(c.oracle).declarationHash(regionId))
                                  // D9: declaration gates opening only — it never joins the quorum
attest(id, hash)  [vol|camp]   -> require state == Open && now <= openedAt + duration
                                  set bit once per attestor, emit Attested(attestor, hash)
                                  if _quorumMet(id) -> _release(id)
_quorumMet(id)                 -> (attestMask & requiredMask) == requiredMask
                                  && popcount(attestMask) >= threshold          // D2
_release(id)                   -> token.transfer(payee, amount); state = Released
freeze(id)        [funder|ngo] -> require Open && !_quorumMet(id)
                                  state = Frozen; frozenAt = now  // deadline clock pauses
thaw(id)          [anyone]     -> require Frozen && now > frozenAt + freezeWindow        // D8
                                  duration += (now - frozenAt); state = Open  // pause, never a veto
resume(id)        [funder|ngo] -> set caller's resume flag, clear caller's cancel flag   // D5
                                  when both resume flags set: duration += (now - frozenAt); state = Open
cancel(id)        [funder|ngo] -> set caller's cancel flag, clear caller's resume flag   // D5
                                  when both cancel flags set (from Frozen): _refund(id)
reclaim(id)       [funder]     -> EITHER (Open && now > openedAt + duration && !_quorumMet(id))
                                  OR (AwaitingDeclaration && now > fundedAt + declarationWindow)  // D3
                                  -> _refund(id)
_refund(id)                    -> token.transfer(funder, amount); state = Refunded  // shared by cancel+reclaim
```

  - Invariants to encode as require()s: attestor can't be funder; each attestor attests once; **#6: requiredMask ⊆ {volunteer, camp} and 1 ≤ threshold ≤ 2** (validated against the live human attestor set — an unreleasable policy must not register); GATED requires a nonzero oracle address, ROUTINE requires zero; no function moves funds except `_release` and `_refund`; contract has **no owner**.
- [ ] Events exactly as spec'd (subgraph depends on them): `CommitmentRegistered, Funded, RoundOpened, Attested, Released, Frozen, Resumed, Refunded`
- [ ] Foundry tests — every money path gets one (eng-review coverage audit + outside voice):
  - [ ] happy path ROUTINE: approve + fund → volunteer + camp attest → payee balance increases; escrow balance exactly 0 after
  - [ ] happy path GATED: approve + fund → poke fails → oracle flips → poke opens (RoundOpened carries declarationHash) → volunteer + camp attest → released
  - [ ] **quorum policy (D2/D9): one human attestation alone never releases, either type; declaration active + one human never releases**
  - [ ] fund by non-funder reverts; fund without approve reverts; double-fund reverts; fund GATED lands in AwaitingDeclaration
  - [ ] poke on ROUTINE reverts; poke before declaration reverts; poke consults the commitment's own oracle address (D10)
  - [ ] attest by non-attestor reverts; attest after deadline reverts; attest in AwaitingDeclaration reverts; second attest by same attestor reverts
  - [ ] registration validation (#6): funder-as-attestor reverts; requiredMask outside {vol,camp} reverts; threshold 0 or >2 reverts; GATED with zero oracle reverts
  - [ ] freeze blocks attest; funder alone cannot cancel; funder+ngo cancel refunds
  - [ ] **co-sign (D5): funder cancel + ngo resume fires nothing; switching vote clears the other flag**
  - [ ] **thaw (D8): reverts before freezeWindow; after it, anyone thaws → Open, deadline extended by frozen time; freeze→stall forever is impossible**
  - [ ] reclaim fails before deadline, succeeds after with 1 attestation; resume extends deadline by frozen time
  - [ ] **AwaitingDeclaration reclaim (D3): reverts before declarationWindow, refunds funder after**
- [ ] `forge script` deploy to Base Sepolia (dev DisasterOracle with forwarder = deployer; D10: if real CRE lands later, deploy a second oracle with the CRE forwarder and point NEW commitments at it — escrow/subgraph/frontend never redeploy), verify on BaseScan
- [ ] Smoke-test the whole flow once with `cast` before touching any frontend

## Phase 2 — Chainlink CRE leg (day 1–2, timebox: half a day)

- [ ] Stand up mock declaration endpoint: one static JSON (Vercel edge function or even a gist): `{ "regionId": "IN-TG-warangal", "declared": true, "source": "IMD-mock", "issuedAt": ... }`
- [ ] Attempt real CRE: scaffold workflow from Chainlink CRE starter kit — cron trigger → HTTP fetch mock endpoint → onchain write to `DisasterOracle.setDeclaration` (forwarder = CRE forwarder address; redeploy oracle with it)
- [ ] **Fallback (pre-written, not improvised):** `scripts/simulate-cre.ts` — fetches the same endpoint, signs `setDeclaration` from the forwarder key. README + demo label it "CRE simulation — same contract interface"
- [ ] Decision point at the timebox: if the CRE toolchain isn't writing on-chain within ~4h of effort, ship the fallback and move on. The contract interface is identical either way — this is why `DisasterOracle` exists as a seam.

## Phase 3 — Subgraph (day 2, ~3h)

- [ ] `graph init` → Subgraph Studio, network `base-sepolia`, source = escrow + oracle addresses
- [ ] `schema.graphql` (no Party entity — names come from the frontend address→name map, D1):

```graphql
type Commitment @entity { id: ID!       # commitmentId
  funder: Bytes! ngo: Bytes! payee: Bytes!
  ctype: String! state: String! amount: BigInt! regionId: Bytes!
  termsHash: Bytes! requiredMask: Int! threshold: Int!
  openedAt: BigInt deadline: BigInt
  attestations: [Attestation!]! @derivedFrom(field: "commitment")
  settlement: Settlement }
type Attestation @entity(immutable: true) { id: ID!
  commitment: Commitment! attestor: Bytes! evidenceHash: Bytes! timestamp: BigInt! }
type Settlement @entity(immutable: true) { id: ID!
  commitment: Commitment! kind: String!  # RELEASED | REFUNDED
  to: Bytes! amount: BigInt! timestamp: BigInt! txHash: Bytes! }
```

- [ ] Mappings: one handler per event; `state` mirrors the enum as string (no `Funded` state, #10); **`Resumed`/thaw handlers recompute `deadline` from the extended duration (#10)** — a stale deadline on the dashboard misleads the funder's reclaim timing
- [ ] Deploy to Studio; verify in the playground with the money query — this exact query is the demo's audit moment:

```graphql
{ commitments { id state amount funder ngo
    attestations { attestor evidenceHash timestamp }
    settlement { kind to amount txHash } } }
```

## Phase 4 — Frontend (day 2–3)

- [ ] Next.js + wagmi/viem + RainbowKit, chain = Base Sepolia. **Reads split by purpose (D7):** `/` dashboard + audit view read the subgraph (independently queryable IS the pitch); `/commitment/[id]` reads live chain state via `useReadContract` + `useWatchContractEvent` so demo state flips land in the same block. All writes through wagmi
- [ ] Names (D1+D11): live ENS resolution via wagmi `useEnsName`/`useEnsAddress` pinned to **Ethereum Sepolia** (`chainId: 11155111`, real subnames set in Phase 0); `parties.ts` const as offline fallback; "unverified" badge only on names that genuinely don't resolve; README notes "testnet ENS — mainnet swap is a chainId change"
- [ ] Pages (keep to 2, D1):
  - [ ] `/` dashboard — commitment list + lifecycle timeline (Registered → … → Released) rendered from subgraph; ₹ conversion display-only
  - [ ] `/commitment/[id]` — detail: parties, terms hash, attestation log with evidence hashes linking to BaseScan events; role-gated actions on the same page: attest (mock photo+GPS upload → client-side keccak256 → `attest(id, hash)`, labeled "evidence simulated — hash is real, storage is local"), freeze / resume / cancel votes, reclaim
- [ ] Role detection: connected address matched against commitment fields → show only that party's actions (this makes the 3-browser-profile demo legible)
- [ ] Seed script: creates 1 ROUTINE + 1 GATED commitment (camp-required quorum policy), funds both — so the demo never starts from a blank screen
- [ ] Deploy to Vercel

## Phase 5 — Demo & submission (day 3)

- [ ] 3-minute script, rehearsed with **four browser profiles (#12: funder / NGO / volunteer / camp — the NGO must visibly NOT hold an attestor key)**. **GATED flow leads (D12)** — it's the "remove the blockchain" survivor; ROUTINE shown as the year-round on-ramp:
  1. GATED commitment stuck in AwaitingDeclaration ("the funder approved this before the flood; nobody can open it early") → CRE (or labeled sim) flips the declaration → poke opens the round (40s)
  2. Volunteer attests (photo → hash → tx). Detail page (live chain read) shows 1/2 (35s)
  3. Camp attests → **auto-release fires in the same tx** → payee balance jump on BaseScan (40s)
  4. Graph playground: run the audit query against a **pre-verified earlier settlement (#9 — indexing lag must not stall this beat; today's release appearing is a bonus)** — "independently verify the **money trail** (#11); no party in this flow runs this database" (30s)
  5. ROUTINE commitment: same rails, no declaration needed — "this runs every pre-monsoon season, so the rails are proven before the disaster" (20s)
  - Checklist includes the funder's TWO funding txs (#8): `approve(escrow, amount)` then `fund(id)`
- [ ] README: what's real vs simulated table (lift from idea.md §5), architecture diagram, deployed addresses, the failure criterion from idea.md §6 stated honestly
- [ ] Verify contracts on BaseScan, links in README
- [ ] Written click-checklist for the dry-run (D6): every click/tx in the 5 demo steps, in order, with expected screen state — the dry-run follows the checklist, not memory
- [ ] Dry-run the full demo once on a clean machine/profile

## Cut order if time runs out (cut from the bottom, never the top)

1. Contract + tests + deploy (without this there is nothing)
2. Subgraph + audit query (the transparency story)
3. Minimal frontend (even just `/` + `/attest`)
4. CRE real workflow (fallback sim is pre-approved)
5. Freeze/resume UI (contract has it; demoing it is optional)
6. Seed data polish, ENS mainnet verification badge

## Explicitly NOT building (from idea.md §8.6)

Milestones/tranches, partial delivery, IPFS, EAS, upgradability, zkVerify, x402, any admin/override key, on-chain party registry (D1 — frontend name map + real ENS subnames instead), automated browser E2E (D6 — checklist dry-run instead).

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/plan-ceo-review` | Scope & strategy | 0 | — | — |
| Codex Review | `/codex review` | Independent 2nd opinion | 0 | — | — |
| Eng Review | `/plan-eng-review` | Architecture & tests (required) | 1 | CLEAR (PLAN) | 29 issues, 0 critical gaps |
| Design Review | `/plan-design-review` | UI/UX gaps | 0 | — | — |
| DX Review | `/plan-devex-review` | Developer experience gaps | 0 | — | — |

Scope: reduced per D1 (registry cut, pages merged). Findings: Architecture 3 (D2 policy quorum, D3 declarationWindow reclaim, D4 CRE day-0), Code Quality 1 (D5 co-sign pairs), Tests 12 coverage gaps (all added), Performance 1 (D7 split reads), Outside voice 12 (D8 auto-thaw, D9 oracle-gates-only, D10 per-commitment oracle, D11 real ENS, D12 GATED-first framing, #6–#12 mechanical — all applied). All 29 folded into this file, idea.md §8, and design.md.

**CROSS-MODEL:** Outside voice (Claude subagent — Codex not installed) challenged three review decisions (D5 freeze design, D2 demo policy, D1 ENS cut); all three challenges were accepted and superseded by D8/D9/D11.

**VERDICT:** ENG CLEARED — ready to implement.

NO UNRESOLVED DECISIONS
