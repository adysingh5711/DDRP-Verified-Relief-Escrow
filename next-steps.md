# Next Steps — exactly what's left, in order

Everything code-side is built and verified locally (see `README.md`). What
remains needs your own wallets, accounts, or a human clicking a captcha —
work through this in order, top to bottom. Each step says exactly what to
do, exactly what to paste where, and how to confirm it worked before moving
to the next one.

Your 5 demo wallet addresses (keys are in `scripts/wallets.json`, gitignored,
and already mirrored into `.env`):

| Role | Address |
|---|---|
| deployer | `0x442998fEDFF61166896E9b0478be24cBC3ce0638` |
| funder | `0x2b1D5e94466CB6Bc2852b949694855CF34639B08` |
| ngo | `0xdea64bA6C5882Ac4d89578C05cF72ec591eBFf31` |
| volunteer | `0xAb9B64B3bA27E2f17F98610fDF60c80d85A9fa1F` |
| camp | `0xca24279bcd3a529B9eA2Eb197dbFD4E27725f434` |

---

## Step 1 — Fund the 5 wallets

**1a. Base Sepolia ETH (all 5 addresses need gas — funder/ngo/volunteer/camp
all send txs during the demo: attest, freeze, resume, cancel votes).**

- Go to one of these (try in order, faucets rate-limit and go down):
  - Coinbase Developer Platform faucet: https://portal.cdp.coinbase.com/products/faucet — select "Base Sepolia", paste each address, 0.05–0.1 ETH per request, once per day per address.
  - Alchemy faucet: https://www.alchemy.com/faucets/base-sepolia
  - Or bridge Sepolia ETH → Base Sepolia via https://bridge.base.org/deposit if you already have Sepolia ETH from step 1c.
- Do this **5 times**, once per address above.
- Verify: `cast balance 0x442998fEDFF61166896E9b0478be24cBC3ce0638 --rpc-url https://sepolia.base.org` (repeat per address) should return a nonzero wei amount. Or check each on https://sepolia.basescan.org/address/<address>.

