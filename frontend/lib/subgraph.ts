export type SubgraphCommitment = {
  id: string;
  funder: string; // first contributor of the current round, display-only
  ngo: string;
  payee: string;
  ctype: string;
  state: string;
  round: string; // current round index, starts at 0, increments on every release
  amount: string; // funding target, reused every round
  raised: string; // contributed so far in the current round
  totalContributed: string; // lifetime sum of every contribution ever made, across all rounds
  totalReleased: string; // lifetime sum actually released to payee, across all rounds
  regionId: string;
  termsHash: string;
  requiredMask: number;
  threshold: number;
  duration: string;
  registeredAt: string;
  fundingWindow: string;
  fundedAt: string | null;
  openedAt: string | null;
  deadline: string | null;
  frozenAt: string | null;
  declarationHash: string | null;
  refundKind: string | null;
  refundedAt: string | null;
  attestations: { attestor: string; evidenceHash: string; timestamp: string; txHash: string }[];
  contributions: { round: string; contributor: string; amount: string; raisedAfter: string; timestamp: string; txHash: string }[];
  withdrawals: { round: string; contributor: string; amount: string; timestamp: string; txHash: string }[];
  // one per round released — a commitment isn't one-shot, so this can have more than one entry
  settlements: { round: string; kind: string; to: string; amount: string; timestamp: string; txHash: string }[];
};

const COMMITMENT_FIELDS = `
  id funder ngo payee ctype state round amount raised totalContributed totalReleased regionId termsHash
  requiredMask threshold duration registeredAt fundingWindow
  fundedAt openedAt deadline frozenAt declarationHash refundKind refundedAt
  attestations { attestor evidenceHash timestamp txHash }
  contributions(orderBy: timestamp) { round contributor amount raisedAfter timestamp txHash }
  withdrawals(orderBy: timestamp) { round contributor amount timestamp txHash }
  settlements(orderBy: timestamp) { round kind to amount timestamp txHash }
`;

async function querySubgraph<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const url = process.env.NEXT_PUBLIC_SUBGRAPH_URL;
  if (!url) throw new Error("NEXT_PUBLIC_SUBGRAPH_URL is not set — see .env.example");

  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
    // dashboard should always show fresh chain state, not a stale build
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`subgraph request failed: ${res.status}`);
  const json = await res.json();
  if (json.errors) throw new Error(json.errors.map((e: { message: string }) => e.message).join("; "));
  return json.data as T;
}

export async function fetchAllCommitments(): Promise<SubgraphCommitment[]> {
  const data = await querySubgraph<{ commitments: SubgraphCommitment[] }>(
    `{ commitments(orderBy: id) { ${COMMITMENT_FIELDS} } }`
  );
  return data.commitments;
}

export async function fetchCommitment(id: string): Promise<SubgraphCommitment | null> {
  const data = await querySubgraph<{ commitment: SubgraphCommitment | null }>(
    `query($id: ID!) { commitment(id: $id) { ${COMMITMENT_FIELDS} } }`,
    { id }
  );
  return data.commitment;
}
