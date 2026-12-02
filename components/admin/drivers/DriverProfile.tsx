"use client";

import { useCallback } from "react";
import { Banknote, CalendarDays, Clock, FileCheck2, FileX2, IdCard, Mail, MapPin, Phone, ScrollText, ShieldCheck, TriangleAlert, UserRound } from "lucide-react";
import { BrandLogo } from "@/components/admin/ui/BrandLogo";
import { Block, Row } from "@/components/admin/ui/ProfileParts";
import { fetchDriverFile, openDriverFile, type DriverDetail, type DriverFileKind } from "@/lib/admin/drivers";
import { useBlobUrl } from "@/lib/admin/useBlobUrl";
import { cn } from "@/lib/utils/cn";
import { formatDate, formatMoney, initialsOf, normalizeTime } from "@/lib/utils/format";

/** Coloured pill for the licence: valid / expiring soon / expired. */
export function LicencePill({ status }: { status: DriverDetail["licenceStatus"] }) {
  const map = { valid: ["Valid", "bg-emerald-100 text-emerald-700"], expiring: ["Expiring soon", "bg-amber-100 text-amber-800"], expired: ["Expired", "bg-red-100 text-red-700"] } as const;
  const [label, tone] = map[status];
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", tone)}>{status !== "valid" && <TriangleAlert className="size-3" aria-hidden />}{label}</span>;
}

function DriverPhoto({ driver }: { driver: DriverDetail }) {
  const load = useCallback(() => fetchDriverFile(driver.id, "image"), [driver.id]);
  const img = useBlobUrl(driver.hasImage ? load : null, `driver:${driver.id}:image`);
  return img.status === "ready" && img.url && img.type.startsWith("image/") ? (
    // eslint-disable-next-line @next/next/no-img-element -- a temporary blob URL cannot go through next/image
    <img src={img.url} alt={driver.name} className="size-24 shrink-0 rounded-xl object-cover ring-1 ring-slate-200" />
  ) : (
    <span className="grid size-24 shrink-0 place-items-center rounded-xl bg-brand/10 text-2xl font-bold text-brand ring-1 ring-slate-200">{initialsOf(driver.name)}</span>
  );
}

function Doc({ driver, kind, has, number, label }: { driver: DriverDetail; kind: DriverFileKind; has: boolean; number?: string; label: string }) {
  return (
    <Row label={label}>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {number !== undefined && <span className="font-mono tracking-wide">{number || <span className="font-sans text-slate-400">Not provided</span>}</span>}
        {has ? (
          <>
            <span className="hidden items-center gap-1 text-xs font-semibold text-emerald-700 print:inline-flex"><FileCheck2 className="size-3.5" />Document attached</span>
            <button type="button" onClick={() => openDriverFile(driver.id, kind).catch(() => undefined)} className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline print:hidden"><FileCheck2 className="size-3.5" />View document</button>
          </>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-slate-400"><FileX2 className="size-3.5" />No document</span>
        )}
      </span>
    </Row>
  );
}

