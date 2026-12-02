"use client";

export interface SupplierSummary { id: number; name: string; owner: string; active: boolean; branchName: string | null }

/** A supplier's one address (part of GET /suppliers/:id). */
export interface AddressRow {
  id: number;
  stateId: number;
  state: string;
  cityId: number;
  city: string;
  billingAddress: string;
  gstApplicable: boolean;
  gstNo: string;
  gstPer: number;
  hasGstAttach: boolean;
  panNo: string;
  hasPanAttach: boolean;
  tds: boolean;
  tdsPer: number;
}

/** The saved GST certificate (or PAN card) as a Blob (fetched with the session cookie). */
export async function fetchAddressFile(supplierId: number, kind: "gst" | "pan" = "gst"): Promise<Blob> {
  const res = await fetch(`/api/suppliers/${supplierId}/address/${kind === "pan" ? "pan-file" : "file"}`);
  if (!res.ok) throw new Error("The file could not be opened.");
  return res.blob();
}
