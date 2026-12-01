import { Hammer } from "lucide-react";
import { PageHeader } from "./PageHeader";

/** Body of a menu page whose screen is not built yet. Replace it by adding a real route for that path. */
export function PagePlaceholder({ title, description }: { title: string; description?: string }) {
  return (
    <>
      <PageHeader title={title} description={description} />
      <div className="grid place-items-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-20 text-center">
        <span className="mb-4 grid size-14 place-items-center rounded-full bg-brand/10 text-brand"><Hammer className="size-7" /></span>
        <p className="text-base font-semibold text-slate-900">This screen is being rebuilt</p>
        <p className="mt-1 max-w-sm text-sm text-slate-500">It will appear here as soon as its backend module is connected.</p>
      </div>
    </>
  );
}
