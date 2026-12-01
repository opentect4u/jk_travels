import type { Metadata } from "next";
import { LegalContent } from "@/components/website/sections/LegalContent";
import { PageBanner } from "@/components/website/sections/PageBanner";
import { getLegalDocument } from "@/lib/data/website";

export const metadata: Metadata = { title: "Terms & Conditions" };

export default async function TermsPage() {
  const doc = await getLegalDocument("terms");
  return (
    <>
      <PageBanner title={doc.title} image="/images/tour-detailbg.jpg" />
      <LegalContent document={doc} />
    </>
  );
}
