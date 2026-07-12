export type SubgraphCommitment = {
  id: string;
  funder: string;
  ngo: string;
  payee: string;
  ctype: string;
  state: string;
  amount: string;
  regionId: string;
  termsHash: string;
  requiredMask: number;
  threshold: number;
  duration: string;
  fundedAt: string | null;
  openedAt: string | null;
  deadline: string | null;
  frozenAt: string | null;
  declarationHash: string | null;
  attestations: { attestor: string; evidenceHash: string; timestamp: string; txHash: string }[];
  settlement: { kind: string; to: string; amount: string; timestamp: string; txHash: string } | null;
};

const COMMITMENT_FIELDS = `
  id funder ngo payee ctype state amount regionId termsHash
  requiredMask threshold duration fundedAt openedAt deadline frozenAt declarationHash
  attestations { attestor evidenceHash timestamp txHash }
  settlement { kind to amount timestamp txHash }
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
