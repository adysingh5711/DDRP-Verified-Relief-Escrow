import { keccak256, stringToHex } from "viem";

export function shortAddress(address?: string | null) {
  if (!address) return "";
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function shortHash(hash?: string | null) {
  if (!hash) return "";
  return `${hash.slice(0, 10)}...${hash.slice(-6)}`;
}

// Same convention used at commitment registration and in scripts/simulate-cre.ts:
// regionId = keccak256(utf8 bytes of the human-readable string).
export function regionIdHash(regionId: string) {
  return keccak256(stringToHex(regionId));
}

export function formatUSDC(amount: bigint | string) {
  const value = typeof amount === "string" ? BigInt(amount) : amount;
  const whole = value / 1_000_000n;
  const frac = value % 1_000_000n;
  return `${whole}.${frac.toString().padStart(6, "0").slice(0, 2)}`;
}

export function formatTimestamp(seconds: bigint | string | number) {
  const n = typeof seconds === "object" ? Number(seconds) : Number(seconds);
  if (!n) return "-";
  return new Date(n * 1000).toLocaleString();
}

export function baseScanTxUrl(txHash: string) {
  return `https://sepolia.basescan.org/tx/${txHash}`;
}

export function baseScanAddressUrl(address: string) {
  return `https://sepolia.basescan.org/address/${address}`;
}
