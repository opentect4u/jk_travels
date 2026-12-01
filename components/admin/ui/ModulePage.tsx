"use client";

import { Suspense } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { apiFeatures } from "@/config/api";
import { getAdminModule } from "@/config/admin-navigation";
import { ServerDataTable, type Column } from "../table/ServerDataTable";
import { PageHeader } from "./PageHeader";
import { PagePlaceholder } from "./PagePlaceholder";

type Row = Record<string, string | number | null>;

/** Body of a generic menu page: the global table when the menu link names a table definition (`module`), otherwise a placeholder. */
export function ModuleList({ title, description, module }: { title: string; description?: string; module?: string }) {
  const table = module ? getAdminModule(module) : undefined;
  if (!table) return <PagePlaceholder title={title} description={description} />;

  const columns: Column<Row>[] = table.columns.map((c) => ({ key: c.key, header: c.label, sortable: true }));
  return (
    <>
      <PageHeader title={title} description={table.description} actions={<Button size="sm" disabled><Plus className="size-4" /> Add new</Button>} />
      <Suspense>
      <ServerDataTable<Row>
        queryKey={table.slug}
        endpoint={`/admin/${table.slug}`}
        columns={columns}
        rowKey={(r) => String(r.id ?? r[columns[0].key])}
        defaultSort={columns[0].key}
        enabled={apiFeatures.adminModules}
        disabledMessage="Backend not connected yet."
      />
      </Suspense>
    </>
  );
}
