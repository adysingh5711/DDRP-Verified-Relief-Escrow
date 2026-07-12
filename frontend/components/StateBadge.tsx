const STATE_LABEL: Record<string, string> = {
  Registered: "Registered",
  AwaitingDeclaration: "Awaiting declaration",
  Open: "Open",
  Released: "Released",
  Frozen: "Frozen",
  Refunded: "Refunded",
};

const STATE_VAR: Record<string, string> = {
  Registered: "--state-registered",
  AwaitingDeclaration: "--state-awaiting",
  Open: "--state-open",
  Released: "--state-released",
  Frozen: "--state-frozen",
  Refunded: "--state-refunded",
};

export function StateBadge({ state }: { state: string }) {
  const colorVar = STATE_VAR[state] ?? "--state-registered";
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium"
      style={{ borderColor: `var(${colorVar})`, color: `var(${colorVar})` }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: `var(${colorVar})` }} />
      {STATE_LABEL[state] ?? state}
    </span>
  );
}
