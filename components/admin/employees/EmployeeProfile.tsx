"use client";

import { useCallback } from "react";
import { CalendarDays, FileCheck2, FileX2, Fingerprint, IdCard, Mail, MapPin, Phone, ShieldCheck, UserRound } from "lucide-react";
import { BrandLogo } from "@/components/admin/ui/BrandLogo";
import { Block, Row } from "@/components/admin/ui/ProfileParts";
import { cn } from "@/lib/utils/cn";
import { fetchEmployeeFile, openEmployeeFile, type EmployeeDetail, type EmployeeFileKind } from "@/lib/admin/employees";
import { useBlobUrl } from "@/lib/admin/useBlobUrl";
import { formatDate, initialsOf } from "@/lib/utils/format";

export { formatDate, initialsOf };

/** One saved image (photo / signature) loaded through the authenticated API. */
function SavedImage({ employee, kind, className, fallback }: { employee: EmployeeDetail; kind: "image" | "signature"; className: string; fallback: React.ReactNode }) {
  const has = kind === "image" ? employee.hasImage : employee.hasSignature;
  const load = useCallback(() => fetchEmployeeFile(employee.id, kind), [employee.id, kind]);
  const img = useBlobUrl(has ? load : null, `employee:${employee.id}:${kind}`);
  return img.status === "ready" && img.url && img.type.startsWith("image/") ? (
    // eslint-disable-next-line @next/next/no-img-element -- a temporary blob URL cannot go through next/image
    <img src={img.url} alt={kind === "image" ? `${employee.name}` : `Signature of ${employee.name}`} className={className} />
  ) : (
    <>{fallback}</>
  );
}

function DocStatus({ employee, kind, has, number, label }: { employee: EmployeeDetail; kind: EmployeeFileKind; has: boolean; number: string; label: string }) {
  return (
    <Row label={label}>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-mono tracking-wide">{number || <span className="font-sans text-slate-400">Not provided</span>}</span>
        {has ? (
          <>
            <span className="hidden items-center gap-1 text-xs font-semibold text-emerald-700 print:inline-flex"><FileCheck2 className="size-3.5" />Document attached</span>
            <button type="button" onClick={() => openEmployeeFile(employee.id, kind).catch(() => undefined)} className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline print:hidden"><FileCheck2 className="size-3.5" />View document</button>
          </>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-slate-400"><FileX2 className="size-3.5" />No document</span>
        )}
      </span>
    </Row>
  );
}

/**
 * All details of one employee, laid out for the screen (dialog) and for paper: on print only this is shown, with the logo and a letterhead.
 * (The legacy salary is deliberately not shown.)
 */
export function EmployeeProfile({ employee }: { employee: EmployeeDetail }) {
  return (
    <article className="bg-slate-50 p-5 print:bg-white print:p-0">
      <div className="mb-4 hidden items-center justify-between border-b-2 border-slate-800 pb-3 print:flex">
        <BrandLogo />
        <div className="text-right"><p className="text-lg font-bold text-slate-900">Employee Details</p><p className="text-xs text-slate-500">Printed on {formatDate(new Date().toISOString().slice(0, 10))}</p></div>
      </div>

      <header className="print-avoid-break mb-4 flex flex-wrap items-center gap-5 rounded-xl border border-slate-200 bg-white p-4 print:border-slate-300">
        <SavedImage
          employee={employee} kind="image"
          className="size-24 shrink-0 rounded-xl object-cover ring-1 ring-slate-200"
          fallback={<span className="grid size-24 shrink-0 place-items-center rounded-xl bg-brand/10 text-2xl font-bold text-brand ring-1 ring-slate-200">{initialsOf(employee.name)}</span>}
        />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-xl font-bold text-slate-900">{employee.name}</h3>
          <p className="mt-0.5 text-sm text-slate-600">{employee.roleName}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="rounded-md bg-slate-100 px-2 py-1 font-mono tracking-widest text-slate-700">CODE {employee.empCode}</span>
            <span className={cn("rounded-full px-2.5 py-1", employee.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{employee.active ? "Active" : "Inactive"}</span>
            <span className={cn("rounded-full px-2.5 py-1", employee.loginAllowed ? "bg-sky-100 text-sky-700" : "bg-slate-200 text-slate-600")}>{employee.loginAllowed ? "Can sign in" : "Sign-in blocked"}</span>
          </div>
        </div>
      </header>

      <div className="grid gap-4 md:grid-cols-2 print:grid-cols-2">
        <Block title="Personal" icon={<UserRound className="size-4" />}>
          <Row icon={<UserRound className="size-4" />} label="Gender">{employee.gender === "M" ? "Male" : "Female"}</Row>
          <Row icon={<CalendarDays className="size-4" />} label="Date of birth">{formatDate(employee.dob)}</Row>
          <Row icon={<CalendarDays className="size-4" />} label="Date of joining">{formatDate(employee.joinDate)}</Row>
        </Block>

        <Block title="Contact" icon={<Phone className="size-4" />}>
          <Row icon={<Phone className="size-4" />} label="Contact no. 1 (sign-in name)">{employee.mobile}</Row>
          <Row icon={<Phone className="size-4" />} label="Contact no. 2">{employee.mobile2}</Row>
          <Row icon={<Mail className="size-4" />} label="Email">{employee.email}</Row>
        </Block>

        <Block title="Access" icon={<ShieldCheck className="size-4" />}>
          <Row icon={<ShieldCheck className="size-4" />} label="Role">{employee.roleName}</Row>
          <Row icon={<MapPin className="size-4" />} label="Branches">
            {employee.branches.length ? (
              <span className="flex flex-wrap gap-1.5">{employee.branches.map((b) => <span key={b.id} className="rounded-md bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand print:bg-slate-100 print:text-slate-800">{b.name}</span>)}</span>
            ) : null}
          </Row>
        </Block>

        <Block title="Addresses" icon={<MapPin className="size-4" />}>
          <Row label="Permanent address"><span className="whitespace-pre-line">{employee.permanentAddress}</span></Row>
          <Row label="Present address"><span className="whitespace-pre-line">{employee.presentAddress}</span></Row>
        </Block>

        <Block title="Identity" icon={<IdCard className="size-4" />} className="md:col-span-2 print:col-span-2">
          <div className="grid gap-x-6 md:grid-cols-3 print:grid-cols-3">
            <DocStatus employee={employee} kind="aadhar" has={employee.hasAadhar} number={employee.aadharNo} label="Aadhar" />
            <DocStatus employee={employee} kind="pan" has={employee.hasPan} number={employee.panNo} label="PAN" />
            <DocStatus employee={employee} kind="voterId" has={employee.hasVoterId} number={employee.voterIdNo} label="Voter ID" />
          </div>
        </Block>

        <Block title="Signature" icon={<Fingerprint className="size-4" />} className="md:col-span-2 print:col-span-2">
          <div className="flex h-28 items-center py-2">
            <SavedImage employee={employee} kind="signature" className="max-h-24 max-w-xs object-contain" fallback={<span className="text-sm text-slate-400">No signature uploaded</span>} />
          </div>
        </Block>
      </div>
    </article>
  );
}
