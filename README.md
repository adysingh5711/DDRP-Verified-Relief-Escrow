# DDRP — Verified Relief Escrow

**Money that releases itself when people who don't trust each other agree it should — and keeps releasing, round after round, for as long as the need is real.**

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
Graph** indexes the entire commitment → contribution → attestation → payout
trail into a public dashboard any donor or journalist can query — no
permission needed, no spreadsheet requested.

Funding is pooled and permissionless: anyone can contribute any amount
toward any commitment's target, without ever being named in advance.
Registering a commitment has no admin gate either — an NGO or an individual
sets one up directly from the app. And a commitment isn't one-shot: once a
round releases, it reopens for the next one instead of ending, because an
ongoing disaster doesn't stop needing relief after one verified delivery.

No party in this flow — not a contributor, not the NGO, not the oracle —
holds an override key. The contract only ever *executes* a policy fixed at
registration; it never decides fund allocation on its own.

## Status

**Live on Base Sepolia.** Contracts, oracle, and subgraph are deployed;
frontend ships to Vercel. 52/52 contract tests passing, including a
dedicated test proving a contributor from an already-released round can
never withdraw against a later round's refund.

| Piece | Address / URL |
|---|---|
| `DDRPEscrow` | `0x2d43c2952da629454f87Eb2310821283aa1A2c55` |
| `DisasterOracle` | `0xD91DB7AcfD66494F786c2E66600Bece29f03Dace` |
| Subgraph | The Graph Studio (`ddrp`, `v0.2.0`) |
| Live demo | https://ddrp-verified-relief-escrow.vercel.app |

> The addresses above are current as of the latest local deploy. The two
> commits that introduced pooled funding and repeating rounds haven't been
> pushed yet (`git status` will show "ahead of origin by N commits") — until
> they're pushed and Vercel redeploys, the live demo link may still be
> serving the previous single-payer contract. Push + redeploy before relying
> on that link for anything.

## How it works

```
                         ┌─────────────────────┐
   CRE workflow  ───────▶│   DisasterOracle     │  (write-only; can flip
   (or simulate-cre.ts)  │  isActive(regionId)  │   a declaration flag,
                         └──────────┬───────────┘   never move funds)
                                    │ read
                                    ▼
   anyone ──register──▶┌─────────────────────────────┐
   anyone ──contribute─▶│        DDRPEscrow            │──release──▶ payee (NGO)
   volunteer ─┐         │ (pooled, permissionless,     │   (then reopens: round++)
   camp ──────┴─attest▶│  round-based state machine)  │──refund (pull)─▶ each contributor
                        └───────────────┬───────────────┘
                                     │ events
                                     ▼
                         ┌─────────────────────┐
                         │   Subgraph (Studio)   │──▶ public dashboard
                         │  Commitment/          │    + audit playground
                         │  Contribution/        │
                         │  Withdrawal/          │
                         │  Attestation/         │
                         │  Settlement           │
                         └─────────────────────┘
```

A commitment is registered up front — *"NGO X delivers Y relief kits to Camp
Z, verified by volunteer + camp attestation"* — before any money moves.
`register()` has no access control: an NGO or an individual can set one up
directly from `/create`. Two commitment types cover both cases that matter:

- **ROUTINE** — opens as soon as it's funded. This is the year-round rail:
  pre-monsoon kit procurement, run every season, proving the system works
  long before a disaster ever hits.
- **DECLARATION_GATED** — sits locked in `AwaitingDeclaration` until
  Chainlink CRE confirms a real disaster declaration for that region. The
  oracle only ever *opens the door*; humans still have to walk through it
  before money moves. The declaration itself never counts toward the
  delivery quorum — it just unlocks the round and lands in the audit trail.

