# DDRP v2 — Verified-Delivery Relief Escrow & Coordination Protocol

A Base Sepolia escrow that locks a relief-procurement budget and releases it
only when a quorum of independent human attestors (field volunteer + camp)
confirms delivery. A Chainlink CRE-verified disaster declaration can *gate*
when a round opens, but it never joins the release quorum itself — the
oracle proves a disaster exists, humans prove delivery happened. No party
in the flow holds an override key. Full thesis: `idea.md`. Full design
rationale + decision log: `design.md`, `todo.md`.

## Status

Contracts, tests, subgraph, and frontend are built and verified locally.
**Nothing is deployed to a public network yet** — that requires funded
wallets, a few free third-party accounts, and manual faucet/registration
steps only you can do (see [Manual steps](#manual-steps-thats-on-you) below).

## Architecture

```
                         ┌─────────────────────┐
   CRE workflow  ───────▶│   DisasterOracle     │  (forwarder-only writes;
   (or simulate-cre.ts)  │  isActive(regionId)  │   can flip a flag, never
                         └──────────┬───────────┘   move funds)
                                    │ read
                                    ▼
   funder ──fund──▶ ┌─────────────────────────────┐
   volunteer ─┐      │        DDRPEscrow            │──release──▶ payee (NGO)
   camp ──────┴─attest▶ (quorum-gated state machine) │──refund───▶ funder
                     └───────────────┬───────────────┘
                                     │ events
                                     ▼
                         ┌─────────────────────┐
                         │   Subgraph (Studio)   │──▶ dashboard (/)
                         │  Commitment/          │    audit playground
                         │  Attestation/         │
                         │  Settlement           │
                         └─────────────────────┘

  /commitment/[id] in the frontend bypasses the subgraph and reads the
  chain directly (wagmi useReadContract + useWatchContractEvent) so demo
  state flips are visible in the same block.
```

## Repo layout

| Path | What it is |
|---|---|
| `contracts/` | Foundry project: `DDRPEscrow.sol`, `DisasterOracle.sol`, `MockUSDC.sol`, 33 passing tests, deploy script |
| `scripts/` | `simulate-cre.ts` (CRE fallback), `seed.ts` (demo data), `wallets.json` (gitignored, generated demo keys) |
| `subgraph/` | `schema.graphql`, `subgraph.yaml`, AssemblyScript mappings — builds clean to WASM |
| `frontend/` | Next.js 16 + wagmi/viem + RainbowKit dashboard and commitment detail page |

## What's real vs. simulated

| Piece | Status |
|---|---|
| Escrow state machine, quorum logic, freeze/thaw/co-sign, refund paths | **Real.** 33 Foundry tests cover every money path; full flow smoke-tested end-to-end with `cast` against a local deployment (register → fund → 1 attestation → 2nd attestation → auto-release, escrow balance exactly 0 after). |
| `DisasterOracle` contract + interface | **Real.** Deployed and callable; the only privileged address in the whole protocol, and it can only flip a declaration flag. |
| Chainlink CRE workflow reading a live IMD/NDMA feed | **Simulated, clearly labeled.** `scripts/simulate-cre.ts` fetches the same JSON shape a CRE HTTP-fetch step would (`scripts/mock-declaration.json` or a real `DECLARATION_ENDPOINT_URL`) and signs the identical `setDeclaration` call a real CRE forwarder would make. Requesting Chainlink CRE Early Access is a manual step (see below) — if it lands, only the forwarder address changes; the contract interface doesn't. |
| GPS + photo delivery evidence | **Simulated, clearly labeled.** The frontend's attest action generates a mock evidence JSON (fake lat/lng + timestamp), hashes it with a real `keccak256`, submits the real hash on-chain, and keeps the file in `localStorage`. The hash is real; the file behind it is not IPFS-pinned (explicitly deferred, idea.md §8.6). |
| ENS identity | **Real, testnet-only.** The frontend resolves live ENS via wagmi `useEnsName`/`useEnsAddress` pinned to Ethereum Sepolia. Registering the actual `.eth` name + subname records for the 5 demo wallets is a manual step (below) — until then, names fall back to `frontend/lib/parties.ts` with an "unverified" badge on anything that resolves to neither. |
| The Graph indexing | **Real schema and mappings**, builds clean to WASM. Deploying to Subgraph Studio requires a (free) Studio account — manual step below. |
| On-chain deployment | **Not yet deployed** to Base Sepolia. The deploy script is tested and working against a local Anvil fork; it needs funded wallets to run against the real testnet. |

## Manual steps (that's on you)

These need your own accounts, wallets, or a captcha a human has to click —
nothing here is a code gap, it's a credentials/access gap:

1. **Fund the 5 demo wallets.** Keys are in `scripts/wallets.json` (gitignored) and mirrored in `.env` (also gitignored). Send Base Sepolia ETH to all 5 addresses (funder/ngo/volunteer/camp all send txs), and Base Sepolia USDC (Circle faucet) to the funder. If the USDC faucet is dead, set `USE_MOCK_USDC=true` in `.env` and the deploy script mints `MockUSDC` instead.
2. **Deploy the contracts:** `cd contracts && forge script script/Deploy.s.sol:Deploy --rpc-url $BASE_SEPOLIA_RPC_URL --broadcast --verify`. Copy the three printed addresses into `.env` (`DDRP_ESCROW_ADDRESS`, `DISASTER_ORACLE_ADDRESS`, `USDC_ADDRESS`) and `frontend/.env.local` (`NEXT_PUBLIC_*` equivalents).
3. **Request Chainlink CRE Early Access** (`cre account access` or app.chain.link/cre/request-access) if you want the real workflow instead of the fallback simulation. Confirm Base Sepolia is a supported write target before investing more than the todo's half-day timebox.
4. **Register one ENS name on Ethereum Sepolia** (app.ens.domains, faucet ETH from a Sepolia faucet) and set subname address + reverse records for the 5 demo wallets (`funder.<name>.eth`, etc.). Update `frontend/lib/parties.ts`'s `ensSubname` fields to match.
5. **Deploy the subgraph:** create a (free) Subgraph Studio project, `graph auth`, fill in the real contract addresses + deploy block in `subgraph/subgraph.yaml`, then `npm run deploy` from `subgraph/`. Put the Studio query URL into `.env` / `frontend/.env.local` as `NEXT_PUBLIC_SUBGRAPH_URL`.
6. **Get a free WalletConnect Cloud project ID** for `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` (RainbowKit works with injected wallets like MetaMask without it, but multi-wallet support needs it).
7. **Deploy the frontend to Vercel** (`cd frontend && vercel`), wiring the same env vars.
8. **Run the seed script** (`cd scripts && npm run seed`) once addresses are live, so the dashboard opens with 1 ROUTINE + 1 GATED commitment instead of a blank screen.

## Local dev / verification already done

```bash
# Contracts
cd contracts && forge test        # 33/33 passing
cd contracts && forge build       # compiles clean (via-ir)

# Subgraph
cd subgraph && npm run codegen && npm run build   # compiles clean to WASM

# Frontend
cd frontend && npm run build && npm run lint      # clean
```

The full ROUTINE flow (register → approve+fund → 1 attestation → 2nd
attestation → auto-release, escrow balance exactly 0 after) and the GATED
flow (register → fund → poke fails pre-declaration → oracle flips → poke
opens the round → 2 attestations → release) were both smoke-tested end to
end against a local Anvil deployment with `cast` before any frontend code
was written, per the todo's own build order.

## Demo click-checklist (dry-run before presenting)

Four browser profiles: **funder / NGO / volunteer / camp** — the NGO must
visibly not hold an attestor key. GATED leads (it's the "remove the
blockchain" survivor); ROUTINE closes as the year-round on-ramp.

1. Open the GATED commitment, stuck in `AwaitingDeclaration`. "The funder approved this before the flood; nobody can open it early." Click Poke → reverts (declaration not active yet).
2. Run `scripts/simulate-cre.ts` (or the real CRE workflow) to flip the declaration. Click Poke again → round opens, `RoundOpened` carries the declaration hash.
3. Volunteer profile: attest with a mock evidence note → tx → detail page shows 1/2 live.
4. Camp profile: attest → **release fires in the same tx** → payee balance jump, visible on BaseScan.
5. Open the Graph Studio playground, run the audit query against a settlement from *before* the live demo (indexing lag shouldn't stall the beat) — "independently verify the money trail; no party in this flow runs this database."
6. Show the ROUTINE commitment: same rails, no declaration needed. "This runs every pre-monsoon season, so the rails are proven before the disaster."
7. Funder profile: point out the two funding txs already in their wallet history (`approve`, then `fund`) — never a single one-click deposit.

## Explicitly not built (YAGNI, on the record)

Milestone/tranche releases, partial delivery, IPFS evidence storage, EAS
attestations, real mainnet ENS purchase, any admin/override key, on-chain
party registry, automated browser E2E tests (a written checklist substitutes).
Full list and rationale: `idea.md` §8.6.

## Failure criterion (stated honestly, idea.md §6)

This design assumes a genuine multi-party trust conflict (funder vs. NGO vs.
attestors) that a single Web2 database can't resolve. If a real pilot NGO's
actual complaint turns out to be donor paperwork burden rather than
release-authority disputes, that assumption doesn't hold at the scale of one
NGO's own procurement — the idea would need testing at a genuine
multi-NGO/multi-funder scale to prove the thesis. This hasn't been tested
against a real NGO yet; that verification is explicitly out of scope for
the hackathon build.
