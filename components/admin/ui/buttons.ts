/** Class names for admin buttons / link-buttons (use on <button> or <Link>). */
const base = "inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50";
export const btnPrimary = `${base} bg-brand text-white shadow-sm hover:bg-brand-dark`;
export const btnOutline = `${base} text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50`;
export const btnDanger = `${base} bg-red-600 text-white shadow-sm hover:bg-red-700`;
export const btnSmall = "inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-brand ring-1 ring-brand/30 hover:bg-brand/10";
