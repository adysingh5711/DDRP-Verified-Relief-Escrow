"use client";

import { useParams } from "next/navigation";
import { useCommitment } from "@/lib/useCommitment";
import { StateBadge } from "@/components/StateBadge";
import { AddressLabel } from "@/components/AddressLabel";
import { ActionPanel } from "@/components/ActionPanel";
import { formatUSDC, shortHash, baseScanAddressUrl } from "@/lib/format";

export default function CommitmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { commitment, refetch, isLoading, error } = useCommitment(id);

  if (isLoading) return <div className="mx-auto max-w-3xl px-6 py-10 text-sm text-muted">Loading commitment #{id}...</div>;
  if (error || !commitment) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-10 text-sm text-muted">
        Couldn&apos;t read commitment #{id} from the chain. Confirm{" "}
        <code className="font-mono">NEXT_PUBLIC_ESCROW_ADDRESS</code> is set in <code className="font-mono">.env</code>.
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-wide text-muted">
            {commitment.ctype === "DECLARATION_GATED" ? "Declaration-gated" : "Routine"} · commitment #{id} · round{" "}
            {commitment.round.toString()}
          </div>
          <div className="mt-1 font-mono text-2xl">
            ${formatUSDC(commitment.raised)} <span className="text-base text-muted">/ ${formatUSDC(commitment.amount)} this round</span>
          </div>
          <div className="mt-2 h-1.5 w-48 overflow-hidden rounded-full bg-border">
            <div
              className="h-full rounded-full bg-accent"
              style={{ width: `${commitment.amount === 0n ? 0 : Math.min(100, Number((commitment.raised * 100n) / commitment.amount))}%` }}
            />
          </div>
        </div>
        <div className="text-right">
          <StateBadge state={commitment.state} />
          <div className="mt-2 text-xs text-muted">
            <div>${formatUSDC(commitment.totalContributed)} contributed lifetime</div>
            <div>${formatUSDC(commitment.totalReleased)} delivered lifetime</div>
          </div>
        </div>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <section className="rounded-lg border border-border bg-surface p-5">
          <h2 className="mb-3 text-sm font-medium text-muted">Parties</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted">Funder</dt>
              <dd>
                <AddressLabel address={commitment.funder} />
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">NGO</dt>
              <dd>
                <AddressLabel address={commitment.ngo} />
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Payee</dt>
              <dd>
                <AddressLabel address={commitment.payee} />
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Volunteer (attestor)</dt>
              <dd>
                <AddressLabel address={commitment.volunteer} />
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Camp (attestor)</dt>
              <dd>
                <AddressLabel address={commitment.camp} />
              </dd>
            </div>
          </dl>
        </section>

        <section className="rounded-lg border border-border bg-surface p-5">
          <h2 className="mb-3 text-sm font-medium text-muted">Terms</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted">Terms hash</dt>
              <dd className="font-mono">{shortHash(commitment.termsHash)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Region</dt>
              <dd className="font-mono">{shortHash(commitment.regionId)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Required quorum</dt>
              <dd>
                {commitment.threshold}-of-2 ({(commitment.requiredMask & 1) !== 0 ? "volunteer " : ""}
                {(commitment.requiredMask & 2) !== 0 ? "camp" : ""} must sign)
              </dd>
            </div>
            {commitment.ctype === "DECLARATION_GATED" && (
              <div className="flex justify-between">
                <dt className="text-muted">Oracle</dt>
                <dd>
                  <a
                    className="font-mono text-accent underline"
                    href={baseScanAddressUrl(commitment.oracle)}
                    target="_blank"
                  >
                    {commitment.oracle.slice(0, 10)}...
                  </a>
                </dd>
              </div>
            )}
          </dl>
        </section>
      </div>

      <section className="mt-6 rounded-lg border border-border bg-surface p-5">
        <h2 className="mb-2 text-sm font-medium text-muted">Actions</h2>
        <ActionPanel id={id} commitment={commitment} onDone={() => refetch()} />
      </section>

      <p className="mt-6 text-xs text-muted">
        This page reads live chain state directly (wagmi <code className="font-mono">useReadContract</code> +{" "}
        <code className="font-mono">useWatchContractEvent</code>) so state flips land in the same block — the
        dashboard and audit view read the subgraph instead. A release reopens this commitment for another round
        rather than ending it, so <code className="font-mono">state</code> cycles back to Registered right after —
        the lifetime totals above and the settlement history on the dashboard are what persist.
      </p>
    </div>
  );
}