**Funding is pooled, not single-payer.** Anyone can call `contribute()` on a
`Registered` commitment, in any amount up to the remaining gap — no
allowlist, no funder named at registration. `Commitment.funder` is
display-only (the round's first contributor); it carries no special rights.
The two attestors can never also be contributors, so the delivery quorum
stays financially disinterested by construction.

Release requires both the volunteer *and* the camp to attest — a 2-of-2
human quorum fixed at registration, same as the amount and the deadline.
**Releasing doesn't end the commitment** — it pays the round, then reopens
it: `round` increments, the current round's progress resets to zero, and
`totalContributed`/`totalReleased` keep a running lifetime total across
every round. An ongoing relief effort keeps taking contributions and keeps
paying out, round after round, without anyone re-registering anything.

Refunds (a stalled crowdfund's funding window elapsing, a co-signed cancel,
or an expired declaration window) are **pull-based**: the commitment flips
to `Refunded` and each contributor calls `withdrawContribution()` to claim
their own exact share — never a single push payment to one address, so a
refund can't fail just because a crowd of small contributors would blow the
gas limit on a loop. Contributions are tracked per-round specifically so a
contributor from an already-released round can never be confused for a
contributor to (or withdraw against a refund of) a later round — that
money already left the contract for the payee.

There's no admin key anywhere in the system: the only privileged address is
the oracle's forwarder, and all it can ever do is flip a declaration flag.

The commitment detail page reads the chain directly (wagmi
`useReadContract` + `useWatchContractEvent`), so an attestation and the
payout it triggers show up in the same block — no indexing lag on the page
that matters most. The dashboard and audit trail read the subgraph instead.

## Repo layout

| Path | What it is |
|---|---|
| `contracts/` | Foundry project: `DDRPEscrow.sol`, `DisasterOracle.sol`, `MockUSDC.sol`, 52 tests, deploy script |
| `scripts/` | `simulate-cre.ts` (CRE fallback), `seed.ts` (demo data), `wallets.json` (gitignored demo keys) |
| `subgraph/` | `schema.graphql`, mappings, deployed manifest |
| `frontend/` | Next.js + wagmi/viem + RainbowKit — dashboard, commitment detail page, and `/create` self-serve registration |
| `demo-encode.md` | Step-by-step live demo script (alert-triggered release, pooled/anonymous funding, repeating rounds, underfunded abandon+withdraw) |

## What's real vs. simulated

Being upfront about this matters more than pretending everything is finished:

| Piece | Status |
|---|---|
| Escrow state machine — pooled contributions, quorum logic, repeating rounds, freeze/thaw, pull-based refunds | **Real.** 52 tests cover every money path, including the round-scoped contributor-ledger safety case; full flow verified end-to-end on-chain (not just in Foundry — the round-advance and abandon/withdraw paths were re-run live against the deployed contract). |
| `DisasterOracle` | **Real, deployed.** The only privileged address in the whole protocol — and all it can do is flip a declaration flag. |
| Chainlink CRE disaster feed | **Simulated, clearly labeled.** `scripts/simulate-cre.ts` submits the exact `setDeclaration` call a real CRE forwarder would make. Swapping in live CRE only changes the forwarder address — the contract interface doesn't move. |
| GPS + photo delivery evidence | **Simulated, clearly labeled.** A mock evidence payload gets a real `keccak256` hash submitted on-chain; the file itself isn't IPFS-pinned yet. |
| ENS identity | **Real, testnet.** Live ENS resolution via wagmi on Ethereum Sepolia, with an "unverified" badge as fallback. |
| The Graph | **Real**, deployed to Subgraph Studio, including round-scoped Contribution/Withdrawal/Settlement history. |
| Frontend UI (wallet-driven flows: approve/contribute/attest/withdraw clicks) | **Built and typechecked, not yet click-tested with a real wallet by an agent.** Everything server-renderable was verified (builds, dashboard queries, live-chain checks); the actual MetaMask click-through hasn't been. Walk `demo-encode.md` once yourself before presenting. |

## Running the project

Everything below assumes you already have: [Foundry](https://book.getfoundry.sh/getting-started/installation), Node 20+, and a Base Sepolia RPC (the public `https://sepolia.base.org` works, or use your own). You'll also want 5 funded demo wallets (`cast wallet new` × 5) — some Base Sepolia ETH for gas on each, and Base Sepolia USDC (`0x036CbD53842c5426634e7929541eC2318f3dCF7e`, via [Circle's faucet](https://faucet.circle.com)) on whichever wallets will contribute.

```bash
git clone <this repo> && cd RemixAIHackathon
cp .env.example .env   # fill in RPC URL, 5 wallet private keys, USE_MOCK_USDC=false
```

**1. Deploy the contracts**

```bash
cd contracts
forge test                # 52/52 should pass before you deploy anything
forge script script/Deploy.s.sol --rpc-url "$BASE_SEPOLIA_RPC_URL" --broadcast
```

Copy the two printed addresses (`DisasterOracle`, `DDRPEscrow`) into `.env` as `DISASTER_ORACLE_ADDRESS` / `DDRP_ESCROW_ADDRESS`, and `USDC_ADDRESS=0x036CbD53842c5426634e7929541eC2318f3dCF7e` (or the printed `MockUSDC` address if you set `USE_MOCK_USDC=true`).

**2. Deploy the subgraph**

```bash
cd subgraph
# Update subgraph.yaml: both dataSources' `address` and `startBlock`
# (startBlock = the block the escrow/oracle deploy tx landed in)
npm run codegen && npm run build
npx graph auth <your Studio deploy key>
npm run deploy               # prompts for a version label
```

Put the printed query URL into `.env` as `SUBGRAPH_QUERY_URL`.

**3. Seed some demo data (optional but recommended)**

```bash
cd scripts
npm run seed
```

Registers and funds a handful of ROUTINE/GATED/pooled commitments so the dashboard isn't empty. Read the comments at the top of `seed.ts` before running it twice against the same contract — re-running re-registers fresh commitments rather than reusing existing ones.

**4. Run the frontend**

```bash
cd frontend
# fill in .env.local: NEXT_PUBLIC_ESCROW_ADDRESS, NEXT_PUBLIC_ORACLE_ADDRESS,
# NEXT_PUBLIC_USDC_ADDRESS, NEXT_PUBLIC_SUBGRAPH_URL, NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID
npm install
npm run dev
```

Open `http://localhost:3000`. Import your demo wallets' private keys into MetaMask (or any wallet) and add Base Sepolia (chain id `84532`, RPC `https://sepolia.base.org`) if it isn't already configured.

From here, follow `demo-encode.md` for the full walkthrough — the mocked disaster alert, completing someone else's pooled contribution anonymously, watching a release reopen the commitment for another round, and the underfunded-abandon/withdraw path.

### Quick sanity checks (no wallet needed)

```bash
cd contracts && forge test        # 52/52 passing
cd contracts && forge build       # compiles clean (via-ir)
cd subgraph  && npm run codegen && npm run build
cd frontend  && npm run build && npm run lint
```

## Demo walkthrough

See `demo-encode.md` for the full step-by-step script with live addresses and commitment IDs. Short version:

Five wallet roles in play: **contributor(s) / NGO / volunteer / camp**, plus
anyone who registers a commitment via `/create` — notice the NGO never
holds an attestor key, and no contributor has to be named in advance.

1. Open a **gated** commitment, stuck in `AwaitingDeclaration`. It's already
   funded; nobody can open it early.
2. Flip the disaster declaration (`scripts/simulate-cre.ts`, or a real CRE
   workflow) → the round opens, carrying the declaration hash on-chain.
3. **Volunteer** attests with delivery evidence → 1 of 2.
4. **Camp** attests → release fires in the *same transaction*, payee
   balance moves (visible on BaseScan) — and the commitment immediately
   reopens as the next round, ready to be funded again.
5. Open a **pooled** commitment sitting partway to its target, connect a
   wallet that was never mentioned at registration, and contribute the rest
   — no permission needed, no funder to add to an allowlist.
6. Open the Graph Studio playground and independently verify the round-by-round
   settlement history — no party in this flow runs that database.

## Deliberately not built

True partial/milestone release *within* a single round (a round is still
all-or-nothing: full quorum releases the full round target, no proportional
payout for partial delivery), IPFS evidence pinning, EAS attestations, an
on-chain party registry, weighted or staked contributor voting, any admin
override key, attestor-collusion resistance beyond the quorum policy fixed
at registration. Keeping the surface area small is the point — every one of
those adds a party you'd have to trust, or a genuine v2 problem
(stake/slash, weighted governance) that doesn't change the core release
logic. Repeating rounds and pooled funding *are* now built — they turned out
to matter enough to bring forward.

## The honest failure case

This design bets on a real, structural trust conflict between contributors,
NGO, and attestors that no single database can resolve. If it turns out an
NGO's actual pain point is donor paperwork rather than release-authority
disputes, that bet doesn't pay off at the scale of one NGO's own
procurement — the idea needs a genuine multi-NGO, multi-funder pilot to
prove out. That pilot hasn't happened yet; this build proves the rails
work, not that the market does.
