"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { ChevronDown, Lock, Percent, Plus, Trash2, X } from "lucide-react";
import type { BookingBlock, Extra, ExtraKind, InvoiceOptions } from "@/lib/admin/salesInvoices";
import { cn } from "@/lib/utils/cn";
import { type Edits, type RowEdit, blockTotal, inr, num, rowAmount, rowAmountText, rowQty, rowRate } from "./invoiceMath";

type Errors = Record<string, string>;
const cell = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-right text-sm tabular-nums text-slate-900 outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";
const textCell = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-brand/20";
const clean = (s: string, decimals = 2) => { const t = s.replace(/[^0-9.]/g, ""); const [a, ...b] = t.split("."); return b.length ? `${a}.${b.join("").slice(0, decimals)}` : a; };

let counter = 0;
export const newExtra = (kind: ExtraKind, patch: Partial<Extra> = {}): Extra => ({ uid: `x${++counter}`, kind, description: "", rate: "", qty: "1", taxable: true, mode: "amount", value: "", percent: "", ...patch });

// ---- the add-row toolbar ----------------------------------------------------------------------------------------------------------------
function Menu({ label, items }: { label: string; items: { label: string; hint?: string; onSelect: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={cn(btn, open && "bg-slate-50")}>{label}<ChevronDown className="size-3.5" /></button>
      {open && (
        <ul role="menu" className="absolute left-0 top-full z-30 mt-1 min-w-52 overflow-hidden rounded-xl bg-white py-1 shadow-xl ring-1 ring-slate-200">
          {items.map((i) => (
            <li key={i.label}><button type="button" role="menuitem" onClick={() => { setOpen(false); i.onSelect(); }} className="block w-full px-4 py-2 text-left text-sm hover:bg-slate-50"><span className="font-medium text-slate-800">{i.label}</span>{i.hint && <span className="block text-xs text-slate-500">{i.hint}</span>}</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
const btn = "inline-flex h-10 items-center gap-1.5 whitespace-nowrap px-3.5 text-xs font-bold uppercase tracking-wide text-slate-700 hover:bg-slate-50 hover:text-brand";

export function AddRowBar({ onAdd, onAddBooking, presets, disabled, purchase = false, noTax = false }: { /** Sales invoices: the taxes come from the address by themselves, so there is no Add tax. */ noTax?: boolean; onAdd: (x: Extra[]) => void; onAddBooking: () => void; presets: InvoiceOptions["gstPresets"]; disabled?: boolean; /** A purchase invoice: no advance, but a TDS row. */ purchase?: boolean }) {
  return (
    <div className={cn("flex flex-wrap divide-x divide-slate-200 overflow-visible rounded-xl bg-white shadow-sm ring-1 ring-slate-200", disabled && "pointer-events-none opacity-50")}>
      <Menu label="Add custom row" items={[{ label: "Custom item", hint: "A description with rate and quantity", onSelect: () => onAdd([newExtra("custom")]) }, { label: "Note / text line", hint: "A line of text, no amount", onSelect: () => onAdd([newExtra("note")]) }]} />
      <button type="button" onClick={onAddBooking} className={btn}>Add booking/duty</button>
      {purchase ? <button type="button" onClick={() => onAdd([newExtra("tds", { description: "TDS" })])} className={btn}>Add TDS</button> : <button type="button" onClick={() => onAdd([newExtra("advance", { description: "Advance received" })])} className={btn}>Add advance</button>}
      <Menu label="Add credit/debit note" items={[{ label: "Credit note", hint: "Reduces what the customer pays", onSelect: () => onAdd([newExtra("credit", { description: "Credit note" })]) }, { label: "Debit note", hint: "Adds to what the customer pays", onSelect: () => onAdd([newExtra("debit", { description: "Debit note" })]) }]} />
      {!noTax && <Menu label="Add tax" items={[...presets.map((p) => ({ label: p.label, hint: "Added as separate tax rows", onSelect: () => onAdd(p.taxes.map(([name, pct]) => newExtra("tax", { description: name, percent: String(pct) }))) })), { label: "Other tax", hint: "Type the name and the percent", onSelect: () => onAdd([newExtra("tax", { description: "Tax" })]) }]} />}
      <Menu label="Add discount" items={[{ label: "Discount in ₹", onSelect: () => onAdd([newExtra("discount", { description: "Discount", mode: "amount" })]) }, { label: "Discount in %", onSelect: () => onAdd([newExtra("discount", { description: "Discount", mode: "percent" })]) }]} />
      <Menu label="Add surcharge" items={[{ label: "Surcharge in ₹", onSelect: () => onAdd([newExtra("surcharge", { description: "Surcharge", mode: "amount" })]) }, { label: "Surcharge in %", onSelect: () => onAdd([newExtra("surcharge", { description: "Surcharge", mode: "percent" })]) }]} />
    </div>
  );
}

/** The first guest is shown; with more guests the user can pick another one, or type any name. */
function GuestPick({ options, value, onChange, error }: { options: string[]; value: string; onChange: (v: string) => void; error?: string }) {
  const [typing, setTyping] = useState(false);
  if (options.length <= 1 && !typing) return <span className="inline-flex flex-wrap items-center gap-2">{value}<button type="button" onClick={() => setTyping(true)} className="text-xs font-semibold text-brand hover:underline">Edit</button></span>;
  const known = options.includes(value);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {!typing && <select aria-label="Guest name on the invoice" value={known ? value : "__other"} onChange={(e) => { if (e.target.value === "__other") setTyping(true); else onChange(e.target.value); }} className="h-8 max-w-full rounded-lg border border-slate-300 bg-white px-2 text-sm">
        {options.map((o) => <option key={o} value={o}>{o}</option>)}<option value="__other">Other name…</option>
      </select>}
      {(typing || !known) && <input aria-label="Guest name" autoFocus={typing} value={value} onChange={(e) => onChange(e.target.value)} className={cn("h-8 w-72 max-w-full rounded-lg border bg-white px-2 text-sm outline-none focus:border-brand", error ? "border-red-400" : "border-slate-300")} />}
      {options.length > 1 && <span className="rounded bg-slate-100 px-1.5 text-[11px] font-semibold text-slate-600">{options.length} guests</span>}
      {error && <span role="alert" className="text-xs text-red-600">{error}</span>}
    </span>
  );
}

// ---- one booking: its rows under one SR number --------------------------------------------------------------------------------------------
const Detail = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex gap-2 text-sm leading-6"><dt className="w-24 shrink-0 font-bold text-slate-800">{label}</dt><dd className="min-w-0 text-slate-800"><span className="mr-2 text-slate-400">:</span>{children}</dd></div>
);

function BookingRows({ guestName, onGuest, sr, b, edits, onEdit, onRemove, canRemove, errors }: {
  guestName: string; onGuest: (v: string) => void; sr: number; b: BookingBlock; edits: Edits; onEdit: (id: number, key: string, patch: RowEdit) => void; onRemove: () => void; canRemove: boolean; errors: Errors;
}) {
  const d = b.detail;
  const total = blockTotal(b, edits);
  const main = b.rows[0];
  const err = (key: string) => errors[`row.${b.id}.${key}`];
  const editedAny = Object.keys(edits[b.id] ?? {}).length > 0;
  return (
    <tbody className="border-b-2 border-slate-200">
      <tr className="align-top">
        <td rowSpan={b.rows.length + 1} className="w-12 px-3 py-4 text-center text-sm font-semibold text-slate-700">{sr}</td>
        <td className="px-3 py-4">
          <dl>
            <Detail label="Booking ID"><span className="font-bold">{d.bookingNo}</span></Detail>
            <Detail label="Guest Name"><GuestPick options={d.guestOptions} value={guestName || d.guests} onChange={onGuest} error={errors[`guest.${b.id}`]} /></Detail>
            <Detail label="Date">{d.date}</Detail>
            <Detail label="Vehicle No"><span>{d.vehicleNo || "—"}</span><span className="mx-2 text-slate-300">|</span><b>Vehicle Type</b><span className="mx-2 text-slate-400">:</span>{d.vehicleType || "—"}</Detail>
            <Detail label="Duty Type">{d.dutyType || "—"}<span className="mx-2 text-slate-300">|</span><b>City</b><span className="mx-2 text-slate-400">:</span>{d.city || "—"}</Detail>
            <Detail label="Total Usage">{d.usage}</Detail>
            {d.remarks && <Detail label="Remarks"><span className="whitespace-pre-line">{d.remarks}</span></Detail>}
          </dl>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {!b.matchesDuty && <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200" title={`Duty slip total ₹${inr(b.dutyTotal)}, rows add up to ₹${inr(b.rowsTotal)}`}>Differs from the duty slip total</span>}
            {editedAny && <span className="rounded-md bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">Edited on this invoice</span>}
            {canRemove && <button type="button" onClick={onRemove} className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline"><X className="size-3.5" /> Remove booking</button>}
          </div>
        </td>
        <td className="w-36 px-2 py-4"><input aria-label={`Rate of ${d.bookingNo}`} inputMode="decimal" value={rowRate(b, main.key, edits)} onChange={(e) => onEdit(b.id, main.key, { rate: clean(e.target.value) })} className={cn(cell, err("main") && "border-red-400")} /></td>
        <td className="w-28 px-2 py-4"><input aria-label={`Quantity of ${d.bookingNo}`} inputMode="decimal" value={rowQty(b, main.key, edits)} onChange={(e) => onEdit(b.id, main.key, { qty: clean(e.target.value, 3) })} className={cn(cell, err("main") && "border-red-400")} /></td>
        <td className="w-36 px-4 py-4 text-right text-sm font-semibold tabular-nums text-slate-900">{inr(rowAmount(b, main.key, edits))}</td>
      </tr>
      {b.rows.slice(1).map((r) => (
        <tr key={r.key} className="border-t border-slate-100">
          <td className="px-3 py-1.5 text-sm text-slate-800">{r.label}{r.mode === "rateQty" && r.unit && <span className="ml-1.5 text-xs text-slate-400">({r.unit})</span>}{err(r.key) && <span role="alert" className="ml-2 text-xs font-medium text-red-600">{err(r.key)}</span>}</td>
          {r.mode === "rateQty" ? (<>
            <td className="px-2 py-1.5"><input aria-label={`${r.label} rate`} inputMode="decimal" value={rowRate(b, r.key, edits)} onChange={(e) => onEdit(b.id, r.key, { rate: clean(e.target.value) })} className={cn(cell, err(r.key) && "border-red-400")} /></td>
            <td className="px-2 py-1.5"><input aria-label={`${r.label} quantity`} inputMode="decimal" value={rowQty(b, r.key, edits)} onChange={(e) => onEdit(b.id, r.key, { qty: clean(e.target.value, 3) })} className={cn(cell, err(r.key) && "border-red-400")} /></td>
          </>) : (<>
            <td className="px-2 py-1.5" />
            <td className="px-2 py-1.5"><input aria-label={`${r.label} amount`} inputMode="decimal" value={rowAmountText(b, r.key, edits)} onChange={(e) => onEdit(b.id, r.key, { amount: clean(e.target.value) })} className={cn(cell, err(r.key) && "border-red-400")} /></td>
          </>)}
          <td className={cn("px-4 py-1.5 text-right text-sm tabular-nums", r.sign < 0 ? "text-red-600" : "text-slate-800")}>{inr(rowAmount(b, r.key, edits))}</td>
        </tr>
      ))}
      <tr className="bg-slate-50/60"><td colSpan={3} className="px-3 py-1.5 text-right text-xs font-semibold text-slate-500">Booking total</td><td className="px-4 py-1.5 text-right text-sm font-bold tabular-nums text-slate-900">{inr(total)}</td></tr>
    </tbody>
  );
}

// ---- the extra rows -----------------------------------------------------------------------------------------------------------------------
const TITLES: Record<ExtraKind, string> = { custom: "Custom item", note: "Note", discount: "Discount", surcharge: "Surcharge", tax: "Tax", credit: "Credit note", debit: "Debit note", advance: "Advance", tds: "TDS" };

function ExtraRow({ x, amount, onChange, onDelete, error, maxDesc }: { x: Extra; amount: number | undefined; onChange: (patch: Partial<Extra>) => void; onDelete: () => void; error?: string; maxDesc: number }) {
  const percentMode = x.mode === "percent";
  return (
    <tr className="border-t border-slate-100 align-middle">
      <td className="px-3 py-2 text-center">{x.auto ? <span title="Added automatically from the bill-to address" className="grid size-8 place-items-center text-slate-300"><Lock className="size-3.5" /></span> : <button type="button" onClick={onDelete} aria-label={`Delete ${TITLES[x.kind]}`} className="grid size-8 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button>}</td>
      <td className="px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("shrink-0 rounded-md px-2 py-0.5 text-[11px] font-bold uppercase", x.kind === "discount" || x.kind === "credit" || x.kind === "advance" || x.kind === "tds" ? "bg-red-50 text-red-700" : x.kind === "tax" ? "bg-violet-50 text-violet-700" : "bg-slate-100 text-slate-600")}>{TITLES[x.kind]}</span>
          <input aria-label={`${TITLES[x.kind]} description`} readOnly={x.auto} tabIndex={x.auto ? -1 : undefined} value={x.description} maxLength={maxDesc} onChange={(e) => onChange({ description: e.target.value })} placeholder={x.kind === "note" ? "Type the line of text" : "Description"} className={cn(textCell, "min-w-48 flex-1", error && "border-red-400")} />
          {x.kind === "custom" && <button type="button" onClick={() => onChange({ taxable: !x.taxable })} className={cn("rounded-md px-2 py-0.5 text-[11px] font-bold", x.taxable ? "bg-slate-200 text-slate-600" : "bg-amber-100 text-amber-800")}>{x.taxable ? "Taxable" : "Not taxable"}</button>}
        </div>
        {error && <p role="alert" className="mt-1 text-xs font-medium text-red-600">{error}</p>}
      </td>
      {x.kind === "custom" ? (<>
        <td className="px-2 py-2"><input aria-label="Rate" inputMode="decimal" value={x.rate} onChange={(e) => onChange({ rate: clean(e.target.value) })} placeholder="0" className={cell} /></td>
        <td className="px-2 py-2"><input aria-label="Quantity" inputMode="decimal" value={x.qty} onChange={(e) => onChange({ qty: clean(e.target.value, 3) })} className={cell} /></td>
      </>) : x.kind === "note" ? (<td colSpan={2} />) : x.kind === "tax" || x.kind === "tds" ? (<>
        <td className="px-2 py-2" />
        <td className="px-2 py-2"><div className="relative"><input aria-label={x.kind === "tds" ? "TDS percent" : "Tax percent"} readOnly={x.auto} tabIndex={x.auto ? -1 : undefined} inputMode="decimal" value={x.percent} onChange={(e) => onChange({ percent: clean(e.target.value, 3) })} placeholder="0" className={cn(cell, "pr-7")} /><Percent className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" /></div></td>
      </>) : (<>
        <td className="px-2 py-2 text-right">{(x.kind === "discount" || x.kind === "surcharge") && (
          <div className="inline-flex overflow-hidden rounded-lg ring-1 ring-slate-300" role="group" aria-label="Amount or percent">
            {(["amount", "percent"] as const).map((m) => <button key={m} type="button" onClick={() => onChange({ mode: m, value: "" })} aria-pressed={x.mode === m} className={cn("h-9 w-10 text-sm font-bold", x.mode === m ? "bg-brand text-white" : "bg-white text-slate-600 hover:bg-slate-50")}>{m === "amount" ? "₹" : "%"}</button>)}
          </div>)}</td>
        <td className="px-2 py-2"><input aria-label={percentMode ? "Percent" : "Amount"} inputMode="decimal" value={x.value} onChange={(e) => onChange({ value: clean(e.target.value, percentMode ? 3 : 2) })} placeholder="0" className={cell} /></td>
      </>)}
      <td className={cn("px-4 py-2 text-right text-sm font-semibold tabular-nums", (amount ?? 0) < 0 ? "text-red-600" : "text-slate-900")}>{x.kind === "note" ? "" : inr(amount ?? 0)}</td>
    </tr>
  );
}

/** The table of the invoice: SR. / Description / Rate / Qty / Amount, one SR per booking with all its rows, then the rows the user added. */
export function InvoiceLines({ guestNames, onGuest, blocks, edits, onEdit, onRemoveBooking, extras, amounts, onExtra, onDeleteExtra, errors, maxDesc }: {
  guestNames: Record<number, string>; onGuest: (id: number, v: string) => void;
  blocks: BookingBlock[]; edits: Edits; onEdit: (id: number, key: string, patch: RowEdit) => void; onRemoveBooking: (id: number) => void;
  extras: Extra[]; amounts: Map<string, number>; onExtra: (uid: string, patch: Partial<Extra>) => void; onDeleteExtra: (uid: string) => void; errors: Errors; maxDesc: number;
}) {
  return (
    <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
      <table className="w-full min-w-[860px] border-collapse bg-white text-left">
        <thead>
          <tr className="border-b-4 border-slate-800 bg-white text-xs font-bold uppercase tracking-wide text-slate-700">
            <th className="w-12 px-3 py-3 text-center">Sr.</th><th className="px-3 py-3">Description</th><th className="w-36 px-3 py-3 text-right">Rate</th><th className="w-28 px-3 py-3 text-right">Qty</th><th className="w-36 px-4 py-3 text-right">Amount</th>
          </tr>
        </thead>
        {blocks.map((b, i) => (
          <BookingRows key={b.id} guestName={guestNames[b.id] ?? ""} onGuest={(v) => onGuest(b.id, v)} sr={i + 1} b={b} edits={edits} onEdit={onEdit} onRemove={() => onRemoveBooking(b.id)} canRemove={blocks.length > 1} errors={errors} />
        ))}
        {extras.length > 0 && (
          <tbody className="bg-slate-50/50">
            {extras.map((x, i) => <ExtraRow key={x.uid} x={x} amount={amounts.get(x.uid)} onChange={(p) => onExtra(x.uid, p)} onDelete={() => onDeleteExtra(x.uid)} error={x.auto ? undefined : errors[`extra.${extras.slice(0, i).filter((y) => !y.auto).length}`]} maxDesc={maxDesc} />)}
          </tbody>
        )}
        {extras.length === 0 && <tbody><tr><td colSpan={5} className="px-4 py-3 text-center text-xs text-slate-400"><Plus className="mr-1 inline size-3.5" />Use the buttons above to add discounts, an advance or your own rows. Taxes are added by themselves.</td></tr></tbody>}
      </table>
    </div>
  );
}

export { num };
