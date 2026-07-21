"use client";

import { useEnsName } from "wagmi";
import { sepolia } from "wagmi/chains";
import { partyFor } from "@/lib/parties";
import { shortAddress } from "@/lib/format";

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

/**
 * D1/D11: live ENS resolution first (pinned to Ethereum Sepolia, where the
 * real subnames are registered), parties.ts as the offline fallback, and an
 * "unverified" badge only when neither resolves — never an invented name.
 */
export function AddressLabel({ address }: { address?: string | null }) {
  // `funder` is display-only (the first contributor) and starts zeroed —
  // every commitment is pooled/permissionless funding, so this isn't a
  // special case, just "nobody has contributed yet".
  const isUncontributed = address?.toLowerCase() === ZERO_ADDRESS;
  const { data: ensName } = useEnsName({
    address: address as `0x${string}` | undefined,
    chainId: sepolia.id,
    query: { enabled: Boolean(address) && !isUncontributed },
  });
  const party = partyFor(address);
  const name = ensName ?? party?.name;

  if (isUncontributed) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className="text-sm italic text-muted">no contributions yet</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="font-mono text-sm">{name ?? shortAddress(address)}</span>
      {!name && address && (
        <span className="rounded border border-border px-1 text-[10px] uppercase tracking-wide text-muted">
          unverified
        </span>
      )}
    </span>
  );
}
