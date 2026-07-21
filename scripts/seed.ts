// Registers + funds one ROUTINE and one DECLARATION_GATED commitment so the
// demo never starts from a blank dashboard (todo.md Phase 4). Both use the
// demo quorum policy: volunteer + camp both required, threshold 2.
import ddrpEscrowAbiJson from "../contracts/out/DDRPEscrow.sol/DDRPEscrow.json" with { type: "json" };
import { createPublicClient, createWalletClient, http, keccak256, stringToHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import wallets from "./wallets.json" with { type: "json" };

const ddrpEscrowAbi = ddrpEscrowAbiJson.abi;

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

  const publicClient = createPublicClient({ chain: baseSepolia, transport: http(rpcUrl) });
  const deployerClient = createWalletClient({ account: deployer, chain: baseSepolia, transport: http(rpcUrl) });
  const funderClient = createWalletClient({ account: funder, chain: baseSepolia, transport: http(rpcUrl) });

  const AMOUNT = 5_000_000n; // 5 USDC (6 decimals) — demo amount, sized to fit the funded demo wallet
  const DURATION = 7n * 24n * 60n * 60n;
  const DECLARATION_WINDOW = 30n * 24n * 60n * 60n;
  const FREEZE_WINDOW = 3n * 24n * 60n * 60n;
  const REQUIRED_MASK = 3; // volunteer + camp
  const THRESHOLD = 2;

  async function register(
    ctype: 0 | 1,
    oracle: `0x${string}`,
    regionId: `0x${string}`,
    termsHash: `0x${string}`,
    funderAddress: `0x${string}` = funder.address
  ) {
    const hash = await deployerClient.writeContract({
      address: escrowAddress,
      abi: ddrpEscrowAbi,
      functionName: "register",
      args: [
        {
          funder: funderAddress,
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
          requiredMask: REQUIRED_MASK,
          threshold: THRESHOLD,
        },
      ],
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    console.log(`registered ${ctype === 0 ? "ROUTINE" : "GATED"} commitment, tx ${hash}, status ${receipt.status}`);
  }

  async function fund() {
    const approveHash = await funderClient.writeContract({
      address: tokenAddress,
      abi: ERC20_ABI,
      functionName: "approve",
      args: [escrowAddress, AMOUNT],
    });
    await publicClient.waitForTransactionReceipt({ hash: approveHash });
    console.log(`approved ${AMOUNT} USDC, tx ${approveHash}`);

    const fundHash = await funderClient.writeContract({
      address: escrowAddress,
      abi: ddrpEscrowAbi,
      functionName: "fund",
      args: [(await publicClient.readContract({ address: escrowAddress, abi: ddrpEscrowAbi, functionName: "nextId" })) as bigint - 1n],
    });
    await publicClient.waitForTransactionReceipt({ hash: fundHash });
    console.log(`funded, tx ${fundHash}`);
  }

  await register(0, "0x0000000000000000000000000000000000000000", regionIdHash("IN-AP-nellore-premonsoon"), keccak256(stringToHex("1000 relief kits to Relief NGO, pre-monsoon prepositioning")));
  await fund();

  if (!oracleAddress) {
    console.log("DISASTER_ORACLE_ADDRESS not set — skipping the GATED commitment (ROUTINE seeded only)");
    return;
  }
  await register(1, oracleAddress, regionIdHash("IN-TG-warangal"), keccak256(stringToHex("500 relief kits to Relief NGO for Camp 12, flood response")));
  await fund();

  // Open commitment: funder left as the zero address, so whoever funds it
  // first on the frontend becomes the funder of record — demos anonymous,
  // individual-capacity support without pre-registering that wallet.
  await register(
    0,
    "0x0000000000000000000000000000000000000000",
    regionIdHash("IN-KL-wayanad"),
    keccak256(stringToHex("200 relief kits to Relief NGO, open community fund")),
    "0x0000000000000000000000000000000000000000"
  );
  console.log("seeded 1 OPEN commitment (unfunded) — fund it from any wallet in the frontend to claim it as funder");

  console.log("seed complete: 1 ROUTINE + 1 GATED (funded) + 1 OPEN (unfunded) commitment registered");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
