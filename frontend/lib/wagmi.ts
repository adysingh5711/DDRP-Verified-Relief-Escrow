import { getDefaultConfig } from "@rainbow-me/rainbowkit";
import { baseSepolia, sepolia } from "wagmi/chains";

// D11: ENS resolution is pinned to Ethereum Sepolia (the free .eth name +
// subnames live there, testnet-only). Contract reads/writes target Base
// Sepolia. Both chains are registered so wagmi hooks can target either
// explicitly via `chainId`.
export const config = getDefaultConfig({
  appName: "DDRP v2",
  projectId: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || "ddrp-v2-demo",
  chains: [baseSepolia, sepolia],
  ssr: true,
});