**1b. Base Sepolia USDC (funder address only — it's the only one that ever calls `approve`/`fund`).**

- Go to https://faucet.circle.com, select network **Base Sepolia**, paste `0x2b1D5e94466CB6Bc2852b949694855CF34639B08`, request funds.
- Verify: `cast call 0x036CbD53842c5426634e7929541eC2318f3dCF7e "balanceOf(address)(uint256)" 0x2b1D5e94466CB6Bc2852b949694855CF34639B08 --rpc-url https://sepolia.base.org` returns a nonzero amount (6 decimals, so `1000000000` = 1,000 USDC).
- **If the faucet is dead or rate-limited:** don't burn more than ~30 minutes on it. Set `USE_MOCK_USDC=true` in `.env` — the Phase-2 deploy script below will deploy a `MockUSDC` (public `mint`) automatically and use it everywhere instead. Nothing else in the stack needs to change.

---

## Step 2 — Deploy the contracts to Base Sepolia

**2a. Get a BaseScan API key** (for contract verification): https://basescan.org/register → after signing in, https://basescan.org/myapikey → "Add" → copy the key into `.env` as `BASESCAN_API_KEY`.

**2b. Run the deploy script:**

```bash
cd contracts
source ../.env   # or export the vars manually
forge script script/Deploy.s.sol:Deploy \
  --rpc-url $BASE_SEPOLIA_RPC_URL \
  --broadcast \
  --verify
```

- If you set `USE_MOCK_USDC=true` in step 1b, this also deploys `MockUSDC` and mints nothing yet (the seed script in Step 8 mints/funds).
- The script prints three addresses: `DisasterOracle`, `DDRPEscrow`, and the token in use (real USDC or MockUSDC).

**2c. Copy the printed addresses into both env files:**

- `.env` at repo root: `DISASTER_ORACLE_ADDRESS`, `DDRP_ESCROW_ADDRESS`, `USDC_ADDRESS`.
- `frontend/.env.local`: `NEXT_PUBLIC_ORACLE_ADDRESS`, `NEXT_PUBLIC_ESCROW_ADDRESS`, `NEXT_PUBLIC_USDC_ADDRESS` (same values).

**2d. Note the deploy block number** — you'll need it for Step 5. It's in the forge script output (`Estimated total gas used` section shows the block, or check `contracts/broadcast/Deploy.s.sol/84532/run-latest.json` → `receipts[].blockNumber`, convert from hex).

**Verify:** open `https://sepolia.basescan.org/address/<DDRP_ESCROW_ADDRESS>` — you should see a verified contract (green checkmark) with the source code visible under the "Contract" tab.

---

## Step 3 — Chainlink CRE (optional — the fallback is already built and pre-approved)

Only do this if you want the real workflow instead of `scripts/simulate-cre.ts`. Timebox: half a day, per `todo.md`.

**3a. Request access:** run `cre account access` if you have the CRE CLI installed, or go to https://app.chain.link/cre/request-access and submit the form.

**3b. While waiting for approval, confirm Base Sepolia is a supported CRE write target** — check the CRE docs or ask in the Chainlink Discord CRE channel. If it isn't supported, stop here and use the fallback (Step 3d) — this is the pre-agreed plan, not a fallback born of failure.

**3c. If approved:** scaffold the CRE starter kit, point its cron trigger at a JSON endpoint (you can reuse `scripts/mock-declaration.json` hosted anywhere reachable, e.g. a GitHub Gist raw URL), and configure its on-chain write step to call `DisasterOracle.setDeclaration(regionId, active, recordHash)` on the oracle address from Step 2c, signed by the CRE forwarder's own address. **Deploy a second `DisasterOracle`** with `constructor(_forwarder = <CRE forwarder address>)` — per D10, never point the existing dev oracle at a new forwarder; new commitments just name the new oracle at registration.

**3d. If not approved in time (the default path):**

- Set `DECLARATION_ENDPOINT_URL` in `.env` if you want to host `scripts/mock-declaration.json` somewhere real (a Gist raw URL works). Leave it blank to just read the local file.
- Run it when you want to flip the declaration during the demo:
  ```bash
  cd scripts
  npm install   # first time only
  npm run simulate-cre
  ```
- This signs the `setDeclaration` call with `DEPLOYER_PRIVATE_KEY` (the dev oracle's forwarder) against `DISASTER_ORACLE_ADDRESS` in `.env`.
- **Verify:** `cast call $DISASTER_ORACLE_ADDRESS "isActive(bytes32)(bool)" $(cast keccak "IN-TG-warangal") --rpc-url https://sepolia.base.org` should return `true` after running the script.

---

## Step 4 — Register ENS on Ethereum Sepolia (testnet only, zero cost)

**4a. Get Sepolia (not Base Sepolia — mainnet-track Ethereum Sepolia) ETH:**
- https://sepoliafaucet.com or https://www.alchemy.com/faucets/ethereum-sepolia
- Fund whichever wallet you'll use to register the name (the deployer address works fine — this is a separate testnet from Base Sepolia, same address, different chain).

**4b. Register a name:**
- Go to https://sepolia.app.ens.domains (note the `sepolia.` subdomain — this is the testnet app, not the real one).
- Connect your wallet, switch network to **Sepolia** when prompted.
- Search for a name, e.g. `ddrp-demo` → if available, click Register.
- ENS registration is a two-transaction commit-reveal: "Request to Register" (tx 1), wait ~60 seconds (a required anti-frontrunning delay, not a bug), then "Register" (tx 2, sets duration/price — testnet ETH so cost doesn't matter).
- Wait for both txs to confirm.

**4c. Add subname address records for the 5 demo wallets:**
- On the name's manager page (`sepolia.app.ens.domains/ddrp-demo.eth`), go to the **Subnames** tab → "Add subname".
- Create 5 subnames: `funder`, `ngo`, `volunteer`, `camp-12`, `deployer` (matching `frontend/lib/parties.ts`'s existing fallback labels).
- For each subname, open it and set its **ETH address record** to the matching wallet address from the table at the top of this file.

**4d. (Optional but matches the demo narrative) Set reverse records:**
- Connect each of the 5 wallets individually (switch MetaMask account) to `sepolia.app.ens.domains`, go to the subname, and set it as that address's **Primary Name** — this is what makes `useEnsName` resolve automatically without a manual lookup.

**4e. Update the frontend fallback map to match your real name:**
- Open `frontend/lib/parties.ts` and change every `ensSubname` field from the placeholder `*.ddrp-demo.eth` to your actual registered name if it differs.

**Verify:** `cast call <sepolia ENS resolver>` is fiddly by hand — easier to just check `sepolia.app.ens.domains/funder.ddrp-demo.eth` shows the right address in its "Records" tab, and that the frontend's `AddressLabel` component shows the name (not "unverified") once you've completed Step 7.

---

## Step 5 — Deploy the subgraph to Studio

**5a. Create a Studio account + subgraph:**
- Go to https://thegraph.com/studio/, connect a wallet, click "Create a Subgraph".
- Name it `ddrp-v2` (or anything — you'll reference this name in the deploy command).
- Copy the **Deploy Key** shown on the subgraph's page.

**5b. Authenticate the CLI:**
```bash
cd subgraph
npx graph auth <deploy key from 5a>
```

**5c. Fill in the real addresses and deploy block:**
- Open `subgraph/subgraph.yaml`.
- Replace both `address: "0x0000...0000"` placeholders: the first (`DDRPEscrow` data source) with `DDRP_ESCROW_ADDRESS`, the second (`DisasterOracle` data source) with `DISASTER_ORACLE_ADDRESS`.
- Replace both `startBlock: 0` with the deploy block number from Step 2d (use the escrow's deploy block for both — they were deployed in the same transaction batch, one block apart at most, and a slightly-early start block just means a few extra empty blocks scanned, not a bug).

**5d. Build and deploy:**
```bash
npm run codegen
npm run build
npx graph deploy ddrp-v2 --node https://api.studio.thegraph.com/deploy/
```
- It'll prompt for a version label (e.g. `v0.0.1`).

**5e. Copy the query URL:**
- The Studio page shows a "Queries (HTTP)" URL like `https://api.studio.thegraph.com/query/<id>/ddrp-v2/v0.0.1`.
- Paste it into `.env` (`SUBGRAPH_QUERY_URL`) and `frontend/.env.local` (`NEXT_PUBLIC_SUBGRAPH_URL`).

**Verify:** open the query URL's playground in a browser and run:
```graphql
{ commitments { id state amount } }
```
It should return `{ "data": { "commitments": [] } }` (empty until Step 8 seeds data) — an empty array is success, an error means the manifest/addresses are wrong.

---

## Step 6 — WalletConnect project ID

- Go to https://cloud.reown.com (Reown is the WalletConnect Cloud rebrand), sign up, "Create a new project".
- Copy the Project ID.
- Paste into `frontend/.env.local` as `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`.
- (Skippable if you're only demoing with injected wallets like MetaMask directly — RainbowKit still works, just without WalletConnect-based mobile/other-wallet support.)

---

## Step 7 — Run the seed script

Once Steps 2 and 5 are both done (contracts deployed, addresses in `.env`):

```bash
cd scripts
npm install   # first time only, if you haven't already
npm run seed
```

This registers + funds one ROUTINE and one `DECLARATION_GATED` commitment
(both with the demo quorum policy: volunteer + camp required, threshold 2),
using the `funder`/`ngo`/`volunteer`/`camp` wallets from Step 1.

**Verify:** re-run the subgraph playground query from Step 5's verify step
(may take 1-2 minutes for indexing to catch up) — you should now see 2
commitments with `state: "Open"` (ROUTINE) and `state: "AwaitingDeclaration"`
(GATED).

---

## Step 8 — Deploy the frontend to Vercel

**8a. Deploy:**
```bash
cd frontend
npx vercel   # first run: link/create a project, follow prompts
```

**8b. Set environment variables** (Vercel dashboard → your project → Settings → Environment Variables, or via CLI):
```bash
npx vercel env add NEXT_PUBLIC_ESCROW_ADDRESS
npx vercel env add NEXT_PUBLIC_ORACLE_ADDRESS
npx vercel env add NEXT_PUBLIC_USDC_ADDRESS
npx vercel env add NEXT_PUBLIC_SUBGRAPH_URL
npx vercel env add NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID
```
(paste the same values from `frontend/.env.local` when prompted for each)

**8c. Redeploy so the env vars take effect:**
```bash
npx vercel --prod
```

**Verify:** open the deployed URL — the dashboard (`/`) should show the 2 seeded commitments; click into one and confirm the detail page loads live chain data (state, parties, terms hash).

---

## Step 9 — Dry-run the demo once, following the checklist

Use the click-checklist already in `README.md` under "Demo click-checklist"
— walk through it once end to end, on the deployed Vercel URL, with the 4
browser profiles (funder / NGO / volunteer / camp), before presenting for
real. If anything's off, fix it here, not live.

---

## Quick status check (run any time to see what's left)

```bash
grep -c '=$' .env                              # unset vars remaining in .env
grep -c '=$' frontend/.env.local                # unset vars remaining in frontend
```
Both should print `0` once every step above is done.
