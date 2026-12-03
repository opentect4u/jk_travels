"use client";

import { useRef, useState } from "react";
import { FileText, ImageIcon, Paperclip, Trash2, Upload } from "lucide-react";
import { cn } from "@/lib/utils/cn";

const size = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** Choose (or drop) several documents; they are held here and uploaded after the booking is saved. Checks type, size and count before they are accepted. */
export function DocumentPicker({ files, onChange, max, extensions, maxBytes, disabled }: {
  files: File[]; onChange: (files: File[]) => void; max: number; extensions: string[]; maxBytes: number; disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const label = extensions.map((e) => e.slice(1).toUpperCase()).join(", ");

  function add(list: FileList | null) {
    if (!list || disabled) return;
    const next = [...files];
    const issues: string[] = [];
    for (const f of Array.from(list)) {
      const ext = f.name.slice(f.name.lastIndexOf(".")).toLowerCase();
      if (!extensions.includes(ext)) issues.push(`${f.name}: only ${label} files are allowed.`);
      else if (f.size > maxBytes) issues.push(`${f.name}: larger than ${size(maxBytes)}.`);
      else if (next.length >= max) issues.push(`At most ${max} documents can be attached.`);
      else if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f);
    }
    setProblem(issues.length ? [...new Set(issues)].join(" ") : null);
    onChange(next);
    if (input.current) input.current.value = "";
  }

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
        className={cn("flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-xl border-2 border-dashed px-4 py-3 text-center transition-colors", over ? "border-brand bg-brand/5" : "border-slate-300 bg-slate-50/60")}>
        <span className="grid size-10 place-items-center rounded-full bg-white text-brand ring-1 ring-slate-200"><Upload className="size-5" /></span>
        <p className="text-sm text-slate-600">Drag files here or</p>
        <button type="button" disabled={disabled} onClick={() => input.current?.click()} className="inline-flex h-9 items-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-brand ring-1 ring-brand/30 hover:bg-brand/10 disabled:opacity-50"><Paperclip className="size-4" /> Choose documents</button>
        <p className="text-xs text-slate-500">{label} · up to {size(maxBytes)} each · at most {max} files</p>
        <input ref={input} name="documents" type="file" multiple hidden accept={extensions.join(",")} onChange={(e) => add(e.target.files)} />
      </div>
      {problem && <p role="alert" className="text-xs font-medium text-red-600">{problem}</p>}
      {files.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
          {files.map((f, i) => (
            <li key={`${f.name}-${f.size}-${i}`} className="flex items-center gap-3 px-3.5 py-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500">{f.type.startsWith("image/") ? <ImageIcon className="size-4" /> : <FileText className="size-4" />}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-slate-800">{f.name}</span><span className="text-xs text-slate-500">{size(f.size)}</span></span>
              <button type="button" disabled={disabled} onClick={() => onChange(files.filter((_, x) => x !== i))} aria-label={`Remove ${f.name}`} className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"><Trash2 className="size-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