/** All details of one driver, laid out for the screen (dialog) and for paper (letterhead with the logo, one A4 page). */
export function DriverProfile({ driver }: { driver: DriverDetail }) {
  return (
    <article className="bg-slate-50 p-5 print:bg-white print:p-0">
      <div className="mb-4 hidden items-center justify-between border-b-2 border-slate-800 pb-3 print:flex">
        <BrandLogo />
        <div className="text-right"><p className="text-lg font-bold text-slate-900">Driver Details</p><p className="text-xs text-slate-500">Printed on {formatDate(new Date().toISOString().slice(0, 10))}</p></div>
      </div>

      <header className="print-avoid-break mb-4 flex flex-wrap items-center gap-5 rounded-xl border border-slate-200 bg-white p-4 print:border-slate-300">
        <DriverPhoto driver={driver} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-xl font-bold text-slate-900">{driver.name}</h3>
          <p className="mt-0.5 text-sm text-slate-600">{driver.gender === "M" ? "Male" : "Female"} · {driver.branchName ?? "—"}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className={cn("rounded-full px-2.5 py-1", driver.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{driver.active ? "Active" : "Inactive"}</span>
            <LicencePill status={driver.licenceStatus} />
          </div>
        </div>
      </header>

      <div className="grid gap-4 md:grid-cols-2 print:grid-cols-2">
        <Block title="Personal" icon={<UserRound className="size-4" />}>
          <Row icon={<CalendarDays className="size-4" />} label="Date of birth">{formatDate(driver.dob)}</Row>
          <Row icon={<MapPin className="size-4" />} label="Branch">{driver.branchName}</Row>
        </Block>

        <Block title="Contact" icon={<Phone className="size-4" />}>
          <Row icon={<Phone className="size-4" />} label="Contact no. 1">{driver.mobile}</Row>
          <Row icon={<Phone className="size-4" />} label="Contact no. 2">{driver.mobile2}</Row>
          <Row icon={<Mail className="size-4" />} label="Email">{driver.email}</Row>
        </Block>

        <Block title="Driving licence & duty" icon={<ShieldCheck className="size-4" />}>
          <Row label="Licence no."><span className="font-mono tracking-wide">{driver.dlNo}</span></Row>
          <Row label="Valid up to"><span className="flex flex-wrap items-center gap-2">{formatDate(driver.dlExpire)}<LicencePill status={driver.licenceStatus} /></span></Row>
          <Doc driver={driver} kind="dl" has={driver.hasDl} label="Licence document" />
          <Row icon={<Clock className="size-4" />} label="Duty time">{driver.startTime && driver.endTime ? `${normalizeTime(driver.startTime)} – ${normalizeTime(driver.endTime)}` : ""}</Row>
        </Block>

        <Block title="Driver authorised letter" icon={<ScrollText className="size-4" />}>
          <Row label="Authorised no."><span className="font-mono tracking-wide">{driver.authLetterNo}</span></Row>
          <Row label="Valid up to">{driver.authLetterValidUpto ? <span className="flex flex-wrap items-center gap-2">{formatDate(driver.authLetterValidUpto)}{driver.authLetterStatus && <LicencePill status={driver.authLetterStatus} />}</span> : ""}</Row>
          <Doc driver={driver} kind="authLetter" has={driver.hasAuthLetter} label="Authorised letter" />
        </Block>

        <Block title="Pay & allowances" icon={<Banknote className="size-4" />}>
          <Row label="Salary / month">{formatMoney(driver.salary)}</Row>
          <Row label="Overtime / hour">{formatMoney(driver.overtime)}</Row>
          <Row label="Night allowance">{formatMoney(driver.nightAllowance)}</Row>
          <Row label="Over night allowance">{formatMoney(driver.overNightAllowance)}</Row>
          <Row label="KM allowance">{driver.kmAllowance}</Row>
          <Row label="Car washing charge">{formatMoney(driver.carWashingCharge)}</Row>
        </Block>

        <Block title="Addresses" icon={<MapPin className="size-4" />} className="md:col-span-2 print:col-span-2">
          <div className="grid gap-x-6 md:grid-cols-2 print:grid-cols-2">
            <Row label="Permanent address"><span className="whitespace-pre-line">{driver.permanentAddress}</span></Row>
            <Row label="Present address"><span className="whitespace-pre-line">{driver.presentAddress}</span></Row>
          </div>
        </Block>

        <Block title="Identity" icon={<IdCard className="size-4" />} className="md:col-span-2 print:col-span-2">
          <div className="grid gap-x-6 md:grid-cols-3 print:grid-cols-3">
            <Doc driver={driver} kind="aadhar" has={driver.hasAadhar} number={driver.aadharNo} label="Aadhar" />
            <Doc driver={driver} kind="pan" has={driver.hasPan} number={driver.panNo} label="PAN" />
            <Doc driver={driver} kind="voterId" has={driver.hasVoterId} number={driver.voterIdNo} label="Voter ID" />
          </div>
        </Block>
      </div>
    </article>
  );
}
