import Link from "next/link";
import { fetchAllCommitments } from "@/lib/subgraph";
import { CommitmentCard } from "@/components/CommitmentCard";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  let commitments: Awaited<ReturnType<typeof fetchAllCommitments>> = [];
  let error: string | null = null;

  try {
    commitments = await fetchAllCommitments();
  } catch (e) {
    error = e instanceof Error ? e.message : "failed to load subgraph data";
  }

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight">Commitments</h1>
        <p className="mt-1 text-sm text-muted">
          Every commitment, attestation, and settlement below is read straight from the subgraph — no party in
          this flow runs this database.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-border bg-surface p-4 text-sm text-muted">
          Couldn&apos;t reach the subgraph ({error}). Set{" "}
          <code className="font-mono">NEXT_PUBLIC_SUBGRAPH_URL</code> in <code className="font-mono">.env</code>{" "}
          once Phase 3 is deployed.
        </div>
      )}

      {!error && commitments.length === 0 && (
        <div className="rounded-lg border border-border bg-surface p-4 text-sm text-muted">
          No commitments yet. Run <code className="font-mono">npm run seed</code> in{" "}
          <code className="font-mono">scripts/</code> to register the demo ROUTINE + GATED pair.
        </div>
      )}

      <div className="space-y-3">
        {commitments.map((c) => (
          <CommitmentCard key={c.id} commitment={c} />
        ))}
      </div>

      <div className="mt-10 border-t border-border pt-6 text-sm text-muted">
        Independently verify the money trail:{" "}
        <Link href="https://thegraph.com/studio/" target="_blank" className="text-accent underline">
          open the subgraph playground
        </Link>
        .
      </div>
    </div>
  );
}
