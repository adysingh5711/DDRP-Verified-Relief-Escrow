import type { Abi } from "viem";
import ddrpEscrowAbiJson from "./abis/DDRPEscrow.json";
import disasterOracleAbiJson from "./abis/DisasterOracle.json";

const ddrpEscrowAbi = ddrpEscrowAbiJson as Abi;
const disasterOracleAbi = disasterOracleAbiJson as Abi;

// Asserted non-null: these must be set in .env.local once Phase 1 deploys;
// an unset address is a config error, not a state the UI needs to handle.
export const DDRP_ESCROW_ADDRESS = process.env.NEXT_PUBLIC_ESCROW_ADDRESS as `0x${string}`;
export const DISASTER_ORACLE_ADDRESS = process.env.NEXT_PUBLIC_ORACLE_ADDRESS as `0x${string}`;
export const USDC_ADDRESS = process.env.NEXT_PUBLIC_USDC_ADDRESS as `0x${string}`;

export const ddrpEscrowConfig = {
  address: DDRP_ESCROW_ADDRESS,
  abi: ddrpEscrowAbi,
} as const;

export const disasterOracleConfig = {
  address: DISASTER_ORACLE_ADDRESS,
  abi: disasterOracleAbi,
} as const;

export const ERC20_ABI = [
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
  {
    type: "function",
    name: "balanceOf",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "allowance",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
    stateMutability: "view",
  },
] as const;

export const CTYPE_NAMES = ["ROUTINE", "DECLARATION_GATED"] as const;

export const VOLUNTEER_BIT = 1;
export const CAMP_BIT = 2;
