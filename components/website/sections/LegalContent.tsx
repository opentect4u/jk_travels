import { Container } from "@/components/ui/Container";
import type { LegalDocument } from "@/types/website";

export function LegalContent({ document }: { document: LegalDocument }) {
  return (
    <section className="py-16">
      <Container className="max-w-4xl space-y-4 leading-relaxed text-muted">
        {document.blocks.map((b, i) =>
          b.type === "heading" ? (
            <h2 key={i} className="pt-4 text-xl font-bold text-ink">
              {b.text}
            </h2>
          ) : (
            <p key={i} className="whitespace-pre-line">
              {b.text}
            </p>
          ),
        )}
      </Container>
    </section>
  );
}
