import { Reveal } from "@/components/landing/Reveal";
import { SectionHeading } from "@/components/landing/SectionHeading";

const STATE_VAR: Record<string, string> = {
  registered: "--state-registered",
  awaiting: "--state-awaiting",
  open: "--state-open",
  released: "--state-released",
  frozen: "--state-frozen",
  refunded: "--state-refunded",
};

function StateCard({
  index,
  title,
  note,
  description,
  colorKey,
}: {
  index: number;
  title: string;
  note?: string;
  description: string;
  colorKey: keyof typeof STATE_VAR;
}) {
  const colorVar = STATE_VAR[colorKey];
  return (
    <div
      className="border border-rule p-5 transition-all duration-150 hover:-translate-y-0.5 hover:border-ink"
      style={{ borderLeftWidth: 3, borderLeftColor: `var(${colorVar})` }}
    >
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] text-ink-muted">STATE-0{index}</span>
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: `var(${colorVar})` }} />
      </div>
      <h3 className="mt-2 font-display text-xl font-semibold">{title}</h3>
      {note && <p className="mt-0.5 font-mono text-[11px] text-ink-muted">{note}</p>}
      <p className="mt-2 text-sm text-ink-muted">{description}</p>
    </div>
  );
}

function Connector({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 py-3 pl-2">
      <span className="h-6 w-px bg-rule" aria-hidden />
      <span className="font-mono text-[11px] text-ink-muted">{label}</span>
    </div>
  );
}

export function TheRecord() {
  return (
    <section id="record" className="border-b border-rule bg-paper px-6 py-24 text-ink">
      <div className="mx-auto max-w-3xl">
        <Reveal>
          <SectionHeading eyebrow="The record" title="How a release actually fires" />
        </Reveal>

        <Reveal>
          <StateCard
            index={1}
            title="Registered"
            colorKey="registered"
            description="Funder and NGO agree the amount, deliverable, and attestor set. Nothing has moved yet."
          />
        </Reveal>
        <Reveal delay={60}>
          <Connector label="funder approves the attestor set — same registration, no separate step" />
        </Reveal>
        <Reveal delay={80}>
          <StateCard
            index={2}
            title="Awaiting declaration"
            note="declaration-gated commitments only"
            colorKey="awaiting"
            description="Funded, but sealed until the named oracle confirms a disaster exists. If it never arrives in time, the funder reclaims."
          />
        </Reveal>
        <Reveal delay={140}>
          <Connector label="oracle flips one flag — it can never move funds" />
        </Reveal>
        <Reveal delay={160}>
          <StateCard
            index={3}
            title="Open"
            colorKey="open"
            description="The deadline clock starts. Volunteer and camp can attest — the NGO holds no attestor key."
          />
        </Reveal>
        <Reveal delay={220}>
          <Connector label="2-of-2 quorum: volunteer + camp, independently" />
        </Reveal>
      </div>

      <Reveal delay={260}>
        <div className="mx-auto mt-2 grid max-w-3xl gap-4 sm:grid-cols-3">
          <StateCard
            index={4}
            title="Released"
            colorKey="released"
            description="Quorum met. Funds move to the payee in the same transaction as the second attestation — nobody clicks approve."
          />
          <StateCard
            index={5}
            title="Frozen"
            colorKey="frozen"
            description="Funder or NGO pauses attestation pre-quorum. Auto-thaws to Open after a pre-agreed window — a pause, never a veto."
          />
          <StateCard
            index={6}
            title="Refunded"
            colorKey="refunded"
            description="Deadline passes without quorum, or both sides co-sign a cancel. Funds return to the funder — never a discretionary call."
          />
        </div>
      </Reveal>
    </section>
  );
}
