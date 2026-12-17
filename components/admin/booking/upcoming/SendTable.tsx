"use client";

import { useRef, useState } from "react";
import { Check, Copy, Plus, Trash2 } from "lucide-react";
import type { Channels, CustomPerson } from "@/lib/admin/upcomingBookings";
import { cn } from "@/lib/utils/cn";
import { btnOutline } from "@/components/admin/ui/buttons";

export const CHANNELS = [
  { key: "sms", label: "Send SMS" },
  { key: "whatsapp", label: "Send WhatsApp message" },
  { key: "email", label: "Send Email" },
] as const;
type ChannelKey = (typeof CHANNELS)[number]["key"];

/** One person of the table. `ref` is what the server is told ("bookedBy", "guest:12", "supplier", "driver"). */
export interface SendPerson { ref: string; name: string; role: string; phone: string; email: string; /** what the customer master pre-selects */ preset: Channels }

export const blankCustom = (): CustomPerson => ({ name: "", sms: "", whatsapp: "", email: "" });
export const customFilled = (c: CustomPerson) => Boolean(c.sms.trim() || c.whatsapp.trim() || c.email.trim());

/** The ticks the customer master asks for: a channel is pre-selected when it is allowed AND the person has a number / address for it. Nothing is blocked: everything can be ticked by hand. */
export const presetTicks = (people: SendPerson[]): Record<string, Channels> =>
  Object.fromEntries(people.map((p) => [p.ref, { sms: p.preset.sms && Boolean(p.phone), whatsapp: p.preset.whatsapp && Boolean(p.phone), email: p.preset.email && Boolean(p.email) }]));

export const anyTick = (c: Channels | undefined) => Boolean(c && (c.sms || c.whatsapp || c.email));

/** The "Send to" table: one row per person with a tick for each channel (the number / address next to it), then the Custom rows where anybody else can be typed in. */
export function SendTable({ people, ticks, setTicks, customs, setCustoms, errors, maxLength, allowCustom = true }: {
  people: SendPerson[]; ticks: Record<string, Channels>; setTicks: (t: Record<string, Channels>) => void;
  customs: CustomPerson[]; setCustoms: (c: CustomPerson[]) => void; errors: Record<string, string>; maxLength: { guestName: number; email: number }; allowCustom?: boolean;
}) {
  const tick = (ref: string, key: ChannelKey, on: boolean) => setTicks({ ...ticks, [ref]: { ...(ticks[ref] ?? { sms: false, whatsapp: false, email: false }), [key]: on } });
  const setCustom = (i: number, key: keyof CustomPerson, v: string) => setCustoms(customs.map((c, k) => (k === i ? { ...c, [key]: key === "sms" || key === "whatsapp" ? v.replace(/\D/g, "").slice(0, 12) : v } : c)));
  const full = customs.length >= 10;
  const th = "whitespace-nowrap border border-slate-200 bg-white px-4 py-3 text-left text-sm font-bold text-slate-800";
  const td = "border border-slate-200 px-4 py-3 align-middle";
  return (
    <div>
    <div className="overflow-x-auto">
      <table className="w-full min-w-[44rem] border-collapse text-sm">
        <thead><tr><th className={th}>Name</th>{CHANNELS.map((c) => <th key={c.key} className={th}>{c.label}</th>)}</tr></thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.ref}>
              <td className={cn(td, "whitespace-nowrap font-medium text-slate-800")}>
                {p.name}<span className="ml-2 inline-block rounded bg-slate-300 px-1.5 py-0.5 text-xs font-semibold text-white">{p.role}</span>
              </td>
              {CHANNELS.map((c) => {
                const value = c.key === "email" ? p.email : p.phone;
                const on = ticks[p.ref]?.[c.key] ?? false;
                return (
                  <td key={c.key} className={td}>
                    {value ? (
                      <label className="flex cursor-pointer items-center gap-2.5">
                        <input type="checkbox" checked={on} onChange={(e) => tick(p.ref, c.key, e.target.checked)} aria-label={`${c.label} to ${p.name}`} className="size-5 shrink-0 accent-brand" />
                        <span className="whitespace-nowrap text-slate-700">{value}</span>
                      </label>
                    ) : <span className="text-slate-300" title={c.key === "email" ? "No email address" : "No mobile number"}>—</span>}
                  </td>
                );
              })}
            </tr>
          ))}
          {(allowCustom ? customs : []).map((c, i) => (
            <tr key={i}>
              <td className={td}>
                <div className="flex min-w-[9rem] items-center gap-2">
                  <input value={c.name} onChange={(e) => setCustom(i, "name", e.target.value)} maxLength={maxLength.guestName} placeholder="Custom" aria-label={`Custom person ${i + 1} name`}
                    className={cn("h-9 w-full min-w-0 border-b bg-transparent text-slate-800 outline-none placeholder:text-slate-700 focus:border-brand", errors[`others.${i}.name`] ? "border-red-400" : "border-slate-300")} />
                  {(customs.length > 1 || customFilled(c) || c.name) && (
                    <button type="button" onClick={() => setCustoms(customs.length > 1 ? customs.filter((_, k) => k !== i) : [blankCustom()])} aria-label={`Remove custom person ${i + 1}`} className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></button>
                  )}
                </div>
              </td>
              {CHANNELS.map((ch) => {
                const err = errors[`others.${i}.${ch.key}`];
                return (
                  <td key={ch.key} className={td}>
                    <input value={c[ch.key]} onChange={(e) => setCustom(i, ch.key, e.target.value)} type={ch.key === "email" ? "email" : "tel"} inputMode={ch.key === "email" ? "email" : "numeric"} maxLength={ch.key === "email" ? maxLength.email : 12}
                      aria-label={`${ch.label} to custom person ${i + 1}`} aria-invalid={Boolean(err)} placeholder={ch.key === "email" ? "email address" : "mobile number"} autoComplete="off"
                      className={cn("h-9 w-full border-b bg-transparent text-slate-800 outline-none placeholder:text-slate-300 focus:border-brand", err ? "border-red-400" : "border-slate-300")} />
                    {err && <p role="alert" className="mt-1 text-xs font-medium text-red-600">{err}</p>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
      {/* outside the scrolling box, so its outline is never cut off */}
      {allowCustom && <button type="button" onClick={() => setCustoms([...customs, blankCustom()])} disabled={full} className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-brand shadow-sm ring-1 ring-brand/30 transition-colors hover:bg-brand/5 disabled:opacity-40"><Plus className="size-4" aria-hidden />Add custom person</button>}
    </div>
  );
}

/** Copies `text` to the clipboard. The plain-HTTP addresses the admin is opened on have no `navigator.clipboard`, so a hidden textarea is the fallback. */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fall through to the old way */ }
  const area = document.createElement("textarea");
  area.value = text; area.setAttribute("readonly", ""); area.style.position = "fixed"; area.style.opacity = "0";
  document.body.appendChild(area); area.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  area.remove();
  return ok;
}

/** "Copy text": puts the message on the clipboard and says so for a moment. */
export function CopyTextButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  async function copy() {
    setState((await copyText(text)) ? "copied" : "failed");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2000);
  }
  return (
    <button type="button" onClick={() => void copy()} className={cn(btnOutline, state === "copied" && "!bg-emerald-50 !text-emerald-700 !ring-emerald-300", state === "failed" && "!bg-red-50 !text-red-700 !ring-red-300")}>
      {state === "copied" ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      {state === "copied" ? "Copied" : state === "failed" ? "Could not copy" : "Copy text"}
    </button>
  );
}
