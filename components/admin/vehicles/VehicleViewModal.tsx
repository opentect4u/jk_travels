"use client";

import Link from "next/link";
import { Can } from "@/components/admin/auth/Can";
import { Pencil, Printer, TriangleAlert } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline, btnPrimary } from "@/components/admin/ui/buttons";
import { useVehicle, type VehicleRow } from "@/lib/admin/vehicles";
import { VEHICLES_HREF } from "./VehicleForm";
import { VehicleProfile } from "./VehicleProfile";

/** "View" dialog of the vehicle list: every detail of one vehicle, with Print and Edit. */
export function VehicleViewModal({ row, onClose }: { row: VehicleRow | null; onClose: () => void }) {
  const { data, isPending, error } = useVehicle(row?.id ?? null);
  return (
    <Modal
      open={row !== null}
      onClose={onClose}
      size="xl"
      title={row ? row.carNo : "Vehicle"}
      actions={
        <>
          {row && <Can page="vehicles" op="edit"><Link href={`${VEHICLES_HREF}/${row.ref}/edit`} prefetch={false} className={`${btnOutline} h-9`}><Pencil className="size-4" /> Edit</Link></Can>}
          <button type="button" onClick={() => window.print()} disabled={!data} className={`${btnPrimary} h-9`}><Printer className="size-4" /> Print</button>
        </>
      }
    >
      {isPending ? (
        <div className="space-y-3 p-5" aria-busy aria-label="Loading vehicle">
          <div className="h-28 animate-pulse rounded-xl bg-slate-100" />
          <div className="grid gap-3 md:grid-cols-2">{[0, 1].map((i) => <div key={i} className="h-36 animate-pulse rounded-xl bg-slate-100" />)}</div>
          <div className="h-56 animate-pulse rounded-xl bg-slate-100" />
        </div>
      ) : error || !data ? (
        <div className="grid place-items-center gap-2 px-6 py-16 text-center"><TriangleAlert className="size-8 text-amber-500" /><p className="font-semibold text-slate-800">{error?.message ?? "Could not load this vehicle."}</p></div>
      ) : (
        <VehicleProfile vehicle={data} />
      )}
    </Modal>
  );
}
