"use client";

import Link from "next/link";
import { Can } from "@/components/admin/auth/Can";
import { useRouter, useParams } from "next/navigation";
import { Suspense, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, CircleAlert, Loader2, Mail, MapPin, Pencil, Phone, Save, SlidersHorizontal, UserRound } from "lucide-react";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { SavedBanner } from "@/components/admin/ui/SavedBanner";
import { btnOutline, btnSmall } from "@/components/admin/ui/buttons";
import { NotFound, Skeleton } from "@/components/admin/suppliers/SupplierBits";
import { ServerDataTable, type Column } from "@/components/admin/table/ServerDataTable";
import { FormField, FormSection, ToggleField, inputClass } from "@/components/admin/form/controls";
import { useBreadcrumbLabel } from "@/components/admin/layout/BreadcrumbContext";
import { ApiError } from "@/lib/api/client";
import { useDivision } from "@/lib/admin/divisions";
import { PERSON_KINDS, useDivisionPerson, useSaveDivisionPerson, type PersonKind, type PersonRow } from "@/lib/admin/divisionGuests";
import { useDecodedId } from "@/lib/admin/useDecodedId";
import { cn } from "@/lib/utils/cn";
import { withRefs } from "@/lib/utils/idToken";
import { DivisionBar } from "./DivisionBar";
import { DIVISIONS_HREF } from "./DivisionForm";

const addRefs: Record<PersonKind, (rows: PersonRow[]) => Promise<PersonRow[]>> = { guests: withRefs("division-guest"), "billing-guests": withRefs("division-billing-guest") };
const NotProvided = () => <span className="text-xs italic text-slate-400">Not provided</span>;
const pill = "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold";

