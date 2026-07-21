// Registers a handful of demo commitments so the dashboard never starts
// blank (todo.md Phase 4). Funding is pooled and permissionless — anyone can
// contribute() toward any Registered commitment's target, in any amount, no
// funder is ever named at registration. Same demo quorum policy throughout:
// volunteer + camp both required, threshold 2.
import ddrpEscrowAbiJson from "../contracts/out/DDRPEscrow.sol/DDRPEscrow.json" with { type: "json" };
import { createPublicClient, createWalletClient, http, keccak256, stringToHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import wallets from "./wallets.json" with { type: "json" };

const ddrpEscrowAbi = ddrpEscrowAbiJson.abi;
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

const ERC20_ABI = [
  {
    type: "function",
    name: "approve",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
    stateMutability: "nonpayable",
  },
] as const;

function regionIdHash(regionId: string) {
  return keccak256(stringToHex(regionId));
}

async function main() {
  const rpcUrl = process.env.BASE_SEPOLIA_RPC_URL ?? "https://sepolia.base.org";
  const escrowAddress = process.env.DDRP_ESCROW_ADDRESS as `0x${string}`;
  const oracleAddress = process.env.DISASTER_ORACLE_ADDRESS as `0x${string}`;
  const tokenAddress = process.env.USDC_ADDRESS as `0x${string}`;

  if (!escrowAddress || !tokenAddress) {
    throw new Error("set DDRP_ESCROW_ADDRESS and USDC_ADDRESS in .env after Phase 1 deploy");
  }

  const deployer = privateKeyToAccount(wallets.deployer.privateKey as `0x${string}`);
  const funder = privateKeyToAccount(wallets.funder.privateKey as `0x${string}`);
  const volunteer = privateKeyToAccount(wallets.volunteer.privateKey as `0x${string}`);
  const camp = privateKeyToAccount(wallets.camp.privateKey as `0x${string}`);

  const publicClient = createPublicClient({ chain: baseSepolia, transport: http(rpcUrl) });
  const deployerClient = createWalletClient({ account: deployer, chain: baseSepolia, transport: http(rpcUrl) });
  const funderClient = createWalletClient({ account: funder, chain: baseSepolia, transport: http(rpcUrl) });
  const volunteerClient = createWalletClient({ account: volunteer, chain: baseSepolia, transport: http(rpcUrl) });
  const campClient = createWalletClient({ account: camp, chain: baseSepolia, transport: http(rpcUrl) });

  const AMOUNT = 5_000_000n; // 5 USDC (6 decimals) — demo target, sized to fit the funded demo wallets
  const DURATION = 7n * 24n * 60n * 60n;
  const DECLARATION_WINDOW = 30n * 24n * 60n * 60n;
  const FREEZE_WINDOW = 3n * 24n * 60n * 60n;
  const FUNDING_WINDOW = 14n * 24n * 60n * 60n;
  const REQUIRED_MASK = 3; // volunteer + camp

  // Tracked locally rather than re-read from nextId() after each tx — the
  // public RPC's load balancer can briefly serve a stale nextId from a
  // lagging replica right after a write, and registration order here is
  // fully deterministic anyway.
  let nextLocalId = (await publicClient.readContract({ address: escrowAddress, abi: ddrpEscrowAbi, functionName: "nextId" })) as bigint;

  async function register(
    ctype: 0 | 1,
    oracle: `0x${string}`,
    regionId: `0x${string}`,
    termsHash: `0x${string}`,
    fundingWindow: bigint = FUNDING_WINDOW
  ) {
    const hash = await deployerClient.writeContract({
      address: escrowAddress,
      abi: ddrpEscrowAbi,
      functionName: "register",
      args: [
        {
          ngo: wallets.ngo.address,
          payee: wallets.ngo.address,
          volunteer: wallets.volunteer.address,
          camp: wallets.camp.address,
          oracle,
          ctype,
          regionId,
          amount: AMOUNT,
          token: tokenAddress,
          termsHash,
          duration: DURATION,
          declarationWindow: DECLARATION_WINDOW,
          freezeWindow: FREEZE_WINDOW,
          fundingWindow,
          requiredMask: REQUIRED_MASK,
          threshold: 2,
        },
      ],
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    const id = nextLocalId++;
    console.log(`registered ${ctype === 0 ? "ROUTINE" : "GATED"} commitment #${id}, tx ${hash}, status ${receipt.status}`);
    return id;
  }

  async function contribute(id: bigint, amount: bigint) {
    const approveHash = await funderClient.writeContract({
      address: tokenAddress,
      abi: ERC20_ABI,
      functionName: "approve",
      args: [escrowAddress, amount],
    });
    await publicClient.waitForTransactionReceipt({ hash: approveHash });

    const contributeHash = await funderClient.writeContract({
      address: escrowAddress,
      abi: ddrpEscrowAbi,
      functionName: "contribute",
      args: [id, amount],
    });
    await publicClient.waitForTransactionReceipt({ hash: contributeHash });
    console.log(`  funder contributed ${amount} of ${AMOUNT}, tx ${contributeHash}`);
  }

  async function attestBoth(id: bigint) {
    const volHash = await volunteerClient.writeContract({
      address: escrowAddress,
      abi: ddrpEscrowAbi,
      functionName: "attest",
      args: [id, keccak256(stringToHex("volunteer delivery photo (seed)"))],
    });
    await publicClient.waitForTransactionReceipt({ hash: volHash });
    const campHash = await campClient.writeContract({
      address: escrowAddress,
      abi: ddrpEscrowAbi,
      functionName: "attest",
      args: [id, keccak256(stringToHex("camp signature (seed)"))],
    });
    await publicClient.waitForTransactionReceipt({ hash: campHash });
    console.log(`  both attestors signed off, released (and round advanced)`);
  }

  // #0 — ROUTINE, funded and released once already. Demonstrates that a
  // release reopens the commitment for another round instead of ending it —
  // shows up in the frontend with round 1, raised 0/5, and lifetime totals
  // already nonzero.
  const releasedId = await register(
    0,
    ZERO_ADDRESS,
    regionIdHash("IN-MH-nashik"),
    keccak256(stringToHex("300 relief kits to Relief NGO, first round already delivered"))
  );
  await contribute(releasedId, AMOUNT);
  await attestBoth(releasedId);

  // ROUTINE, fully funded by one wallet. General happy-path demo.
  const routineId = await register(
    0,
    ZERO_ADDRESS,
    regionIdHash("IN-AP-nellore-premonsoon"),
    keccak256(stringToHex("1000 relief kits to Relief NGO, pre-monsoon prepositioning"))
  );
  await contribute(routineId, AMOUNT);

  if (!oracleAddress) {
    console.log("DISASTER_ORACLE_ADDRESS not set — skipping the GATED and pooled commitments");
    return;
  }

  // DECLARATION_GATED, fully funded. Use for the mock-alert /
  // automatic-release walkthrough in demo-encode.md.
  const gatedId = await register(
    1,
    oracleAddress,
    regionIdHash("IN-TG-warangal"),
    keccak256(stringToHex("500 relief kits to Relief NGO for Camp 12, flood response"))
  );
  await contribute(gatedId, AMOUNT);

  // ROUTINE, deliberately left 40% short. No single wallet was ever named
  // as "the funder" — anyone can complete the raise. Use for the
  // pooled/anonymous-contribution walkthrough: connect a wallet that was
  // never mentioned here and contribute the remaining 2 USDC live.
  const pooledId = await register(
    0,
    ZERO_ADDRESS,
    regionIdHash("IN-KL-wayanad"),
    keccak256(stringToHex("200 relief kits to Relief NGO, open community fund"))
  );
  await contribute(pooledId, 3_000_000n);
  console.log(
    `commitment #${pooledId} is 3/5 USDC raised — contribute the remaining 2 USDC from any wallet in the frontend to open it`
  );

  // ROUTINE, registered but left completely unfunded with a short funding
  // window. Use for the abandonIfUnderfunded() walkthrough (a crowdfund
  // that never reaches its target isn't stuck forever).
  const abandonId = await register(
    0,
    ZERO_ADDRESS,
    regionIdHash("IN-OD-puri"),
    keccak256(stringToHex("100 relief kits to Relief NGO, coastal cyclone response")),
    120n // 2 minutes — short on purpose, for a live abandon/withdraw demo
  );
  console.log(`commitment #${abandonId} is unfunded with a 2-minute funding window — for the abandon/withdraw demo`);

  console.log(
    `seed complete: #${releasedId} released once already (round 1), #${routineId} ROUTINE (funded), #${gatedId} GATED (funded), #${pooledId} pooled (60% funded), #${abandonId} unfunded (short funding window)`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
