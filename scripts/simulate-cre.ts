// CRE simulation — same contract interface a real Chainlink CRE workflow
// would call (DisasterOracle.setDeclaration). Fetches the same declaration
// record a CRE HTTP-fetch step would, computes the record hash, and signs
// the on-chain write from the forwarder key. See todo.md Phase 2.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, http, keccak256, stringToHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ORACLE_ABI = [
  {
    type: "function",
    name: "setDeclaration",
    inputs: [
      { name: "regionId", type: "bytes32" },
      { name: "active", type: "bool" },
      { name: "recordHash", type: "bytes32" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
] as const;

async function fetchDeclaration() {
  const url = process.env.DECLARATION_ENDPOINT_URL;
  if (url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`declaration endpoint returned ${res.status}`);
    return res.json();
  }
  const localPath = path.join(__dirname, "mock-declaration.json");
  console.log(`[CRE SIMULATION] no DECLARATION_ENDPOINT_URL set, reading local file: ${localPath}`);
  return JSON.parse(fs.readFileSync(localPath, "utf8"));
}

// Same hashing convention used at commitment registration and in the
// frontend: regionId = keccak256(utf8 bytes of the human-readable string).
export function regionIdHash(regionId: string) {
  return keccak256(stringToHex(regionId));
}

async function main() {
  const forwarderKey = process.env.CRE_FORWARDER_PRIVATE_KEY ?? process.env.DEPLOYER_PRIVATE_KEY;
  const oracleAddress = process.env.DISASTER_ORACLE_ADDRESS;
  const rpcUrl = process.env.BASE_SEPOLIA_RPC_URL ?? "https://sepolia.base.org";

  if (!forwarderKey) {
    throw new Error("set CRE_FORWARDER_PRIVATE_KEY (or DEPLOYER_PRIVATE_KEY for the dev oracle) in .env");
  }
  if (!oracleAddress) throw new Error("set DISASTER_ORACLE_ADDRESS in .env");

  const record = await fetchDeclaration();
  console.log("[CRE SIMULATION] fetched declaration record:", record);

  const regionId = regionIdHash(record.regionId);
  const recordHash = keccak256(stringToHex(JSON.stringify(record)));

  const account = privateKeyToAccount(forwarderKey as `0x${string}`);
  const walletClient = createWalletClient({ account, chain: baseSepolia, transport: http(rpcUrl) });
  const publicClient = createPublicClient({ chain: baseSepolia, transport: http(rpcUrl) });

  console.log(
    `[CRE SIMULATION] writing setDeclaration(${regionId}, ${Boolean(record.declared)}, ${recordHash}) via forwarder ${account.address}`
  );
  const hash = await walletClient.writeContract({
    address: oracleAddress as `0x${string}`,
    abi: ORACLE_ABI,
    functionName: "setDeclaration",
    args: [regionId, Boolean(record.declared), recordHash],
  });
  console.log("[CRE SIMULATION] tx sent:", hash);

  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  console.log("[CRE SIMULATION] confirmed in block", receipt.blockNumber, "status:", receipt.status);
  console.log(
    "[CRE SIMULATION] this is a labeled simulation of the CRE workflow — same DisasterOracle.setDeclaration interface a real CRE forwarder calls."
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