/** /admin/master/divisions/[id]/guests and /billing-guests : the people of one division (listed and edited; they are created from bookings). */
export function PeopleListPage({ kind }: { kind: PersonKind }) {
  const k = PERSON_KINDS[kind];
  const { id: token } = useParams<{ id: string }>();
  const decoded = useDecodedId("division", token);
  const { data: division, error, isPending } = useDivision(decoded.id);
  useBreadcrumbLabel(`${DIVISIONS_HREF}/${token}`, division?.name);

  const columns = useMemo<Column<PersonRow>[]>(() => [
    {
      key: "name", header: "Name", sortable: true, width: k.hasAddresses ? "sm:w-[22%]" : "sm:w-[30%]",
      cell: (r) => (
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand" aria-hidden><UserRound className="size-5" /></span>
          <div className="min-w-0">
            <p className="truncate font-semibold text-slate-900">{r.name || "—"}</p>
            <p className="truncate text-xs text-slate-500 md:hidden">{r.contact || "No contact"}</p>
          </div>
        </div>
      ),
    },
    {
      key: "contact", header: "Contact", sortable: true, hideBelow: "md", width: "w-[18%]",
      cell: (r) => r.contact || r.contact2 ? (
        <div className="space-y-1 text-xs text-slate-600">
          {r.contact && <p className="flex items-center gap-2"><Phone className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.contact}</span></p>}
          {r.contact2 && <p className="flex items-center gap-2"><Phone className="size-3.5 shrink-0 text-slate-300" aria-hidden /><span className="truncate">{r.contact2}</span></p>}
        </div>
      ) : <NotProvided />,
    },
    { key: "email", header: "Email", sortable: true, hideBelow: "lg", width: "w-[18%]", cell: (r) => r.email ? <span className="flex items-center gap-2 text-xs text-slate-600"><Mail className="size-3.5 shrink-0 text-slate-400" aria-hidden /><span className="truncate">{r.email}</span></span> : <NotProvided /> },
    ...(k.hasAddresses ? [{
      key: "addresses", header: "Last reporting / drop", hideBelow: "xl" as const, width: "w-[26%]",
      cell: (r: PersonRow) => r.reportingAddress || r.dropAddress ? (
        <div className="space-y-1 text-xs text-slate-600">
          {r.reportingAddress && <p className="flex gap-2"><MapPin className="mt-0.5 size-3.5 shrink-0 text-emerald-600" aria-hidden /><span className="line-clamp-1">{r.reportingAddress}</span></p>}
          {r.dropAddress && <p className="flex gap-2"><MapPin className="mt-0.5 size-3.5 shrink-0 text-rose-500" aria-hidden /><span className="line-clamp-1">{r.dropAddress}</span></p>}
        </div>
      ) : <NotProvided />,
    }] : []),
    { key: "status", header: "Status", sortable: true, hideBelow: "sm", width: "w-28", cell: (r) => <span className={cn(pill, r.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600")}>{r.active ? "Active" : "Inactive"}</span> },
    {
      key: "actions", header: <span className="sr-only sm:not-sr-only">Action</span>, align: "right", width: "w-20 sm:w-28",
      cell: (r) => <div className="flex justify-end"><Can page="divisions" op="edit"><Link href={`${DIVISIONS_HREF}/${token}/${kind}/${r.ref}/edit`} prefetch={false} className={btnSmall} title="Edit" aria-label={`Edit ${r.name}`}><Pencil className="size-3.5" /> <span className="hidden sm:inline">Edit</span></Link></Can></div>,
    },
  ], [k, kind, token]);

  if (decoded.status === "loading" || (decoded.status === "ready" && isPending)) return <Skeleton />;
  if (decoded.status === "invalid" || error || !division || decoded.id === null) return <NotFound what="Division" error={decoded.status === "invalid" ? null : error} backHref={DIVISIONS_HREF} />;

  return (
    <>
      <PageHeader title={`Division ${k.title.toLowerCase()}`} description={k.description} actions={<Link href={DIVISIONS_HREF} className={btnOutline}><ArrowLeft className="size-4" /> Divisions</Link>} />
      <Suspense><SavedBanner messages={{ updated: `${k.singular[0].toUpperCase()}${k.singular.slice(1)} details saved.` }} /></Suspense>
      <DivisionBar d={{ id: division.id, name: division.name, customerName: division.customerName, active: division.active, branchName: division.branchName }} />
      <ServerDataTable<PersonRow>
        queryKey={`division-${kind}-${decoded.id}`}
        endpoint={`/divisions/${decoded.id}/${kind}`}
        transformRows={addRefs[kind]}
        columns={columns}
        rowKey={(r) => r.id}
        defaultSort="name"
        searchPlaceholder={`Search by name, contact, email${k.hasAddresses ? ", address" : ""}…`}
        emptyTitle={`No ${k.singular}s yet`}
        emptyHint={`${k.singular[0].toUpperCase()}${k.singular.slice(1)}s are added automatically when this division makes bookings.`}
      />
    </>
  );
}

interface Values { name: string; contact: string; contact2: string; email: string; reportingAddress: string; dropAddress: string; active: boolean }
type Errors = Partial<Record<keyof Values, string>>;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^\d{8,12}$/;

/** /admin/master/divisions/[id]/guests/[personId]/edit (and billing-guests) */
export function EditPersonPage({ kind }: { kind: PersonKind }) {
  const k = PERSON_KINDS[kind];
  const { id: token, personId: personToken } = useParams<{ id: string; personId: string }>();
  const division = useDecodedId("division", token);
  const person = useDecodedId(k.entity, personToken);
  const { data, error, isPending } = useDivisionPerson(kind, division.id, person.id);
  useBreadcrumbLabel(`${DIVISIONS_HREF}/${token}`, data?.division.name);
  useBreadcrumbLabel(`${DIVISIONS_HREF}/${token}/${kind}`, k.title);
  useBreadcrumbLabel(`${DIVISIONS_HREF}/${token}/${kind}/${personToken}`, data?.person.name);
  const back = `${DIVISIONS_HREF}/${token}/${kind}`;

  if (division.status === "loading" || person.status === "loading" || (division.status === "ready" && person.status === "ready" && isPending)) return <Skeleton />;
  if (division.status === "invalid" || person.status === "invalid" || error || !data || division.id === null || person.id === null) return <NotFound what="Person" error={division.status === "invalid" || person.status === "invalid" ? null : error} backHref={back} />;
  return (
    <>
      <PageHeader title={`Edit ${k.singular}`} description={data.person.name} />
      <DivisionBar d={data.division} />
      <PersonForm kind={kind} divisionId={division.id} personId={person.id} backHref={back} person={data.person} />
    </>
  );
}

function PersonForm({ kind, divisionId, personId, backHref, person }: { kind: PersonKind; divisionId: number; personId: number; backHref: string; person: Omit<PersonRow, "ref"> }) {
  const k = PERSON_KINDS[kind];
  const router = useRouter();
  const save = useSaveDivisionPerson(kind, divisionId, personId);
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<Values>({ name: person.name, contact: person.contact, contact2: person.contact2, email: person.email, reportingAddress: person.reportingAddress ?? "", dropAddress: person.dropAddress ?? "", active: person.active });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const set = (patch: Partial<Values>) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors((e) => { const next = { ...e }; for (const key of Object.keys(patch)) delete next[key as keyof Errors]; return next; });
  };

  /** Unchanged legacy values are not re-checked (old records hold short / odd numbers). */
  const changed = (key: "contact" | "contact2" | "email", value: string) => String(person[key] ?? "") !== value;
  function validate(): Errors {
    const e: Errors = {};
    if (!values.name.trim()) e.name = "Enter the name.";
    for (const [key, label] of [["contact", "Contact no."], ["contact2", "Contact no. 2"]] as const) {
      const v = values[key].replace(/\s/g, "");
      if (v && changed(key, v) && !PHONE.test(v)) e[key] = `${label} must be 8-12 digits.`;
    }
    const mail = values.email.trim();
    if (mail && changed("email", mail) && !EMAIL.test(mail)) e.email = "Enter a valid email address.";
    return e;
  }
  const focusFirst = (e: Errors) => { const first = Object.keys(e)[0]; if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus(); };

  async function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (save.isPending) return;
    setFormError(null);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return focusFirst(e);
    const body: Record<string, string> = { name: values.name.trim(), contact: values.contact.replace(/\s/g, ""), contact2: values.contact2.replace(/\s/g, ""), email: values.email.trim(), active: values.active ? "1" : "0" };
    if (k.hasAddresses) { body.reportingAddress = values.reportingAddress.trim(); body.dropAddress = values.dropAddress.trim(); }
    try {
      await save.mutateAsync(body);
      router.push(`${backHref}?saved=updated`);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) { setErrors(err.fields as Errors); focusFirst(err.fields as Errors); setFormError("Please correct the highlighted fields."); }
      else setFormError(err instanceof Error ? err.message : "Could not save. Please try again.");
    }
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate className="space-y-5 pb-24">
      {formError && <div role="alert" className="flex items-start gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700 ring-1 ring-red-200"><CircleAlert className="mt-0.5 size-5 shrink-0" /> {formError}</div>}
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <FormSection icon={<UserRound className="size-5" />} title="Details" description={`Who this ${k.singular} is and how to reach them.`}>
          <FormField label="Name" required error={errors.name} className="sm:col-span-2">
            {(a) => <input {...a} name="name" value={values.name} onChange={(e) => set({ name: e.target.value })} maxLength={100} className={inputClass(errors.name)} autoComplete="off" autoFocus />}
          </FormField>
          <FormField label="Contact no." error={errors.contact} hint="8-12 digits">
            {(a) => <input {...a} name="contact" inputMode="numeric" value={values.contact} onChange={(e) => set({ contact: e.target.value.replace(/[^\d\s-]/g, "").slice(0, 15) })} className={inputClass(errors.contact)} autoComplete="off" />}
          </FormField>
          <FormField label="Contact no. 2" error={errors.contact2} hint="Optional">
            {(a) => <input {...a} name="contact2" inputMode="numeric" value={values.contact2} onChange={(e) => set({ contact2: e.target.value.replace(/[^\d\s-]/g, "").slice(0, 15) })} className={inputClass(errors.contact2)} autoComplete="off" />}
          </FormField>
          <FormField label="Email" error={errors.email} hint="Optional" className="sm:col-span-2">
            {(a) => <input {...a} name="email" type="email" value={values.email} onChange={(e) => set({ email: e.target.value })} maxLength={100} className={inputClass(errors.email)} autoComplete="off" />}
          </FormField>
        </FormSection>

        <div className="space-y-5">
          {k.hasAddresses && (
            <FormSection icon={<MapPin className="size-5" />} title="Last trip" description="Pre-filled on the next booking for this guest.">
              <FormField label="Last reporting address" error={errors.reportingAddress} className="sm:col-span-2">
                {(a) => <textarea {...a} name="reportingAddress" rows={3} value={values.reportingAddress} onChange={(e) => set({ reportingAddress: e.target.value })} maxLength={500} className={cn(inputClass(errors.reportingAddress), "resize-y")} />}
              </FormField>
              <FormField label="Last drop address" error={errors.dropAddress} className="sm:col-span-2">
                {(a) => <textarea {...a} name="dropAddress" rows={3} value={values.dropAddress} onChange={(e) => set({ dropAddress: e.target.value })} maxLength={500} className={cn(inputClass(errors.dropAddress), "resize-y")} />}
              </FormField>
            </FormSection>
          )}
          <FormSection icon={<SlidersHorizontal className="size-5" />} title="Availability" description={`Whether this ${k.singular} is offered on new bookings.`}>
            <div className="sm:col-span-2"><ToggleField name="active" label="Active" description="Inactive people stay saved but are not suggested." checked={values.active} onChange={(v) => set({ active: v })} onLabel="Active" offLabel="Inactive" error={errors.active} /></div>
          </FormSection>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:px-6">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3">
          <p className="hidden text-xs text-slate-500 sm:block"><span className="text-red-500">*</span> Required fields</p>
          <div className="ml-auto flex items-center gap-3">
            <button type="button" onClick={() => router.push(backHref)} disabled={save.isPending} className="h-10 rounded-xl px-5 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60">Cancel</button>
            <button type="submit" disabled={save.isPending} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60">
              {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              {save.isPending ? "Saving…" : "Save changes"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
