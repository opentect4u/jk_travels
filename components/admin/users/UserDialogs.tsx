"use client";

import { useState, type FormEvent } from "react";
import { Check, CircleAlert, Copy, Eye, EyeOff, KeyRound, Loader2, Lock, LockOpen, Sparkles } from "lucide-react";
import { Modal } from "@/components/admin/ui/Modal";
import { btnOutline } from "@/components/admin/ui/buttons";
import { inputClass } from "@/components/admin/form/controls";
import { ApiError } from "@/lib/api/client";
import { useLockUser, useResetPassword, useUnlockUser, type UserOptions, type UserRow } from "@/lib/admin/users";
import { cn } from "@/lib/utils/cn";
import { generatePassword } from "@/lib/utils/generatePassword";

export type UserAction = { kind: "lock" | "unlock" | "reset"; user: UserRow };

const errorText = (err: unknown) => (err instanceof ApiError && err.fields.password ? err.fields.password : err instanceof Error ? err.message : "Something went wrong. Please try again.");
const who = (u: UserRow) => `${u.name} (${u.username})`;

function Footer({ onClose, pending, label, tone = "brand", icon, disabled }: { onClose: () => void; pending: boolean; label: string; tone?: "brand" | "red"; icon: React.ReactNode; disabled?: boolean }) {
  return (
    <div className="flex justify-end gap-3">
      <button type="button" onClick={onClose} disabled={pending} className={cn(btnOutline, "h-10")}>Cancel</button>
      <button type="submit" disabled={pending || disabled} className={cn("inline-flex h-10 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white disabled:opacity-60", tone === "red" ? "bg-red-600 hover:bg-red-700" : "bg-brand hover:bg-brand-dark")}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : icon} {label}
      </button>
    </div>
  );
}

/** Lock: the user is signed out everywhere and cannot sign in until the account is unlocked. An optional note is kept in the history. */
function LockForm({ user, options, onClose }: { user: UserRow; options?: UserOptions; onClose: () => void }) {
  const lock = useLockUser();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    try { await lock.mutateAsync({ id: user.id, note }); onClose(); } catch (err) { setError(errorText(err)); }
  }
  return (
    <form onSubmit={submit} className="space-y-4 p-6">
      <p className="text-sm text-slate-700">Lock the account of <b>{who(user)}</b>? They are signed out of every device and cannot sign in until you unlock it.</p>
      <label className="block text-sm font-semibold text-slate-800">
        Note <span className="font-normal text-slate-500">(optional, kept in the history)</span>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={options?.maxLockNoteLength ?? 200} className={cn(inputClass(), "mt-1.5 resize-y font-normal")} />
      </label>
      {error && <p role="alert" className="flex items-start gap-2 text-sm font-medium text-red-600"><CircleAlert className="mt-0.5 size-4 shrink-0" />{error}</p>}
      <Footer onClose={onClose} pending={lock.isPending} label="Lock account" tone="red" icon={<Lock className="size-4" />} />
    </form>
  );
}

function UnlockForm({ user, onClose }: { user: UserRow; onClose: () => void }) {
  const unlock = useUnlockUser();
  const [error, setError] = useState<string | null>(null);
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    try { await unlock.mutateAsync({ id: user.id }); onClose(); } catch (err) { setError(errorText(err)); }
  }
  return (
    <form onSubmit={submit} className="space-y-4 p-6">
      <p className="text-sm text-slate-700">Unlock the account of <b>{who(user)}</b>? They can sign in again with their current password.</p>
      {error && <p role="alert" className="flex items-start gap-2 text-sm font-medium text-red-600"><CircleAlert className="mt-0.5 size-4 shrink-0" />{error}</p>}
      <Footer onClose={onClose} pending={unlock.isPending} label="Unlock account" icon={<LockOpen className="size-4" />} />
    </form>
  );
}

/** Reset: type a password or generate one; after saving it is shown once so it can be copied and given to the user. */
function ResetForm({ user, options, onClose }: { user: UserRow; options?: UserOptions; onClose: () => void }) {
  const reset = useResetPassword();
  const min = options?.password.minLength ?? 8, max = options?.password.maxLength ?? 100;
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    if (password.length < min || password.length > max) return setError(`Password must be ${min}-${max} characters.`);
    try { await reset.mutateAsync({ id: user.id, password }); setDone(password); setPassword(""); } catch (err) { setError(errorText(err)); }
  }
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setCopied(true); } catch { /* clipboard blocked: the password is on screen */ } };

  if (done) {
    return (
      <div className="space-y-4 p-6">
        <p className="flex items-start gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200"><Check className="mt-0.5 size-4 shrink-0" /> Password reset. {user.name} was signed out of every device.</p>
        <p className="text-sm text-slate-600">Give them this password (it is not shown again):</p>
        <div className="flex gap-2">
          <input readOnly value={done} aria-label="New password" className={cn(inputClass(), "flex-1 font-mono")} onFocus={(e) => e.currentTarget.select()} />
          <button type="button" onClick={() => copy(done)} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-brand ring-1 ring-brand/30 hover:bg-brand/10"><Copy className="size-4" /> {copied ? "Copied" : "Copy"}</button>
        </div>
        {user.locked && <p className="text-xs text-amber-700">This account is still locked. Unlock it so they can sign in.</p>}
        <div className="flex justify-end"><button type="button" onClick={onClose} className={cn(btnOutline, "h-10")}>Close</button></div>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-4 p-6">
      <p className="text-sm text-slate-700">Set a new password for <b>{who(user)}</b>. They are signed out of every device and use this password next time.</p>
      <div>
        <label htmlFor="reset-password" className="mb-1.5 block text-sm font-semibold text-slate-800">New password <span className="text-red-500" aria-hidden>*</span></label>
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <input id="reset-password" type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} maxLength={max} autoComplete="new-password" autoFocus placeholder={`At least ${min} characters`} className={cn(inputClass(error ?? undefined), "pr-10 font-mono")} />
            <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700">{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
          </div>
          <button type="button" onClick={() => { setPassword(generatePassword()); setShow(true); }} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-brand ring-1 ring-brand/30 hover:bg-brand/10"><Sparkles className="size-4" /> Generate</button>
        </div>
      </div>
      {error && <p role="alert" className="flex items-start gap-2 text-sm font-medium text-red-600"><CircleAlert className="mt-0.5 size-4 shrink-0" />{error}</p>}
      <Footer onClose={onClose} pending={reset.isPending} label="Reset password" icon={<KeyRound className="size-4" />} disabled={!password} />
    </form>
  );
}

const TITLES = { lock: "Lock account", unlock: "Unlock account", reset: "Reset password" } as const;

/** The dialog of the row action in progress (null = closed). Its form starts fresh every time it opens. */
export function UserActionDialog({ action, options, onClose }: { action: UserAction | null; options?: UserOptions; onClose: () => void }) {
  return (
    <Modal open={Boolean(action)} onClose={onClose} size="md" title={action ? TITLES[action.kind] : ""}>
      {action?.kind === "lock" && <LockForm key={action.user.id} user={action.user} options={options} onClose={onClose} />}
      {action?.kind === "unlock" && <UnlockForm key={action.user.id} user={action.user} onClose={onClose} />}
      {action?.kind === "reset" && <ResetForm key={action.user.id} user={action.user} options={options} onClose={onClose} />}
    </Modal>
  );
}
