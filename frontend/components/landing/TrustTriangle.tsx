import { Reveal } from "@/components/landing/Reveal";
import { SectionHeading } from "@/components/landing/SectionHeading";

const PARTIES = [
  {
    index: "01",
    role: "FUNDER",
    description:
      "A CSR-funded NGO or corporate donor won't release the relief-procurement budget without proof delivery actually happened — and doesn't want to be the one deciding \"did this really happen\" off a self-reported spreadsheet.",
  },
  {
    index: "02",
    role: "NGO",
    description:
      "The implementing org wants to get paid without waiting months for manual reconciliation. It holds no attestor key of its own — it cannot confirm its own delivery into existence.",
  },
  {
    index: "03",
    role: "CAMP / HOSPITAL",
    description:
      "The receiving site confirms receipt directly by signing an attestation. But its signature alone isn't enough either — release needs the camp and the field volunteer to agree, so no single party's word decides the outcome.",
  },
];

export function TrustTriangle() {
  return (
    <section id="distrust" className="border-b border-rule bg-paper px-6 py-24 text-ink">
      <div className="mx-auto max-w-3xl">
        <Reveal>
          <SectionHeading
            eyebrow="The distrust"
            title="Three parties. None of them fully trust the other two."
          />
        </Reveal>
        <div className="grid gap-4 sm:grid-cols-3">
          {PARTIES.map((party, i) => (
            <Reveal key={party.index} delay={i * 80}>
              <div className="border border-rule p-5 transition-all duration-150 hover:-translate-y-0.5 hover:border-ink">
                <span className="font-mono text-[11px] text-ink-muted">
                  {party.index} &middot; {party.role}
                </span>
                <p className="mt-2 text-sm text-ink-muted">{party.description}</p>
              </div>
            </Reveal>
          ))}
        </div>
        <Reveal delay={240}>
          <p className="mt-8 max-w-3xl text-sm text-ink-muted">
            No one of the three holds a database the other two have to trust. The contract
            enforces agreement between people who have real, structural reasons not to agree.
          </p>
        </Reveal>
      </div>
    </section>
  );
}
