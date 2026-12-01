import type { Metadata } from "next";
import { LegalContent } from "@/components/website/sections/LegalContent";
import { PageBanner } from "@/components/website/sections/PageBanner";
import { getLegalDocument } from "@/lib/data/website";

export const metadata: Metadata = { title: "Privacy Policy" };

export default async function PrivacyPage() {
  const doc = await getLegalDocument("privacy");
  return (
    <>
      <PageBanner title={doc.title} image="/images/tour-detailbg.jpg" />
      <LegalContent document={doc} />
    </>
  );
}
