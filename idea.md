### DDRP v2 — Verified-Delivery Relief Escrow & Coordination Protocol

**Track:** Scaling Global Resilience (peer-to-peer resource/utility coordination, resource ownership & monitoring — directly listed programme directions).

**One-paragraph thesis:** When a CSR-funded NGO procures relief supplies (medicine, food kits, water purification units) for flood/cyclone response, the funder, the implementing NGO, and the receiving hospital/camp each have a reason not to fully trust the others' self-reported delivery confirmation — the funder wants proof before releasing money, the NGO wants to get paid without waiting months for manual reconciliation, and no one of the three should be the party whose database decides whether payment happened. DDRP v2 is a Base escrow contract that locks a relief-procurement budget and releases it only when a **quorum of independent attestors** (field volunteer GPS+photo, receiving hospital/camp digital signature, and — where a public disaster declaration exists — a Chainlink CRE-verified trigger) confirm delivery, with no single party holding an override key. ENS gives every NGO, hospital, camp, and supplier a human-readable identity; The Graph indexes the full commitment → delivery → settlement history into a public audit dashboard any donor or journalist can query independently.

**Why this passes the test that NeerSetu failed:** the release condition requires agreement across parties who structurally distrust each other (2-of-3 attestation, not one funder's admin key), and it is executing a *pre-agreed policy* (a registered commitment: "NGO X will deliver 500 relief kits to Camp Y for ₹Z, verified by GPS + camp signature"), not deciding fund allocation itself — sidestepping the "who decided the percentages?" trap that the source document flags as the failure mode of most disaster-fund-release pitches.

**What's explicitly on-chain vs. off-chain:**
- On-chain: the escrow balance, the registered commitment (who/what/how much/what counts as proof), the attestation events, the release/freeze state, ENS identities, the Graph-indexed audit log.
- Off-chain: the actual relief goods, the raw GPS/photo evidence (hashed on-chain, stored off-chain), any personal beneficiary data (deliberately kept out of scope — this protocol tracks organizational commitments and deliveries, not individual aid recipients, which also sidesteps DPDP Act personal-data obligations almost entirely).

**Technology mapping (nothing forced in just to touch every partner):**
- **Base** — the escrow contract itself; this is the one non-negotiable piece, since it's the neutral settlement layer no single party runs.
- **Chainlink CRE** — used for exactly one job: fetching a public disaster-declaration signal (e.g., an IMD/NDMA alert) as the precondition that *opens* a relief round, and optionally as one of the attestation legs if a delivery-confirmation API exists. Not used to "decide" anything — it supplies verified external facts the contract then checks against pre-agreed rules.
- **ENS** — human-readable identity for every NGO, hospital/camp, and supplier (`ngo-x.ddrp.eth`, `camp-12.ddrp.eth`), directly matching the bootcamp's own framing of ENS for "patients, assets, devices, and other real-world infrastructure."
- **The Graph** — indexes commitment/attestation/settlement events into a public, independently queryable audit dashboard — the actual "transparency" story, but backed by enforced conditions rather than being the whole pitch on its own (the source document explicitly warns that transparency alone scores 5-7/10, not higher).
- **zkVerify** — not used in v1. Flagged as a genuine v2 addition only if a beneficiary-eligibility check is ever needed without exposing personal data (e.g., "this camp serves a verified flood-declared district" without individual identity disclosure) — not forced in now.
- **x402** — not used. No machine-to-machine per-request payment need identified in this design; flagged, not fabricated.

## 4. Who funds it, who decides — answered up front, not left implicit

This is the exact question the source conversation forces on every version of this idea, so it's answered here explicitly rather than glossed over:

- **Who funds it:** a corporate CSR budget or NGO (Red Cross-style / GiveIndia-style / a Telangana-based CSR program) deposits a relief-procurement budget into the escrow ahead of or during a monsoon/cyclone season — this is money that already gets spent on relief procurement today; the protocol doesn't require anyone to invent a new funding source.
- **Who decides allocation:** nobody, at execution time. Allocation is decided *in advance* by the funder and implementing NGO registering a commitment ("₹X for Y units of Z, delivered to Camp W, verified by [attestation method]") before the money moves. The smart contract enforces that agreement; it never allocates on its own judgment. This directly mirrors the source document's resolution: "a blockchain should execute policy, not create policy."
- **Who attests delivery:** a quorum (illustratively 2-of-3) of: (1) the field volunteer/last-mile deliverer submitting GPS + photo, (2) the receiving hospital/camp's digital signature confirming receipt, (3) Chainlink CRE cross-checking against a public disaster-declaration or delivery-tracking API where one exists. No single one of these three is suf0ficient alone — that's the actual "neutral coordination" property, not a marketing claim.

## 5. Honest MVP scope for a hackathon build

- **Real:** Base testnet escrow contract with the commitment/attestation/release state machine; ENS subdomain assignment for 3 demo parties (funder, NGO, camp); a Graph subgraph indexing the event schema.
- **Simulated, clearly labeled as such:** the GPS/photo delivery evidence (a mocked upload) and the Chainlink CRE disaster-declaration trigger (fetching a stand-in test endpoint rather than a live government feed, since securing a live integration in a hackathon week isn't realistic).
- **Manually verified:** one cross-check with a real or role-played NGO contact confirming the workflow matches how a real relief-kit procurement actually happens operationally.
- **Explicitly unproven:** that a government agency or large NGO would hand real disaster funds to this system in the near term — the honest pilot target (below) is a routine, pre-monsoon relief-kit procurement, not an active declared-disaster fund flow.

## 6. 30-day pilot — the deliberately low-friction version

Don't wait for an actual disaster. Pilot on a **routine, already-happening relief-kit prepositioning purchase** that a CSR-funded NGO does every year ahead of monsoon season — this is a real, recurring, budgeted transaction, not a hypothetical emergency-only use case, and it removes the dependency on convincing a government disaster authority to participate in year one.

- First partner: a CSR-funded WASH/disaster-relief NGO already running pre-monsoon kit procurement (a lower-friction ask than an active-disaster government agency).
- First transaction: one real procurement round (e.g., relief kits for one district), run through the protocol in parallel with the NGO's existing process, with real GPS+signature attestation instead of simulated evidence.
- Success metric: the 2-of-3 attestation and release logic works end-to-end against a real (not simulated) delivery, and the funder can independently verify the outcome via the Graph dashboard without asking the NGO for a spreadsheet.
- Failure criteria / what would invalidate this: if the NGO's real complaint turns out to be about donor trust/paperwork burden rather than inter-organizational release-authority disputes — meaning the "no single owner" trust conflict this design assumes doesn't actually bite at the scale of one NGO's own procurement, and the idea would need to be tested at a genuine multi-NGO/multi-funder scale to prove the thesis.

## 7. Verdict

**Build this now: DDRP v2, the verified-delivery relief escrow and coordination protocol**, piloted on a routine pre-monsoon relief-kit procurement rather than an active-disaster fund flow.

It survives the one test that matters across all three source documents ("remove the blockchain — what breaks?") because the release condition genuinely requires agreement across parties with real, structural reasons not to trust each other, and because it executes pre-agreed commitments rather than making allocation decisions itself. It also builds directly on your own prior DDRP work instead of introducing an unrelated new concept.

**Fallback if this proves infeasible to pilot within the hackathon window:** the zkVerify-based privacy-preserving prior-authorization concept from `Complete Research.md` — weaker on go-to-market speed, but the only other candidate researched with a genuinely irreducible (not just inconvenient-in-Web2) cryptographic requirement.

---

## 8. Gaps filled (office-hours pass, 2026-07-11)

The sections above answer *why*; the sections below pin down the *how* that was left open. Full design doc: `~/.gstack/projects/RemixAIHackathon/aditya-main-design-20260711-182800.md`.

### 8.1 The pilot-vs-trigger contradiction, resolved

§6 pilots on a **routine pre-monsoon procurement** — which has **no disaster declaration** — while §4 says Chainlink CRE "opens a relief round." Both can't be universally true. Resolution: commitments carry a type.

- **`ROUTINE`** — opens on funding.
- **`DECLARATION_GATED`** — sits in `AwaitingDeclaration` after funding, opens only when the CRE-written `DisasterOracle.isActive(regionId)` flips (each commitment names its oracle at registration).

**The oracle gates, humans attest** (eng-review D9): a disaster declaration proves a disaster exists, not that a delivery happened — so it opens rounds and lands in the audit trail (`RoundOpened` carries the declaration hash), but never counts toward the delivery quorum. Delivery is confirmed by a **policy-encoded human quorum** (`requiredMask` + `threshold`, fixed at registration like the amount; demo policy: volunteer + camp both required). The demo shows one commitment of each type, **leading with the gated flow** — it's the one that survives "remove the blockchain"; the routine flow is the year-round on-ramp that proves the rails between disasters.

### 8.2 Tech stack (previously unstated)

| Layer | Choice |
|---|---|
| Contracts | Solidity + Foundry, **Base Sepolia**, immutable (no proxy, no owner) |
| Token | Base Sepolia USDC `0x036CbD53842c5426634e7929541eC2318f3dCF7e`; `MockUSDC` fallback if faucets fail. ₹ shown in UI only |
| Oracle | Chainlink CRE workflow (TypeScript) writing to a `DisasterOracle` consumer contract; fallback: a clearly-labeled simulation script hitting the same contract |
| Identity | ENS name strings registered per party on-contract; UI resolves against mainnet ENS where real, labels the rest "unverified". Owning `ddrp.eth` + real subnames = post-hackathon |
| Indexing | The Graph, Subgraph Studio (base-sepolia network) |
| Frontend | Next.js + wagmi/viem + RainbowKit, deployed on Vercel |
| Evidence | Photo+GPS mock upload → keccak256 hash on-chain, file kept locally. IPFS deferred |

### 8.3 State machine & the no-override guarantee, made literal

`Registered → (AwaitingDeclaration →) Open → Released | Frozen | Refunded` (funding transitions directly to Open or AwaitingDeclaration; `Funded` is an event, not a state)

- Deadline clock starts at `Open`. Meeting the quorum policy auto-releases to the NGO/supplier — no release function anyone "calls to approve."
- **Refund paths, none unilateral except pre-agreed timeouts:** (a) deadline passes without quorum → funder reclaims; (b) declaration never arrives within the pre-agreed `declarationWindow` → funder reclaims; (c) mutual cancel — funder AND NGO co-sign from `Frozen`.
- **Freeze** (funder or NGO, pre-quorum only) pauses attestation and the deadline clock — and **auto-thaws** after a pre-agreed `freezeWindow` back to `Open` with the deadline extended (eng-review D8). Freeze buys a pause, never a veto: a funder can neither claw back nor stall forever.
- The only privileged address anywhere is the CRE forwarder on `DisasterOracle`, and it can only flip declaration flags — it can never move funds.

### 8.4 Attestor key management (previously implicit)

Attestor addresses are part of the registered commitment and **must be approved by the funder at registration** — attestor selection is pre-agreed policy, same as amount and deliverable. Each attestor attests at most once, with an `evidenceHash`. Known limitation, stated not hidden: v1 does not *enforce* attestor independence (an NGO controlling both human keys collapses the quorum); funder approval of the set is the v1 mitigation, stake/slash or EAS-based reputation is the v2 answer.

### 8.5 Events & audit schema

Contract events: `CommitmentRegistered, Funded, RoundOpened, Attested, Released, Frozen, Resumed, Refunded`.
Subgraph entities: `Commitment`, `Attestation`, `Settlement` — one GraphQL query answers "show me every ₹ from commitment to release." The honest audit claim: anyone can independently verify the **money trail** (evidence *hashes* are on-chain; the files behind them are off-chain until IPFS lands in v2). Party names come via live ENS resolution — one .eth name registered free on Ethereum Sepolia (testnet ENS, no mainnet spend) with real subname records for the demo wallets, resolved in the UI with wagmi pinned to Sepolia.

### 8.6 Explicitly deferred (YAGNI, on the record)

Milestone/tranche releases (real procurement needs them; v1 is all-or-nothing per commitment), partial-delivery handling, IPFS evidence storage, EAS attestations, real `ddrp.eth` subname issuance, any upgradability, zkVerify, x402.
