import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ReportScreen } from "@/components/admin/reports/ReportScreen";
import { REPORTS, reportByKey } from "@/config/reports";

/** Every report is known up front (config/reports.ts), so each URL gets its own prerendered shell. */
export function generateStaticParams() {
  return REPORTS.map((r) => ({ key: r.key }));
}

export async function generateMetadata({ params }: PageProps<"/admin/report/[key]">): Promise<Metadata> {
  const r = reportByKey((await params).key);
  return { title: r ? r.title : "Report" };
}

/** The page itself never reads `params` (that would tie its shared shell to one URL): the child below reads it inside <Suspense>. */
export default function Page({ params }: PageProps<"/admin/report/[key]">) {
  return (
    <Suspense fallback={<div className="h-72 animate-pulse rounded-2xl bg-white ring-1 ring-slate-200" aria-busy aria-label="Loading" />}>
      <ReportBody params={params} />
    </Suspense>
  );
}

async function ReportBody({ params }: Pick<PageProps<"/admin/report/[key]">, "params">) {
  const { key } = await params;
  if (!reportByKey(key)) notFound();
  return <ReportScreen reportKey={key} />;
}
